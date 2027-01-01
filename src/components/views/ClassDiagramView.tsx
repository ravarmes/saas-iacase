import React, { useState, useEffect } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { ClassCategory, DiagramNode, DiagramEdge, DiagramEdgeType, UMLRoleVisibility } from '../../types/project';
import { exportClassDiagramToPNG } from '../../services/exportService';
import { generateObjectDiagram, getSlotKey, pinSlotKeys, reverseLinksOf } from '../../utils/objectDiagram';
import { CLASS_FILL_PRESETS, normalizeClassFill } from '../../utils/classColors';
import {
  areInSameAggregate,
  attributeFrom,
  CLASS_CATEGORIES,
  findClassIssues,
  hasAssociationClass,
  methodFrom,
  toReference,
  turnIntoReference,
  withReferenceId
} from '../../utils/classModel';
import { colorOfContext, newId } from '../../utils/domainModel';
import { applyClassText, classDrawing, classItems, freePlace, paintedClasses, readClassText, turnedLines } from '../../utils/mermaid/classText';
import { changesBetween } from '../../utils/mermaid/mermaidText';
import { AddNamesForm } from '../common/AddNamesForm';
import { BufferedTextInput } from '../common/BufferedTextInput';
import { ClassPlanDialog } from '../common/ClassPlanDialog';
import { ContextFilter } from '../common/ContextFilter';
import { ContextPicker } from '../common/ContextPicker';
import { ContextTag } from '../common/ContextTag';
import { IssueList } from '../common/IssueList';
import { MermaidCanvas } from '../common/MermaidCanvas';
import { ReorderableList } from '../common/ReorderableList';
import { changeById, moveItem } from '../../utils/arrayUtils';
import { ObjectDiagramView } from './ObjectDiagramView';
import {
  Boxes,
  Lightbulb,
  Network,
  Trash2,
  Sparkles,
  ArrowUpRight,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen
} from 'lucide-react';

// Remembered like the sidebar, so a student who hid the panel to draw keeps the wider canvas
// after visiting another view or the object diagram.
const STORAGE_KEY_CLASS_PROPERTIES_PANEL = 'iacase_class_properties_panel';

// Expanded, the editor covers the app header and sidebar; it stays below modals (z-index 1000).
const EXPANDED_EDITOR_STYLE: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 900,
  padding: '0.75rem',
  background: 'var(--bg-primary)'
};

const memberInput: React.CSSProperties = { padding: '0.2rem 0.4rem', fontSize: '0.8rem' };
const memberButton: React.CSSProperties = { padding: '0.15rem 0.5rem' };

/**
 * The object diagram is a secondary view: it has no sidebar entry and is opened
 * from the class diagram toolbar, replacing the class editor until "back".
 */
export const ClassDiagramView: React.FC = () => {
  const { activeProjectId, setCurrentView } = useProject();
  // Bound to the project it was opened for: switching projects returns to the class editor
  // (and stays there when switching back).
  const [objectDiagramFor, setObjectDiagramFor] = useState<string | null>(null);
  if (objectDiagramFor !== null && objectDiagramFor !== activeProjectId) setObjectDiagramFor(null);
  const isObjectDiagramOpen = objectDiagramFor !== null && objectDiagramFor === activeProjectId;
  return isObjectDiagramOpen ? (
    <ObjectDiagramView key={objectDiagramFor} onBack={() => setObjectDiagramFor(null)} />
  ) : (
    <ClassDiagramEditor
      part="classDiagram"
      onOpenObjectDiagram={() => setObjectDiagramFor(activeProjectId)}
      onOpenConceptualModel={() => setCurrentView('conceptual-model')}
    />
  );
};

/** The first drawing, with the names and the lines only. The class diagram grows from it, in a view of its own. */
export const ConceptualModelView: React.FC = () => <ClassDiagramEditor part="conceptualModel" />;

interface ClassDiagramEditorProps {
  part: 'conceptualModel' | 'classDiagram';
  onOpenObjectDiagram?: () => void;
  onOpenConceptualModel?: () => void;
}

const ClassDiagramEditor: React.FC<ClassDiagramEditorProps> = ({ part, onOpenObjectDiagram, onOpenConceptualModel }) => {
  const { activeProject, updateConceptualModel, updateClassDiagram, updateObjectDiagram: changeObjectDiagram } = useProject();
  // Conceptual model: classes are drawn (and created) with the name only.
  const isConceptual = part === 'conceptualModel';
  const updateDiagram = isConceptual ? updateConceptualModel : updateClassDiagram;
  // The objects are of the class diagram: nothing that changes in the conceptual model reaches them.
  const updateObjectDiagram: typeof changeObjectDiagram = change => {
    if (!isConceptual) changeObjectDiagram(change);
  };

  // Layout only: neither choice touches the project, so collaborators are not affected.
  const [isPropertiesPanelHidden, setIsPropertiesPanelHidden] = useState(
    () => localStorage.getItem(STORAGE_KEY_CLASS_PROPERTIES_PANEL) === 'hidden'
  );
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_CLASS_PROPERTIES_PANEL, isPropertiesPanelHidden ? 'hidden' : 'visible');
  }, [isPropertiesPanelHidden]);

  // Esc leaves the expanded editor, as in the Gantt panel.
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded]);

  if (!activeProject) {
    return (
      <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', margin: '2rem auto', maxWidth: '600px' }}>
        <Network size={48} color="var(--accent-primary)" style={{ marginBottom: '1rem' }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.5rem' }}>Nenhum Projeto Ativo</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
          Selecione um projeto existente ou carregue o projeto de exemplo no menu superior para visualizar o {isConceptual ? 'Modelo Conceitual' : 'Diagrama de Classes UML'}.
        </p>
      </div>
    );
  }

  const diagram = activeProject[part];
  const nodes = diagram?.nodes || [];
  const edges = diagram?.edges || [];

  // State
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<'select' | 'connect'>('select');
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectType, setConnectType] = useState<DiagramEdgeType>('association');
  const [isPlanOpen, setIsPlanOpen] = useState(false);
  const [chosenContext, setChosenContext] = useState('');
  // The conceptual model comes before the contexts
  const contexts = isConceptual ? [] : [...new Set(nodes.map(node => node.context?.trim() || '').filter(Boolean))];
  // The filter is only there with two contexts or more
  const shownContext = contexts.length > 1 && contexts.includes(chosenContext) ? chosenContext : '';
  /** What was selected may not be in the new drawing, and Delete would remove what nobody sees. */
  const showContext = (context: string) => {
    setChosenContext(context);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectSourceId(null);
  };
  const shown = shownContext ? { ...diagram, nodes: nodes.filter(node => node.context?.trim() === shownContext) } : diagram;
  // A conceptual model has no aggregates, so there is nothing to refer to by id.
  const newEdgeType: DiagramEdgeType = isConceptual && connectType === 'reference' ? 'association' : connectType;

  /** The class just made: its name is ready to be typed over. */
  const [createdId, setCreatedId] = useState<string | null>(null);

  const handleUpdateNodes = (newNodes: DiagramNode[]) => {
    updateDiagram({ ...diagram, nodes: newNodes, edges });
  };

  // For the buffered fields, whose text may be saved after a colleague's snapshot has replaced the diagram.
  const handleUpdateEdge = (id: string, patch: Partial<DiagramEdge>) => {
    updateDiagram(current => {
      const currentEdges = current?.edges || [];
      const changed = changeById(currentEdges, id, edge => ({ ...edge, ...patch }));
      return changed === currentEdges ? current : { ...current, edges: changed };
    });
  };

  // The dashed arrow may leave the other end, and then the links of the object diagram turn with it.
  const handleTurnIntoReference = (edge: DiagramEdge) => {
    const isReversed = toReference(edge, nodes).sourceNodeId !== edge.sourceNodeId;
    updateDiagram(current => turnIntoReference(current, edge.id));
    if (isReversed) updateObjectDiagram(current => current && reverseLinksOf(current, edge.id));
  };

  const selectNode = (id: string) => {
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };
  const openCreated = (id: string) => {
    selectNode(id);
    setCreatedId(id);
    setIsPropertiesPanelHidden(false);
  };

  const newClass = (label: string, placed = nodes): DiagramNode => ({
    id: newId('cls'),
    type: 'uml_class',
    ...freePlace(placed),
    width: 160,
    height: 120,
    label,
    ...(shownContext && { context: shownContext }),
    // A concept has no members to show, so it isn't given example ones to clean up later.
    attributes: isConceptual ? [] : [{ id: newId('att'), visibility: '-', name: 'id', type: 'String' }],
    methods: []
  });

  const handleAddClass = () => {
    const added = newClass(isConceptual ? 'Novo conceito' : 'NovaClasse');
    handleUpdateNodes([...nodes, added]);
    openCreated(added.id);
  };
  const handleAddClasses = (names: string[]) => {
    const all = names.reduce((placed, name) => [...placed, newClass(name, placed)], nodes);
    handleUpdateNodes(all);
    setCreatedId(null);
    selectNode(all[nodes.length].id);
  };

  // Generated the first time only: afterwards the user's objects, values and links are kept.
  const handleOpenObjectDiagram = () => {
    if (!activeProject.objectDiagram) {
      if (!nodes.some(n => n.type === 'uml_class')) {
        alert('Adicione classes ao diagrama de classes antes de gerar o diagrama de objetos.');
        return;
      }
      updateObjectDiagram(generateObjectDiagram(diagram));
    }
    onOpenObjectDiagram?.();
  };

  const handleDeleteSelected = () => {
    if (selectedNodeId) {
      const remainingNodes = nodes.filter(n => n.id !== selectedNodeId);
      const remainingEdges = edges.filter(e => e.sourceNodeId !== selectedNodeId && e.targetNodeId !== selectedNodeId);
      updateDiagram({ ...diagram, nodes: remainingNodes, edges: remainingEdges });
      setSelectedNodeId(null);
    } else if (selectedEdgeId) {
      const remainingEdges = edges.filter(e => e.id !== selectedEdgeId);
      updateDiagram({ ...diagram, nodes, edges: remainingEdges });
      setSelectedEdgeId(null);
    }
    // The line may be leaving from it
    stopConnecting();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeElem = document.activeElement;
      const isEditingText = activeElem && (activeElem.tagName === 'INPUT' || activeElem.tagName === 'TEXTAREA' || activeElem.tagName === 'SELECT');
      if (isEditingText) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelected();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeId, selectedEdgeId, nodes, edges, isConceptual]);

  const stopConnecting = () => {
    setConnectSourceId(null);
    setActiveTool('select');
  };

  const connect = (sourceId: string, targetId: string) => {
    const line: DiagramEdge = { id: newId('ce'), sourceNodeId: sourceId, targetNodeId: targetId, type: newEdgeType };
    if (newEdgeType === 'association_class_connector') {
      // The association between the two, and the class that hangs from it
      const main: DiagramEdge = { ...line, type: 'association', sourceMultiplicity: '1', targetMultiplicity: '*' };
      const hung = newClass('ClasseAssociativa');
      const connector: DiagramEdge = { id: newId('ce-conn'), sourceNodeId: sourceId, targetNodeId: hung.id, type: newEdgeType, associatedEdgeId: main.id };
      updateDiagram({ ...diagram, nodes: [...nodes, hung], edges: [...edges, main, connector] });
      openCreated(hung.id);
      return;
    }
    const added: DiagramEdge = {
      ...line,
      ...(newEdgeType === 'association' && { sourceMultiplicity: '1', targetMultiplicity: '*' }),
      // Many objects keep the id of the same one
      ...(newEdgeType === 'reference' && { sourceMultiplicity: '*', targetMultiplicity: '1' })
    };
    updateDiagram({ ...diagram, nodes: newEdgeType === 'reference' ? withReferenceId(added, nodes) : nodes, edges: [...edges, added] });
    setSelectedNodeId(null);
    setSelectedEdgeId(added.id);
  };

  const handlePick = (nodeId: string) => {
    // A colleague may have deleted the one it was leaving from
    if (!connectSourceId || !nodes.some(({ id }) => id === connectSourceId)) {
      setConnectSourceId(nodeId);
      return;
    }
    // Picking the first class again makes a self-association. Only inheritance from a class to itself makes no sense.
    if (connectSourceId === nodeId && newEdgeType === 'generalization') return;
    connect(connectSourceId, nodeId);
    stopConnecting();
  };

  const handleSelect = (id: string | undefined) => {
    const isLine = edges.some(edge => edge.id === id);
    setSelectedNodeId(isLine ? null : id ?? null);
    setSelectedEdgeId(isLine ? id! : null);
    setCreatedId(null);
  };

  const planLabel = isConceptual ? 'Trazer dos Conceitos' : 'Gerar Classes';
  const selectedNode = nodes.find(n => n.id === selectedNodeId);
  const classIssues = findClassIssues({ classDiagram: diagram, domainModel: activeProject.domainModel });
  const handleChangeSelectedNode = (patch: Partial<DiagramNode>) =>
    handleUpdateNodes(nodes.map(n => (n.id === selectedNodeId ? { ...n, ...patch } : n)));
  const addAttributes = (texts: string[]) => handleChangeSelectedNode({ attributes: [...(selectedNode?.attributes || []), ...texts.map(attributeFrom)] });
  const addMethods = (texts: string[]) => handleChangeSelectedNode({ methods: [...(selectedNode?.methods || []), ...texts.map(methodFrom)] });
  const selectedEdge = edges.find(e => e.id === selectedEdgeId);
  const isAssociationEdge = selectedEdge?.type === 'association' || selectedEdge?.type === 'reference';
  // What the panel says about the line. Undefined in a diagram without aggregates and across a border, where no line fits.
  const isInSameAggregate = selectedEdge && areInSameAggregate(selectedEdge, nodes);
  const canChangeLine =
    !isConceptual &&
    !!selectedEdge &&
    (selectedEdge.type === 'reference' ||
      (['association', 'aggregation', 'composition'].includes(selectedEdge.type) && isInSameAggregate === false && !hasAssociationClass(selectedEdge, edges)));
  const selectedEdgeSourceLabel = selectedEdge ? nodes.find(n => n.id === selectedEdge.sourceNodeId)?.label : undefined;
  const selectedEdgeTargetLabel = selectedEdge ? nodes.find(n => n.id === selectedEdge.targetNodeId)?.label : undefined;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        ...(isExpanded ? EXPANDED_EDITOR_STYLE : { height: 'calc(100vh - 110px)' })
      }}
    >
      {/* Compact & Clean Toolbar */}
      <div
        className="glass-panel"
        style={{
          padding: '0.6rem 1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          maxWidth: '100%'
        }}
      >
        {/* Group 1: UML Element Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* In the class diagram, two contexts may have a class with the same name */}
          <AddNamesForm
            button="Classe"
            placeholder={isConceptual ? 'Ex.: Cliente, Veículo' : 'Ex.: Cliente, Veiculo'}
            label="Novas classes"
            existing={isConceptual ? nodes.map(({ label }) => label) : undefined}
            onAdd={handleAddClasses}
            onAddBlank={handleAddClass}
            inputStyle={{ width: '200px', padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
          />
          <button
            className="btn btn-generator btn-sm"
            onClick={() => setIsPlanOpen(true)}
            title={
              isConceptual
                ? 'Uma classe para cada conceito de domínio que ainda não está no diagrama'
                : 'As classes e as linhas do modelo conceitual, com os campos dos protótipos como atributos'
            }
          >
            <Sparkles size={14} />
            <span>{planLabel}</span>
          </button>
          {onOpenConceptualModel && (
            <button className="btn btn-outline btn-sm" onClick={onOpenConceptualModel} title="Ver a primeira versão, só com os nomes e as linhas">
              <Lightbulb size={14} />
              <span>Modelo Conceitual</span>
            </button>
          )}
          {!isConceptual && (
            <button
              className="btn btn-outline btn-sm"
              onClick={handleOpenObjectDiagram}
              title={
                activeProject.objectDiagram
                  ? 'Abrir o diagrama de objetos deste diagrama de classes'
                  : 'Gerar um diagrama de objetos com 2 objetos de cada classe, ligados conforme as associações'
              }
            >
              <Boxes size={14} />
              <span>Diagrama de Objetos</span>
            </button>
          )}
        </div>

        {/* Group 2: Relationship Tool */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Relacionamento:</span>
          <select
            className="form-select"
            style={{ padding: '0.35rem 0.5rem', width: '290px', fontSize: '0.8rem', fontWeight: 500 }}
            value={newEdgeType}
            onChange={e => setConnectType(e.target.value as DiagramEdgeType)}
          >
            <option value="association">Associação (com Multiplicidades)</option>
            {!isConceptual && <option value="reference">Referência a outro agregado (seta tracejada)</option>}
            <option value="generalization">Herança (Pessoa &lt;- Cliente)</option>
            <option value="association_class_connector">Classe Associação (Cria Nova Classe)</option>
          </select>
          <button
            className={`btn btn-sm ${activeTool === 'connect' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              if (activeTool === 'connect') stopConnecting();
              else {
                // The selected class is where the line leaves from
                setConnectSourceId(selectedNodeId);
                setActiveTool('connect');
              }
            }}
          >
            <ArrowUpRight size={14} />
            <span>{activeTool === 'connect' ? 'Cancelar a ligação' : selectedNode ? `Ligar ${selectedNode.label} a…` : 'Ligar duas classes'}</span>
          </button>
          {activeTool === 'connect' && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {newEdgeType === 'reference'
                ? connectSourceId
                  ? 'Clique na raiz do outro agregado'
                  : 'Clique na classe que guarda o id'
                : connectSourceId
                  ? newEdgeType === 'generalization'
                    ? 'Clique na superclasse'
                    : 'Clique na classe de destino (a mesma classe cria uma autoassociação)'
                  : 'Clique na classe de origem'}
            </span>
          )}
        </div>

        {/* Group 3: Viewport & Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${isExpanded ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '0.3rem 0.6rem', marginLeft: '0.25rem' }}
            onClick={() => setIsExpanded(prev => !prev)}
            title={
              isExpanded
                ? 'Restaurar o diagrama e exibir novamente o cabeçalho e a barra lateral (Esc)'
                : 'Ampliar: o diagrama ocupa a tela inteira, ocultando o cabeçalho e a barra lateral'
            }
            aria-pressed={isExpanded}
          >
            {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isExpanded ? 'Restaurar' : 'Ampliar'}</span>
          </button>

          {/* Always in place: when it came and went, the toolbar wrapped and the diagram moved away from the click. */}
          <button
            className="btn btn-danger btn-sm"
            onClick={handleDeleteSelected}
            title="Excluir Elemento Selecionado (Del)"
            style={{
              background: '#fee2e2',
              color: '#b91c1c',
              fontWeight: 700,
              marginLeft: '0.25rem',
              visibility: selectedNodeId || selectedEdgeId ? 'visible' : 'hidden'
            }}
          >
            <Trash2 size={14} />
            <span>Excluir</span>
          </button>
        </div>
      </div>

      {classIssues.length > 0 && (
        <details className="glass-panel" style={{ padding: '0.5rem 1rem', maxHeight: '32vh', overflowY: 'auto', flexShrink: 0 }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
            <strong style={{ color: 'var(--accent-warning)' }}>
              {classIssues.length === 1 ? '1 ponto a conferir no modelo' : `${classIssues.length} pontos a conferir no modelo`}
            </strong>
          </summary>
          <IssueList issues={classIssues} />
        </details>
      )}

      {isPlanOpen && <ClassPlanDialog project={activeProject} part={part} onClose={() => setIsPlanOpen(false)} />}

      {/* Main Grid split */}
      <div style={{ display: 'flex', flex: 1, gap: '1rem', overflow: 'hidden' }}>
        <MermaidCanvas
          isFilling
          label={isConceptual ? 'Modelo conceitual' : 'Diagrama de classes'}
          drawing={classDrawing(paintedClasses(shown, activeProject.domainModel))}
          selectedId={selectedNodeId ?? selectedEdgeId ?? undefined}
          onSelect={handleSelect}
          linking={activeTool === 'connect' ? { sourceId: connectSourceId ?? undefined, onPick: handlePick } : undefined}
          onCreate={handleAddClass}
          onExport={() => exportClassDiagramToPNG(activeProject, part)}
          empty={
            isConceptual ? (
              <>
                O modelo está vazio. Aperte <strong>{planLabel}</strong> para criar uma classe de cada conceito, <strong>Classe</strong> para criar
                uma, ou <strong>Texto Mermaid</strong> para colar um modelo pronto.
              </>
            ) : (
              <>
                O diagrama está vazio. Aperte <strong>{planLabel}</strong> para começar do modelo conceitual, com os campos dos protótipos como
                atributos, <strong>Classe</strong> para criar uma, ou <strong>Texto Mermaid</strong> para colar um diagrama pronto.
              </>
            )
          }
          // The text is of the whole diagram: pasting back a part of it would delete the rest
          text={shownContext ? undefined : {
            title: isConceptual ? 'Modelo conceitual em texto' : 'Diagrama de classes em texto',
            read: readClassText,
            preview: (parsed, mode) => changesBetween(classItems(diagram), classItems(applyClassText(diagram, parsed, mode))),
            onApply: (parsed, mode) => {
              const turned = turnedLines(diagram, applyClassText(diagram, parsed, mode));
              updateDiagram(current => applyClassText(current, parsed, mode));
              if (turned.length > 0) updateObjectDiagram(current => current && turned.reduce(reverseLinksOf, current));
            }
          }}
        >
          <ContextFilter contexts={contexts} value={shownContext} onChange={showContext} />
        </MermaidCanvas>

        {/* Properties Panel: collapses to a thin strip so the canvas can take the whole width.
            Collapsed, the strip turns accent-coloured while something is selected, as a cue that
            its properties are one click away. */}
        {isPropertiesPanelHidden ? (
          <button
            type="button"
            className="glass-panel"
            onClick={() => setIsPropertiesPanelHidden(false)}
            title={
              selectedNode
                ? `Exibir as propriedades de ${selectedNode.label}`
                : selectedEdge
                  ? `Exibir as propriedades do relacionamento ${selectedEdgeSourceLabel ?? '?'} → ${selectedEdgeTargetLabel ?? '?'}`
                  : 'Exibir o painel de propriedades'
            }
            aria-label="Exibir o painel de propriedades"
            aria-expanded={false}
            style={{
              width: '44px',
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.85rem 0',
              cursor: 'pointer',
              font: 'inherit',
              color: selectedNode || selectedEdge ? 'var(--accent-primary)' : 'var(--text-secondary)'
            }}
          >
            <PanelRightOpen size={17} />
            <span style={{ writingMode: 'vertical-rl', fontSize: '0.8rem', fontWeight: 700 }}>Propriedades</span>
          </button>
        ) : (
        <div
          className="glass-panel"
          style={{
            width: '350px',
            flexShrink: 0,
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            overflowY: 'auto'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '0.5rem'
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{selectedEdge ? 'Propriedades da Ligação' : 'Propriedades da Classe'}</h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ padding: '0.25rem 0.4rem', flexShrink: 0 }}
              onClick={() => setIsPropertiesPanelHidden(true)}
              title="Ocultar o painel de propriedades (amplia a área do diagrama)"
              aria-label="Ocultar o painel de propriedades"
              aria-expanded={true}
            >
              <PanelRightClose size={15} />
            </button>
          </div>

          {selectedNode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="class-name">Nome da classe</label>
                <input
                  key={selectedNode.id}
                  id="class-name"
                  type="text"
                  className="form-input"
                  autoFocus={selectedNode.id === createdId}
                  onFocus={e => selectedNode.id === createdId && e.target.select()}
                  value={selectedNode.label}
                  onChange={e => {
                    const updated = nodes.map(n => (n.id === selectedNode.id ? { ...n, label: e.target.value } : n));
                    handleUpdateNodes(updated);
                  }}
                />
              </div>

              {/* In the conceptual model there are no contexts yet. When there are, they come from the concepts */}
              {isConceptual ? (
                <ContextTag name={selectedNode.context} />
              ) : (
                <div className="form-group">
                  <span className="form-label">Contexto</span>
                  <ContextPicker
                    key={selectedNode.id}
                    label={`Contexto de ${selectedNode.label}`}
                    title="O contexto delimitado dono da classe"
                    emptyText="Nenhum"
                    value={selectedNode.context}
                    onChange={context => handleChangeSelectedNode({ context })}
                    style={{ width: '100%' }}
                  />
                </div>
              )}

              {!isConceptual && (
                <div className="form-group">
                  <label className="form-label" htmlFor="class-category">Categoria</label>
                  <select
                    id="class-category"
                    className="form-select"
                    style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem' }}
                    value={selectedNode.category || ''}
                    onChange={e => {
                      const category = (e.target.value || undefined) as ClassCategory | undefined;
                      // A root is the aggregate itself, so it does not belong to another one
                      handleChangeSelectedNode({ category, ...(category === 'aggregate root' && { aggregateId: undefined }) });
                    }}
                  >
                    <option value="">Nenhuma</option>
                    {CLASS_CATEGORIES.map(({ value, label }) => (
                      <option key={value} value={value}>{label} ({value})</option>
                    ))}
                  </select>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {CLASS_CATEGORIES.find(({ value }) => value === selectedNode.category)?.hint}
                  </span>
                </div>
              )}

              {!isConceptual && selectedNode.category && selectedNode.category !== 'aggregate root' && (
                <div className="form-group">
                  <label className="form-label" htmlFor="class-aggregate">Agregado</label>
                  <select
                    id="class-aggregate"
                    className="form-select"
                    style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem' }}
                    value={nodes.some(n => n.id === selectedNode.aggregateId) ? selectedNode.aggregateId : ''}
                    onChange={e => handleChangeSelectedNode({ aggregateId: e.target.value || undefined })}
                  >
                    <option value="">{selectedNode.category === 'value object' ? 'Usado por mais de um' : 'Escolha a raiz…'}</option>
                    {nodes
                      .filter(n => n.id !== selectedNode.id && (n.category === 'aggregate root' || n.id === selectedNode.aggregateId))
                      .map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
                  </select>
                </div>
              )}

              {/* Fill colour. In the conceptual model, colour is the one of the context and nothing else */}
              {isConceptual ? null : colorOfContext(activeProject.domainModel, selectedNode.context) ? (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  A cor vem do contexto. Para mudá-la, abra o Modelo de Domínio.
                </span>
              ) : (() => {
                const currentFill = normalizeClassFill(selectedNode.fillColor);
                const setFill = (fillColor: string | undefined) =>
                  handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, fillColor } : n)));
                const swatchStyle = (color: string, active: boolean): React.CSSProperties => ({
                  width: '24px',
                  height: '24px',
                  borderRadius: '6px',
                  background: color,
                  border: active ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  boxShadow: active ? '0 0 0 2px var(--bg-secondary) inset' : undefined,
                  cursor: 'pointer',
                  padding: 0
                });
                return (
                  <div className="form-group">
                    <label className="form-label">Cor de Fundo</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        title="Sem cor (padrão)"
                        aria-label="Sem cor (padrão)"
                        aria-pressed={!currentFill}
                        onClick={() => setFill(undefined)}
                        style={{
                          ...swatchStyle('var(--bg-secondary)', !currentFill),
                          // Diagonal strike: the universal "no colour" swatch
                          backgroundImage:
                            'linear-gradient(to top right, transparent calc(50% - 1px), #ef4444 calc(50% - 1px), #ef4444 calc(50% + 1px), transparent calc(50% + 1px))'
                        }}
                      />
                      {CLASS_FILL_PRESETS.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          title={preset.name}
                          aria-label={preset.name}
                          aria-pressed={currentFill === preset.value}
                          onClick={() => setFill(preset.value)}
                          style={swatchStyle(preset.value, currentFill === preset.value)}
                        />
                      ))}
                      <label
                        title="Escolher outra cor"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: 'var(--text-secondary)', cursor: 'pointer' }}
                      >
                        <input
                          type="color"
                          value={currentFill ?? '#ffffff'}
                          onChange={e => setFill(normalizeClassFill(e.target.value))}
                          style={{ width: '28px', height: '26px', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
                        />
                        Outra
                      </label>
                    </div>
                  </div>
                );
              })()}

              {isConceptual ? (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No modelo conceitual, a classe tem só o nome. Os atributos e os métodos ficam no Diagrama de Classes.
                </span>
              ) : (
                <>
              {/* Attributes Section */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label className="form-label">Atributos ({selectedNode.attributes?.length || 0})</label>
                </div>
                <AddNamesForm
                  key={`${selectedNode.id}-attributes`}
                  button="Atributo"
                  placeholder="Ex.: nome, nascimento: Date"
                  label="Novos atributos"
                  onAdd={addAttributes}
                  onAddBlank={() => addAttributes(['novoAtributo'])}
                  style={{ marginBottom: '0.5rem' }}
                  inputStyle={memberInput}
                  buttonStyle={memberButton}
                />

                <ReorderableList
                  items={selectedNode.attributes || []}
                  // The slot key, which pinSlotKeys turns into the id on the first move: the
                  // row keeps its key (and its focus) even for an attribute without id.
                  getKey={(att, idx) => getSlotKey(selectedNode.id, att, idx)}
                  describeItem={att => `atributo ${att.name || '(sem nome)'}`}
                  onMove={(from, to) => {
                    const newAtts = moveItem(pinSlotKeys(selectedNode.id, selectedNode.attributes || []), from, to);
                    handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, attributes: newAtts } : n)));
                  }}
                  renderItem={(att, idx) => (
                    <>
                      <select
                        className="form-select"
                        style={{ width: '45px', padding: '0.2rem' }}
                        value={att.visibility}
                        onChange={e => {
                          const newAtts = (selectedNode.attributes || []).map((a, i) =>
                            i === idx ? { ...a, visibility: e.target.value as '+' | '-' | '#' } : a
                          );
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, attributes: newAtts } : n)));
                        }}
                      >
                        <option value="+">+</option>
                        <option value="-">-</option>
                        <option value="#">#</option>
                      </select>
  
                      <input
                        type="text"
                        className="form-input"
                        style={{ padding: '0.2rem 0.4rem' }}
                        title={att.name}
                        value={att.name}
                        onChange={e => {
                          const newAtts = (selectedNode.attributes || []).map((a, i) => (i === idx ? { ...a, name: e.target.value } : a));
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, attributes: newAtts } : n)));
                        }}
                      />
  
                      <input
                        type="text"
                        className="form-input"
                        style={{ width: '80px', padding: '0.2rem 0.4rem' }}
                        title={att.type}
                        value={att.type}
                        onChange={e => {
                          const newAtts = (selectedNode.attributes || []).map((a, i) => (i === idx ? { ...a, type: e.target.value } : a));
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, attributes: newAtts } : n)));
                        }}
                      />
  
                      <button
                        className="btn btn-danger btn-sm"
                        style={{ padding: '0.2rem' }}
                        onClick={() => {
                          const newAtts = (selectedNode.attributes || []).filter((_, i) => i !== idx);
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, attributes: newAtts } : n)));
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                />
              </div>

              {/* Methods Section */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label className="form-label">Métodos ({(selectedNode.methods || []).length})</label>
                </div>
                <AddNamesForm
                  key={`${selectedNode.id}-methods`}
                  button="Método"
                  placeholder="Ex.: emprestar, devolver"
                  label="Novos métodos"
                  onAdd={addMethods}
                  onAddBlank={() => addMethods(['novoMetodo'])}
                  style={{ marginBottom: '0.5rem' }}
                  inputStyle={memberInput}
                  buttonStyle={memberButton}
                />

                <ReorderableList
                  items={selectedNode.methods || []}
                  getKey={(met, idx) => met.id || `${selectedNode.id}#m${idx}`}
                  describeItem={met => `método ${met.name || '(sem nome)'}`}
                  onMove={(from, to) => {
                    // Same pinning as the attributes, so a method without id keeps its row key.
                    const pinned = (selectedNode.methods || []).map((m, i) => (m.id ? m : { ...m, id: `${selectedNode.id}#m${i}` }));
                    const newMets = moveItem(pinned, from, to);
                    handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                  }}
                  renderItem={(met, idx) => (
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                      <select
                        className="form-select"
                        style={{ width: '45px', padding: '0.2rem' }}
                        value={met.visibility}
                        onChange={e => {
                          const newMets = (selectedNode.methods || []).map((m, i) =>
                            i === idx ? { ...m, visibility: e.target.value as '+' | '-' | '#' } : m
                          );
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                        }}
                      >
                        <option value="+">+</option>
                        <option value="-">-</option>
                        <option value="#">#</option>
                      </select>
  
                      <input
                        type="text"
                        className="form-input"
                        aria-label="Nome do método"
                        title={met.name}
                        style={{ flex: '1 1 160px', width: 0, padding: '0.2rem 0.4rem' }}
                        value={met.name}
                        onChange={e => {
                          const newMets = (selectedNode.methods || []).map((m, i) => (i === idx ? { ...m, name: e.target.value } : m));
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                        }}
                      />

                      <button
                        className="btn btn-danger btn-sm"
                        style={{ padding: '0.2rem' }}
                        onClick={() => {
                          const newMets = (selectedNode.methods || []).filter((_, i) => i !== idx);
                          handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                        }}
                      >
                        <Trash2 size={12} />
                      </button>

                      <div style={{ flexBasis: '100%', display: 'flex', gap: '0.25rem', paddingLeft: '49px' }}>
                        <input
                          type="text"
                          className="form-input"
                          aria-label={`Parâmetros de ${met.name || 'método sem nome'}`}
                          title={met.parameters || 'O que o método recebe, como em: hoje: Date, limite: int'}
                          placeholder="Parâmetros"
                          style={{ flex: 1, minWidth: 0, padding: '0.2rem 0.4rem', fontSize: '0.8rem' }}
                          value={met.parameters || ''}
                          onChange={e => {
                            const newMets = (selectedNode.methods || []).map((m, i) => (i === idx ? { ...m, parameters: e.target.value } : m));
                            handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                          }}
                        />
                        <input
                          type="text"
                          className="form-input"
                          aria-label={`Retorno de ${met.name || 'método sem nome'}`}
                          title={met.returnType || 'O que o método devolve. Deixe em branco quando ele não devolve nada.'}
                          placeholder="Retorno"
                          style={{ width: '80px', padding: '0.2rem 0.4rem', fontSize: '0.8rem' }}
                          value={met.returnType || ''}
                          onChange={e => {
                            const newMets = (selectedNode.methods || []).map((m, i) => (i === idx ? { ...m, returnType: e.target.value } : m));
                            handleUpdateNodes(nodes.map(n => (n.id === selectedNode.id ? { ...n, methods: newMets } : n)));
                          }}
                        />
                      </div>
                    </div>
                  )}
                />
              </div>

                </>
              )}

              <button className="btn btn-danger btn-sm" onClick={handleDeleteSelected}>
                <Trash2 size={14} />
                <span>Excluir Classe</span>
              </button>
            </div>
          ) : selectedEdge ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* Identifies which of several relationships between the same classes is selected */}
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                {selectedEdgeSourceLabel ?? '?'} → {selectedEdgeTargetLabel ?? '?'}
              </span>

              {canChangeLine && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {isInSameAggregate
                      ? 'As duas classes são do mesmo agregado: a ligação é a associação, sem o id.'
                      : 'As duas classes são de agregados diferentes: a ligação é a seta tracejada, e quem aponta guarda o id.'}
                  </span>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      selectedEdge.type === 'reference' ? handleUpdateEdge(selectedEdge.id, { type: 'association' }) : handleTurnIntoReference(selectedEdge)
                    }
                  >
                    {selectedEdge.type === 'reference' ? 'Trocar para associação' : 'Trocar para a seta tracejada'}
                  </button>
                </div>
              )}

              {isAssociationEdge && (
                <div className="form-group">
                  <label className="form-label">Nome da Associação</label>
                  <BufferedTextInput
                    key={selectedEdge.id}
                    type="text"
                    className="form-input"
                    placeholder="Ex: reside em, trabalha em"
                    value={selectedEdge.label || ''}
                    onCommit={value => handleUpdateEdge(selectedEdge.id, { label: value.trim() ? value : undefined })}
                  />
                </div>
              )}

              {(['source', 'target'] as const).map(end => {
                const isSource = end === 'source';
                const className = isSource ? selectedEdgeSourceLabel : selectedEdgeTargetLabel;
                const multiplicity = isSource ? selectedEdge.sourceMultiplicity : selectedEdge.targetMultiplicity;
                const role = isSource ? selectedEdge.sourceRole : selectedEdge.targetRole;
                const visibility = isSource ? selectedEdge.sourceRoleVisibility : selectedEdge.targetRoleVisibility;
                const updateSelectedEdge = (patch: Partial<DiagramEdge>) => handleUpdateEdge(selectedEdge.id, patch);
                // Explicit per-end patches keep each field type-checked.
                const setMultiplicity = (v: string) =>
                  updateSelectedEdge(isSource ? { sourceMultiplicity: v } : { targetMultiplicity: v });
                // Stored as typed (getRoleText trims for display), so the field's draft
                // matches the stored value and blurring doesn't write it again.
                const setRole = (v: string) => {
                  const next = v.trim() ? v : undefined;
                  updateSelectedEdge(isSource ? { sourceRole: next } : { targetRole: next });
                };
                const setVisibility = (v: UMLRoleVisibility) =>
                  updateSelectedEdge(isSource ? { sourceRoleVisibility: v } : { targetRoleVisibility: v });

                return (
                  <div
                    key={end}
                    style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.6rem' }}
                  >
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                      {isSource ? 'Extremidade de origem' : 'Extremidade de destino'}: {className ?? '?'}
                    </span>

                    {isAssociationEdge && (
                      <div className="form-group">
                        <label className="form-label">Papel</label>
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                          <select
                            className="form-select"
                            style={{ width: '52px', padding: '0.2rem' }}
                            title="Visibilidade do papel"
                            value={visibility ?? '-'}
                            onChange={e => setVisibility(e.target.value as UMLRoleVisibility)}
                          >
                            <option value="-">-</option>
                            <option value="+">+</option>
                            <option value="#">#</option>
                            <option value="~">~</option>
                            <option value="">(sem)</option>
                          </select>
                          <BufferedTextInput
                            key={`${selectedEdge.id}-${end}-role`}
                            type="text"
                            className="form-input"
                            style={{ padding: '0.2rem 0.4rem' }}
                            placeholder={isSource ? 'Ex: dono' : 'Ex: carros'}
                            value={role || ''}
                            onCommit={setRole}
                          />
                        </div>
                      </div>
                    )}

                    <div className="form-group">
                      <label className="form-label">Multiplicidade</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={isSource ? 'Ex: 1, *, 1..*' : 'Ex: 1, *, 0..1'}
                        value={multiplicity || ''}
                        onChange={e => setMultiplicity(e.target.value)}
                      />
                    </div>
                  </div>
                );
              })}

              <button className="btn btn-danger btn-sm" onClick={handleDeleteSelected}>
                <Trash2 size={14} />
                <span>Excluir Relacionamento</span>
              </button>
            </div>
          ) : (
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {isConceptual
                ? 'Clique numa classe ou numa linha para mudar o nome e as multiplicidades. Dois cliques no vazio criam uma classe.'
                : 'Clique numa classe ou numa linha para editar os atributos, os métodos e as multiplicidades. Dois cliques no vazio criam uma classe.'}
            </span>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
