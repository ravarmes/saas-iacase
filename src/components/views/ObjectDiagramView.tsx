import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { ObjectDiagramData, ObjectLink, UMLObject } from '../../types/project';
import { exportObjectDiagramToPNG } from '../../services/exportService';
import { toSvgPoints } from '../../utils/classDiagramGeometry';
import { changeById } from '../../utils/arrayUtils';
import { getClassFillTextColors } from '../../utils/classColors';
import { paintByContext } from '../../utils/domainModel';
import {
  OBJECTS_PER_CLASS,
  OBJECT_HEADER_HEIGHT,
  OBJECT_SLOT_HEIGHT,
  addObjectToDiagram,
  buildClassModel,
  computeObjectDiagramLayout,
  describeClassEdge,
  findMultiplicityIssues,
  fitSlotText,
  generateObjectDiagram,
  getAutoLinkLabel,
  getLinkOptions,
  type LinkOption
} from '../../utils/objectDiagram';
import { BufferedTextInput } from '../common/BufferedTextInput';
import { ArrowLeft, Boxes, Download, Link2, Plus, RefreshCw, RotateCcw, Trash2, ZoomIn, ZoomOut } from 'lucide-react';

const EMPTY_DIAGRAM: ObjectDiagramData = { objects: [], links: [] };
const MIN_CANVAS_WIDTH = 1300;
const MIN_CANVAS_HEIGHT = 850;
/** Room past the last object, so it can be dragged further out. */
const CANVAS_MARGIN = 160;
/** Multiplicity problems listed in the panel; the rest are only counted. */
const MAX_LISTED_ISSUES = 10;
const ISSUE_BOX_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.25rem',
  padding: '0.45rem 0.6rem',
  borderRadius: '6px',
  border: '1px solid var(--accent-warning)',
  background: 'transparent',
  color: 'var(--accent-warning)',
  fontSize: '0.78rem'
};

interface ObjectDiagramViewProps {
  /** Back to the class diagram (the object diagram is opened from it). */
  onBack: () => void;
}

/**
 * UML object diagram, a secondary view opened from the class diagram. Objects
 * instantiate classes and links instantiate associations, so the class diagram
 * stays the source of truth: slots, class names and the associations a link
 * may take all come from it (see utils/objectDiagram).
 */
export const ObjectDiagramView: React.FC<ObjectDiagramViewProps> = ({ onBack }) => {
  const { activeProject, updateObjectDiagram } = useProject();

  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [isLinking, setIsLinking] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const [newObjectClassId, setNewObjectClassId] = useState('');
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const data = activeProject?.objectDiagram ?? EMPTY_DIAGRAM;
  const model = buildClassModel(activeProject ? paintByContext(activeProject.classDiagram, activeProject.domainModel) : undefined);
  const layout = computeObjectDiagramLayout(model, data);
  const objectById = new Map(data.objects.map(o => [o.id, o] as const));
  // Checked on every change, so the student sees right away when an edit breaks a multiplicity.
  const issues = findMultiplicityIssues(model, data);
  const issuesByObject = new Map<string, string[]>();
  issues.forEach(issue => issuesByObject.set(issue.objectId, [...(issuesByObject.get(issue.objectId) || []), issue.message]));

  const save = (next: ObjectDiagramData) => updateObjectDiagram(next);

  const clearSelection = () => {
    setSelectedObjectId(null);
    setSelectedLinkId(null);
  };

  const handleDeleteSelected = () => {
    // A stale selection (e.g. after a remote snapshot removed the element) must not write anything.
    if (selectedObjectId && objectById.has(selectedObjectId)) {
      save({
        objects: data.objects.filter(o => o.id !== selectedObjectId),
        links: data.links.filter(l => l.sourceObjectId !== selectedObjectId && l.targetObjectId !== selectedObjectId)
      });
    } else if (selectedLinkId && data.links.some(l => l.id === selectedLinkId)) {
      save({ ...data, links: data.links.filter(l => l.id !== selectedLinkId) });
    }
    clearSelection();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') handleDeleteSelected();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedObjectId, selectedLinkId, data]);

  if (!activeProject) {
    return (
      <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center', margin: '2rem auto', maxWidth: '600px' }}>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>Nenhum projeto ativo.</p>
        <button className="btn btn-outline btn-sm" onClick={onBack}>
          <ArrowLeft size={14} />
          <span>Diagrama de Classes</span>
        </button>
      </div>
    );
  }

  const classLabel = (classId: string) => model.classById.get(classId)?.label ?? '?';
  const addClassId = model.classById.has(newObjectClassId) ? newObjectClassId : model.classes[0]?.id ?? '';

  // On the current diagram, not on `data`: a buffered field may be saved after a colleague's snapshot has replaced it.
  const updateObject = (id: string, change: (object: UMLObject) => UMLObject) =>
    updateObjectDiagram(current => {
      const objects = current && changeById(current.objects, id, change);
      return !objects || objects === current.objects ? current : { ...current, objects };
    });

  const updateLink = (id: string, patch: Partial<ObjectLink>) =>
    updateObjectDiagram(current => {
      const links = current && changeById(current.links, id, link => ({ ...link, ...patch }));
      return !links || links === current.links ? current : { ...current, links };
    });

  const handleAddObject = () => {
    if (!addClassId) return;
    const id = `obj-${Date.now()}`;
    save(addObjectToDiagram(model, data, addClassId, id));
    setSelectedObjectId(id);
    setSelectedLinkId(null);
  };

  const handleRegenerate = () => {
    if (!model.classes.length) {
      alert('O diagrama de classes não tem classes para gerar objetos.');
      return;
    }
    const replaces = data.objects.length
      ? ` Os ${data.objects.length} objetos e ${data.links.length} ligações atuais (com os valores preenchidos) serão substituídos.`
      : '';
    if (!window.confirm(`Gerar o diagrama de objetos novamente, com ${OBJECTS_PER_CLASS} objetos de cada classe do diagrama de classes atual?${replaces}`)) return;
    save(generateObjectDiagram(activeProject.classDiagram));
    clearSelection();
    setIsLinking(false);
    setLinkSourceId(null);
    setLinkMessage(null);
  };

  const toggleLinking = () => {
    setIsLinking(!isLinking);
    setLinkSourceId(null);
    setLinkMessage(null);
  };

  const handleLinkClick = (target: UMLObject) => {
    if (!linkSourceId) {
      setLinkSourceId(target.id);
      setLinkMessage(null);
      return;
    }
    if (linkSourceId === target.id) return;
    const source = objectById.get(linkSourceId);
    if (!source) {
      setLinkSourceId(target.id);
      return;
    }
    const options = getLinkOptions(model, source.classId, target.classId);
    if (!options.length) {
      setLinkMessage(`Não há associação entre ${classLabel(source.classId)} e ${classLabel(target.classId)} no diagrama de classes.`);
      setLinkSourceId(null);
      return;
    }
    // A second link between the same two objects takes the next association (e.g. 'visitante' after 'mandante').
    // On a self-association the opposite direction is another link (u2 follows u1 back).
    const alreadyLinked = (option: LinkOption) => {
      const from = option.reversed ? target.id : source.id;
      const to = option.reversed ? source.id : target.id;
      const edge = model.edgeById.get(option.classEdgeId);
      const directed = !!edge && edge.sourceNodeId === edge.targetNodeId;
      return data.links.some(
        l =>
          l.classEdgeId === option.classEdgeId &&
          ((l.sourceObjectId === from && l.targetObjectId === to) || (!directed && l.sourceObjectId === to && l.targetObjectId === from))
      );
    };
    const option = options.find(o => !alreadyLinked(o));
    if (!option) {
      setLinkMessage('Esses objetos já estão ligados por todas as associações possíveis entre as suas classes.');
      setLinkSourceId(null);
      return;
    }
    const link: ObjectLink = {
      id: `olink-${Date.now()}`,
      sourceObjectId: option.reversed ? target.id : source.id,
      targetObjectId: option.reversed ? source.id : target.id,
      classEdgeId: option.classEdgeId
    };
    save({ ...data, links: [...data.links, link] });
    setIsLinking(false);
    setLinkSourceId(null);
    setLinkMessage(null);
    setSelectedLinkId(link.id);
    setSelectedObjectId(null);
  };

  const toCanvas = (e: React.MouseEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
  };

  const handleObjectMouseDown = (e: React.MouseEvent, object: UMLObject) => {
    e.stopPropagation();
    if (isLinking) {
      // The second press of a double-click is not a second object.
      if (e.detail <= 1) handleLinkClick(object);
      return;
    }
    setSelectedObjectId(object.id);
    setSelectedLinkId(null);
    if (svgRef.current) {
      const p = toCanvas(e);
      setDragging({ id: object.id, dx: p.x - object.x, dy: p.y - object.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging || !svgRef.current) return;
    const p = toCanvas(e);
    const position = { x: Math.max(0, Math.round(p.x - dragging.dx)), y: Math.max(0, Math.round(p.y - dragging.dy)) };
    updateObject(dragging.id, object => ({ ...object, ...position }));
  };

  const selectLink = (e: React.MouseEvent, linkId: string) => {
    e.stopPropagation();
    setSelectedLinkId(linkId);
    setSelectedObjectId(null);
  };

  const canvasWidth = Math.max(MIN_CANVAS_WIDTH, (layout.bounds?.right ?? 0) + CANVAS_MARGIN);
  const canvasHeight = Math.max(MIN_CANVAS_HEIGHT, (layout.bounds?.bottom ?? 0) + CANVAS_MARGIN);

  const selectedObject = selectedObjectId ? objectById.get(selectedObjectId) : undefined;
  const selectedBox = selectedObject ? layout.boxes.get(selectedObject.id) : undefined;
  const selectedLink = data.links.find(l => l.id === selectedLinkId);

  const renderObjectPanel = () => {
    if (!selectedObject || !selectedBox) return null;
    const setSlot = (key: string, value: string) =>
      updateObject(selectedObject.id, object => {
        const slotValues = { ...(object.slotValues || {}) };
        if (value.trim()) slotValues[key] = value;
        else delete slotValues[key];
        return { ...object, slotValues: Object.keys(slotValues).length ? slotValues : undefined };
      });
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div className="form-group">
          <label className="form-label">Nome do Objeto</label>
          <BufferedTextInput
            key={`${selectedObject.id}-name`}
            type="text"
            className="form-input"
            placeholder="Ex: c1 (vazio = objeto anônimo)"
            value={selectedObject.name}
            onCommit={name => updateObject(selectedObject.id, object => ({ ...object, name }))}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Classe</label>
          <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            {selectedBox.hasClass ? classLabel(selectedObject.classId) : 'Classe excluída do diagrama de classes'}
          </span>
        </div>

        {issuesByObject.has(selectedObject.id) && (
          <div style={ISSUE_BOX_STYLE}>
            <strong>Multiplicidade não atendida</strong>
            {issuesByObject.get(selectedObject.id)!.map((message, i) => (
              <span key={i}>{message}</span>
            ))}
          </div>
        )}

        <div>
          <label className="form-label">Valores dos Atributos ({selectedBox.slots.length})</label>
          {selectedBox.slots.map(slot => (
            <div key={slot.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginBottom: '0.45rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                {slot.name}
                <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                  {slot.type ? `: ${slot.type}` : ''}
                  {slot.inherited ? ` · herdado de ${classLabel(slot.ownerClassId)}` : ''}
                </span>
              </span>
              <BufferedTextInput
                key={`${selectedObject.id}-${slot.key}`}
                type="text"
                className="form-input"
                style={{ padding: '0.2rem 0.4rem' }}
                placeholder="valor"
                value={slot.value}
                onCommit={value => setSlot(slot.key, value)}
              />
            </div>
          ))}
          {selectedBox.slots.length === 0 && (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>A classe não tem atributos.</span>
          )}
        </div>

        <button className="btn btn-danger btn-sm" onClick={handleDeleteSelected}>
          <Trash2 size={14} />
          <span>Excluir Objeto</span>
        </button>
      </div>
    );
  };

  const renderLinkPanel = () => {
    if (!selectedLink) return null;
    const source = objectById.get(selectedLink.sourceObjectId);
    const target = objectById.get(selectedLink.targetObjectId);
    const options = source && target ? getLinkOptions(model, source.classId, target.classId) : [];
    const isValid = layout.validLinks.has(selectedLink.id);
    const autoLabel = getAutoLinkLabel(model, selectedLink);
    const titleOf = (o?: UMLObject) => (o ? layout.boxes.get(o.id)?.title ?? o.name : '?');

    const changeAssociation = (classEdgeId: string) => {
      const option = options.find(o => o.classEdgeId === classEdgeId);
      if (!option) return;
      // Links are stored in the association's direction: switching may swap the ends.
      updateLink(selectedLink.id, {
        classEdgeId,
        sourceObjectId: option.reversed ? selectedLink.targetObjectId : selectedLink.sourceObjectId,
        targetObjectId: option.reversed ? selectedLink.sourceObjectId : selectedLink.targetObjectId
      });
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
          {titleOf(source)} — {titleOf(target)}
        </span>

        <div className="form-group">
          <label className="form-label">Associação</label>
          {options.length > 1 || (!isValid && options.length > 0) ? (
            <select
              className="form-select"
              style={{ fontSize: '0.8rem' }}
              title={isValid ? describeClassEdge(model, selectedLink.classEdgeId) : undefined}
              value={isValid ? selectedLink.classEdgeId : ''}
              onChange={e => changeAssociation(e.target.value)}
            >
              {!isValid && (
                <option value="" disabled>
                  — escolha uma associação —
                </option>
              )}
              {options.map(o => (
                <option key={o.classEdgeId} value={o.classEdgeId}>
                  {o.description}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ fontSize: '0.8rem' }}>{isValid ? describeClassEdge(model, selectedLink.classEdgeId) : '—'}</span>
          )}
          {!isValid && (
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-danger)' }}>
              Esta ligação não corresponde a nenhuma associação atual entre as classes desses objetos no diagrama de classes.
            </span>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">Nome da Ligação</label>
          <BufferedTextInput
            key={`${selectedLink.id}-label`}
            type="text"
            className="form-input"
            placeholder="(sem nome)"
            value={selectedLink.label ?? autoLabel}
            onCommit={value => updateLink(selectedLink.id, { label: value === autoLabel ? undefined : value })}
          />
          {selectedLink.label === undefined ? (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Automático: o nome da associação ou, quando há mais de uma associação entre as mesmas classes, o papel que as diferencia.
            </span>
          ) : (
            <button
              className="btn btn-outline btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => updateLink(selectedLink.id, { label: undefined })}
            >
              Usar nome automático{autoLabel ? ` (${autoLabel})` : ''}
            </button>
          )}
        </div>

        <button className="btn btn-danger btn-sm" onClick={handleDeleteSelected}>
          <Trash2 size={14} />
          <span>Excluir Ligação</span>
        </button>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: 'calc(100vh - 110px)' }}>
      <div
        className="glass-panel"
        style={{ padding: '0.6rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={onBack} title="Voltar ao Diagrama de Classes">
            <ArrowLeft size={14} />
            <span>Diagrama de Classes</span>
          </button>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, fontSize: '0.9rem' }}>
            <Boxes size={16} color="var(--accent-primary)" />
            Diagrama de Objetos
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <select
            className="form-select"
            style={{ padding: '0.35rem 0.5rem', width: '170px', fontSize: '0.8rem' }}
            value={addClassId}
            onChange={e => setNewObjectClassId(e.target.value)}
            title="Classe do novo objeto"
            disabled={!model.classes.length}
          >
            {model.classes.map(c => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button className="btn btn-primary btn-sm" onClick={handleAddObject} disabled={!addClassId}>
            <Plus size={14} />
            <span>Objeto</span>
          </button>
          <button className={`btn btn-sm ${isLinking ? 'btn-primary' : 'btn-outline'}`} onClick={toggleLinking}>
            <Link2 size={14} />
            <span>{isLinking ? 'Ligando...' : 'Ligar Objetos'}</span>
          </button>
          {(isLinking || linkMessage) && (
            <span style={{ fontSize: '0.75rem', color: linkMessage ? 'var(--accent-danger)' : 'var(--text-muted)', maxWidth: '320px' }}>
              {linkMessage ?? (linkSourceId ? 'Clique no objeto a ligar' : 'Clique no primeiro objeto')}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" style={{ padding: '0.25rem 0.45rem' }} onClick={() => setZoom(z => Math.max(z - 0.15, 0.5))} title="Diminuir Zoom (-)">
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: '0.775rem', fontWeight: 700, width: '42px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button className="btn btn-outline btn-sm" style={{ padding: '0.25rem 0.45rem' }} onClick={() => setZoom(z => Math.min(z + 0.15, 2))} title="Aumentar Zoom (+)">
            <ZoomIn size={14} />
          </button>
          <button className="btn btn-outline btn-sm" style={{ padding: '0.25rem 0.45rem' }} onClick={() => setZoom(1)}>
            <RotateCcw size={13} />
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={handleRegenerate}
            title={`Descarta este diagrama e gera ${OBJECTS_PER_CLASS} objetos de cada classe a partir do diagrama de classes atual`}
          >
            <RefreshCw size={14} />
            <span>Gerar Novamente</span>
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => exportObjectDiagramToPNG(activeProject)}
            title="Exportar Diagrama de Objetos como imagem PNG"
            style={{ padding: '0.3rem 0.6rem', background: '#10b981', borderColor: '#10b981' }}
          >
            <Download size={14} />
            <span>Exportar PNG</span>
          </button>
          {(selectedObjectId || selectedLinkId) && (
            <button
              className="btn btn-danger btn-sm"
              onClick={handleDeleteSelected}
              title="Excluir Elemento Selecionado (Del)"
              style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 700 }}
            >
              <Trash2 size={14} />
              <span>Excluir</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flex: 1, gap: '1rem', overflow: 'hidden' }}>
        <div
          className="canvas-grid glass-panel"
          style={{ flex: 1, position: 'relative', overflow: 'auto', background: 'var(--bg-primary)', cursor: isLinking ? 'crosshair' : 'default' }}
          onMouseMove={handleMouseMove}
          onMouseUp={() => setDragging(null)}
          onMouseLeave={() => setDragging(null)}
          onClick={e => {
            if (e.target === e.currentTarget || (e.target as Element).tagName === 'svg') clearSelection();
          }}
        >
          {data.objects.length === 0 && (
            <div style={{ position: 'absolute', top: '40%', width: '100%', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', pointerEvents: 'none' }}>
              Nenhum objeto. Use "+ Objeto" ou "Gerar Novamente".
            </div>
          )}
          {/* The svg takes the zoomed size so the scroll area follows the zoom. */}
          <svg ref={svgRef} width={canvasWidth * zoom} height={canvasHeight * zoom} style={{ display: 'block' }}>
            <g transform={`scale(${zoom})`}>
              {data.links.map(link => {
                const geometry = layout.geometries.get(link.id);
                if (!geometry) return null;
                const points = toSvgPoints(geometry);
                const isSelected = link.id === selectedLinkId;
                const isValid = layout.validLinks.has(link.id);
                return (
                  <g key={link.id} style={{ cursor: 'pointer' }} onClick={e => selectLink(e, link.id)}>
                    <polyline points={points} fill="none" stroke="transparent" strokeWidth={14} />
                    {/* A link no longer backed by an association is dashed red */}
                    <polyline
                      points={points}
                      fill="none"
                      strokeLinejoin="round"
                      stroke={isSelected ? 'var(--accent-primary)' : isValid ? 'var(--text-secondary)' : 'var(--accent-danger)'}
                      strokeWidth={isSelected ? 3 : 1.6}
                      strokeDasharray={isValid ? undefined : '6 4'}
                    />
                  </g>
                );
              })}

              {data.objects.map(object => {
                const box = layout.boxes.get(object.id);
                if (!box) return null;
                const isSelected = object.id === selectedObjectId;
                const isLinkSource = object.id === linkSourceId;
                // Painted like its class: the whole box takes the fill (the border shows the
                // selection) and the text switches to colours that contrast with it.
                const fillText = box.fillColor ? getClassFillTextColors(box.fillColor).text : 'var(--text-primary)';
                return (
                  <g
                    key={object.id}
                    transform={`translate(${object.x}, ${object.y})`}
                    onMouseDown={e => handleObjectMouseDown(e, object)}
                    onClick={e => e.stopPropagation()}
                    style={{ cursor: isLinking ? 'crosshair' : 'move' }}
                  >
                    <rect
                      width={box.width}
                      height={box.height}
                      fill={box.fillColor ?? (isSelected ? 'rgba(99,102,241,0.1)' : 'var(--bg-secondary)')}
                      stroke={isSelected ? 'var(--accent-primary)' : isLinkSource ? 'var(--accent-warning)' : 'var(--text-secondary)'}
                      strokeWidth={isSelected || isLinkSource ? 2.5 : 1.3}
                      strokeDasharray={box.hasClass ? undefined : '5 4'}
                      rx={2}
                    />
                    {/* UML: the object's name is underlined */}
                    <text
                      x={box.width / 2}
                      y={17}
                      fill={fillText}
                      fontSize="12"
                      fontWeight={600}
                      textAnchor="middle"
                      textDecoration="underline"
                    >
                      {box.title}
                    </text>
                    <line x1={0} y1={OBJECT_HEADER_HEIGHT} x2={box.width} y2={OBJECT_HEADER_HEIGHT} stroke="var(--text-secondary)" strokeWidth={1} />
                    {box.slots.map((slot, i) => (
                      <text key={slot.key} x={12} y={OBJECT_HEADER_HEIGHT + 15 + i * OBJECT_SLOT_HEIGHT} fill={fillText} fontSize="11">
                        {fitSlotText(slot.text, box.width)}
                      </text>
                    ))}
                    {/* Multiplicity problems of this object (screen only; details in the panel) */}
                    {issuesByObject.has(object.id) && (
                      <g transform={`translate(${box.width}, 0)`}>
                        <title>{issuesByObject.get(object.id)!.join('\n')}</title>
                        <circle r={8} fill="var(--accent-warning)" stroke="var(--bg-primary)" strokeWidth={1.5} />
                        <text textAnchor="middle" dy={4} fontSize="11" fontWeight={700} fill="#ffffff">
                          !
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Link names and roles in their own layer above lines and objects (the halo keeps them legible) */}
              {data.links.map(link => {
                const label = layout.labels.get(link.id);
                if (!label) return null;
                const { text, placement } = label;
                return (
                  <text
                    key={`label-${link.id}`}
                    x={placement.x}
                    y={placement.y}
                    textAnchor={placement.anchor}
                    fill={link.id === selectedLinkId ? 'var(--accent-primary)' : 'var(--text-primary)'}
                    fontSize="11"
                    stroke="var(--bg-primary)"
                    strokeWidth={3}
                    paintOrder="stroke"
                    style={{ cursor: 'pointer' }}
                    onClick={e => selectLink(e, link.id)}
                  >
                    {text}
                  </text>
                );
              })}
            </g>
          </svg>
        </div>

        <div className="glass-panel" style={{ width: '300px', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
            {selectedLink ? 'Propriedades da Ligação' : 'Propriedades do Objeto'}
          </h3>
          {selectedObject ? (
            renderObjectPanel()
          ) : selectedLink ? (
            renderLinkPanel()
          ) : (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <span>
                O diagrama de objetos mostra instâncias das classes. Ele é gerado com {OBJECTS_PER_CLASS} objetos de cada classe,
                ligados de acordo com as associações e multiplicidades do diagrama de classes.
              </span>
              <span>• Clique em um objeto para editar o nome e os valores dos atributos.</span>
              <span>• Use "+ Objeto" para criar mais objetos da classe escolhida.</span>
              <span>• Use "Ligar Objetos" e clique em dois objetos para ligá-los. A ligação só é criada se as classes estiverem associadas.</span>
              <span>• "Gerar Novamente" descarta este diagrama e gera outro a partir do diagrama de classes atual.</span>
              {data.objects.length > 0 && (
                <div style={{ marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Verificação das multiplicidades</strong>
                  {issues.length === 0 ? (
                    <span style={{ color: 'var(--accent-success)' }}>Todas as ligações respeitam as multiplicidades do diagrama de classes.</span>
                  ) : (
                    <>
                      {issues.slice(0, MAX_LISTED_ISSUES).map((issue, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setSelectedObjectId(issue.objectId);
                            setSelectedLinkId(null);
                          }}
                          style={{ ...ISSUE_BOX_STYLE, cursor: 'pointer', textAlign: 'left', font: 'inherit', fontSize: '0.78rem' }}
                          title="Selecionar o objeto"
                        >
                          {issue.message}
                        </button>
                      ))}
                      {issues.length > MAX_LISTED_ISSUES && <span>e mais {issues.length - MAX_LISTED_ISSUES}.</span>}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
