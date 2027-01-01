import React, { useState, useEffect } from 'react';
import { ArrowUpRight, Circle, GitFork, Square, Trash2, User } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { exportUseCaseDiagramToPNG } from '../../services/exportService';
import type { DiagramData, DiagramEdge, DiagramEdgeType, DiagramNode, DiagramNodeType, Project } from '../../types/project';
import { newId } from '../../utils/domainModel';
import { changesBetween } from '../../utils/mermaid/mermaidText';
import {
  applyUseCaseText,
  boundariesOf,
  boundaryIdOf,
  LABEL_OF_TYPE,
  pinBoundaries,
  readUseCaseText,
  titleOfBoundary,
  drawingOfUseCases,
  itemsOfUseCases
} from '../../utils/mermaid/useCaseText';
import { AddNamesForm } from '../common/AddNamesForm';
import { MermaidCanvas } from '../common/MermaidCanvas';

const toolbarInput: React.CSSProperties = { width: '145px', padding: '0.3rem 0.5rem', fontSize: '0.8rem' };

const TYPE_NAMES: Partial<Record<DiagramNodeType, string>> = { actor: 'Ator', usecase: 'Caso de uso', system_boundary: 'Fronteira do sistema' };

const UseCaseDiagram: React.FC<{ project: Project }> = ({ project: activeProject }) => {
  const { updateUseCaseDiagram } = useProject();
  const diagram: DiagramData = activeProject.useCaseDiagram ?? { nodes: [], edges: [] };
  const { nodes, edges } = diagram;
  const boundaries = boundariesOf(diagram);

  const [selectedId, setSelectedId] = useState<string>();
  /** The element just made: its name is ready to be typed over. */
  const [createdId, setCreatedId] = useState<string>();
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string>();
  const [connectType, setConnectType] = useState<DiagramEdgeType>('association');

  const selectedNode = nodes.find(({ id }) => id === selectedId);
  const selectedEdge = edges.find(({ id }) => id === selectedId);

  const changeNode = (id: string, patch: Partial<DiagramNode>) =>
    updateUseCaseDiagram(current => ({ ...current, nodes: current.nodes.map(node => (node.id === id ? { ...node, ...patch } : node)) }));

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    updateUseCaseDiagram(current => ({
      ...current,
      // The use cases of a deleted frame stay, outside
      nodes: current.nodes.filter(({ id }) => id !== selectedId).map(node => (node.boundaryId === selectedId ? { ...node, boundaryId: '' } : node)),
      edges: current.edges.filter(({ id, sourceNodeId, targetNodeId }) => ![id, sourceNodeId, targetNodeId].includes(selectedId))
    }));
    setSelectedId(undefined);
    // The line may be leaving from it
    stopConnecting();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') handleDeleteSelected();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, nodes, edges]);

  const create = (type: 'actor' | 'usecase', labels: string[]): DiagramNode[] => {
    // A new use case goes to the frame of the selected one, or to the first
    const place = type === 'usecase' ? { boundaryId: (selectedNode && boundaryIdOf(selectedNode, boundaries)) ?? boundaries[0]?.id ?? '' } : {};
    const added = labels.map((label): DiagramNode => ({ id: newId('node'), type, x: 0, y: 0, width: 140, height: 50, label, ...place }));
    updateUseCaseDiagram(current => ({ ...current, nodes: [...current.nodes, ...added] }));
    setSelectedId(added[0].id);
    setCreatedId(undefined);
    return added;
  };
  const createBlank = (type: 'actor' | 'usecase') => setCreatedId(create(type, [type === 'actor' ? 'Novo ator' : 'Novo caso de uso'])[0].id);
  const namesOf = (type: DiagramNodeType): string[] => nodes.filter(node => node.type === type).map(({ label }) => label);
  const handleAddBoundary = () => {
    // Who is loose enters the first frame: until then there was nowhere to be
    const id = newId('node-sb');
    const title = activeProject.name || 'Sistema';
    updateUseCaseDiagram(current => ({
      ...current,
      nodes: [
        { id, type: 'system_boundary', x: 0, y: 0, width: 400, height: 500, label: title, systemTitle: title },
        ...pinBoundaries(current).nodes.map(node => (boundaries.length === 0 && node.type === 'usecase' ? { ...node, boundaryId: id } : node))
      ]
    }));
    setSelectedId(id);
    setCreatedId(id);
  };

  const stopConnecting = () => {
    setIsConnecting(false);
    setConnectSourceId(undefined);
  };
  const handlePick = (id: string) => {
    if (nodes.find(node => node.id === id)?.type === 'system_boundary') return;
    // A colleague may have deleted the one it was leaving from
    if (!nodes.some(node => node.id === connectSourceId)) {
      setConnectSourceId(id);
      return;
    }
    if (!connectSourceId || connectSourceId === id) return;
    const added: DiagramEdge = { id: newId('edge'), sourceNodeId: connectSourceId, targetNodeId: id, type: connectType, label: LABEL_OF_TYPE[connectType] };
    updateUseCaseDiagram(current => ({ ...current, edges: [...current.edges, added] }));
    setSelectedId(added.id);
    stopConnecting();
  };
  const isSelectedLinkable = selectedNode && selectedNode.type !== 'system_boundary';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: 'calc(100vh - 110px)' }}>
      <div className="glass-panel" style={{ padding: '0.55rem 1rem', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem 1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <AddNamesForm
            button="Ator"
            icon={<User size={14} />}
            placeholder="Ex.: Aluno, Gerente"
            label="Novos atores"
            existing={namesOf('actor')}
            onAdd={names => create('actor', names)}
            onAddBlank={() => createBlank('actor')}
            inputStyle={toolbarInput}
          />
          <AddNamesForm
            button="Caso de uso"
            icon={<Circle size={14} />}
            placeholder="Ex.: Abrir, Fechar"
            label="Novos casos de uso"
            existing={namesOf('usecase')}
            onAdd={names => create('usecase', names)}
            onAddBlank={() => createBlank('usecase')}
            inputStyle={toolbarInput}
          />
          <button className="btn btn-secondary btn-sm" onClick={handleAddBoundary}>
            <Square size={14} color="var(--accent-purple)" />
            <span>Fronteira</span>
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <select
            className="form-select"
            aria-label="Tipo da ligação"
            style={{ padding: '0.3rem 0.5rem', width: '170px', fontSize: '0.8rem' }}
            value={connectType}
            onChange={e => setConnectType(e.target.value as DiagramEdgeType)}
          >
            <option value="association">Associação</option>
            <option value="generalization">Herança</option>
            <option value="include">&lt;&lt;include&gt;&gt;</option>
            <option value="extend">&lt;&lt;extend&gt;&gt;</option>
          </select>
          <button
            className={`btn btn-sm ${isConnecting ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              if (isConnecting) stopConnecting();
              else {
                // The selected element is where the line leaves from
                setConnectSourceId(isSelectedLinkable ? selectedNode.id : undefined);
                setIsConnecting(true);
              }
            }}
          >
            <ArrowUpRight size={14} />
            <span>{isConnecting ? 'Cancelar a ligação' : isSelectedLinkable ? `Ligar ${selectedNode.label} a…` : 'Ligar dois elementos'}</span>
          </button>
          {isConnecting && (
            <span role="status" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {connectSourceId ? `Clique em quem recebe a ligação de ${nodes.find(({ id }) => id === connectSourceId)?.label}` : 'Clique no elemento de onde a ligação sai'}
            </span>
          )}
        </div>
        <button
          className="btn btn-danger btn-sm"
          onClick={handleDeleteSelected}
          title="Excluir o elemento selecionado (Del)"
          style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 700, marginLeft: 'auto', visibility: selectedNode || selectedEdge ? 'visible' : 'hidden' }}
        >
          <Trash2 size={14} />
          <span>Excluir</span>
        </button>
      </div>

      <div style={{ display: 'flex', flex: 1, gap: '1rem', overflow: 'hidden' }}>
        <MermaidCanvas
          isFilling
          label="Diagrama de casos de uso"
          drawing={drawingOfUseCases(diagram)}
          selectedId={selectedId}
          onSelect={id => {
            setSelectedId(id);
            setCreatedId(undefined);
          }}
          linking={isConnecting ? { sourceId: connectSourceId, onPick: handlePick } : undefined}
          onCreate={() => createBlank('usecase')}
          onExport={() => exportUseCaseDiagramToPNG(activeProject)}
          empty={
            <>
              O diagrama está vazio. Crie os atores e os casos de uso pelos botões acima, ou aperte <strong>Texto Mermaid</strong> para colar um
              diagrama pronto.
            </>
          }
          text={{
            title: 'Diagrama de casos de uso em texto',
            read: readUseCaseText,
            preview: (parsed, mode) => changesBetween(itemsOfUseCases(diagram), itemsOfUseCases(applyUseCaseText(diagram, parsed, mode))),
            onApply: (parsed, mode) => updateUseCaseDiagram(current => applyUseCaseText(current, parsed, mode))
          }}
        />

        <div className="glass-panel" style={{ width: '270px', flexShrink: 0, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>Propriedades</h3>
          {selectedNode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <span className="badge badge-purple" style={{ alignSelf: 'flex-start' }}>{TYPE_NAMES[selectedNode.type]}</span>
              <div className="form-group">
                <label className="form-label" htmlFor="element-name">Nome</label>
                <input
                  key={selectedNode.id}
                  id="element-name"
                  type="text"
                  className="form-input"
                  autoFocus={selectedNode.id === createdId}
                  onFocus={e => selectedNode.id === createdId && e.target.select()}
                  value={selectedNode.type === 'system_boundary' ? titleOfBoundary(selectedNode) : selectedNode.label}
                  onChange={e => changeNode(selectedNode.id, { label: e.target.value, ...(selectedNode.type === 'system_boundary' && { systemTitle: e.target.value }) })}
                />
              </div>

              {selectedNode.type === 'usecase' && boundaries.length > 0 && (
                <div className="form-group">
                  <label className="form-label" htmlFor="element-boundary">Fronteira</label>
                  <select id="element-boundary" className="form-select" value={boundaryIdOf(selectedNode, boundaries) ?? ''} onChange={e => changeNode(selectedNode.id, { boundaryId: e.target.value })}>
                    {boundaries.map(boundary => <option key={boundary.id} value={boundary.id}>{titleOfBoundary(boundary)}</option>)}
                    <option value="">Fora da fronteira</option>
                  </select>
                </div>
              )}

              {selectedNode.type === 'usecase' && (
                <div className="form-group">
                  <label className="form-label" htmlFor="element-use-case">Descrição do caso de uso</label>
                  <select id="element-use-case" className="form-select" value={selectedNode.linkedEntityId || ''} onChange={e => changeNode(selectedNode.id, { linkedEntityId: e.target.value })}>
                    <option value="">Nenhuma</option>
                    {activeProject.useCases.map(({ id, name }) => <option key={id} value={id}>{id} - {name}</option>)}
                  </select>
                </div>
              )}
            </div>
          ) : selectedEdge ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                {[selectedEdge.sourceNodeId, selectedEdge.targetNodeId].map(id => nodes.find(node => node.id === id)?.label ?? '?').join(' → ')}
              </span>
              <div className="form-group">
                <label className="form-label" htmlFor="line-type">Tipo da ligação</label>
                <select
                  id="line-type"
                  className="form-select"
                  value={selectedEdge.type}
                  onChange={e => {
                    const type = e.target.value as DiagramEdgeType;
                    updateUseCaseDiagram(current => ({ ...current, edges: current.edges.map(edge => (edge.id === selectedEdge.id ? { ...edge, type, label: LABEL_OF_TYPE[type] } : edge)) }));
                  }}
                >
                  <option value="association">Associação</option>
                  <option value="generalization">Herança</option>
                  <option value="include">&lt;&lt;include&gt;&gt;</option>
                  <option value="extend">&lt;&lt;extend&gt;&gt;</option>
                </select>
              </div>
            </div>
          ) : (
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Clique num elemento ou numa linha para mudar o nome, a fronteira ou o tipo. Dois cliques no vazio criam um caso de uso.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const UseCaseDiagramView: React.FC = () => {
  const { activeProject } = useProject();

  if (!activeProject) {
    return (
      <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', margin: '2rem auto', maxWidth: '600px' }}>
        <GitFork size={48} color="var(--accent-primary)" style={{ marginBottom: '1rem' }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.5rem' }}>Nenhum Projeto Ativo</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
          Selecione um projeto existente ou carregue o projeto de exemplo para visualizar o Diagrama de Casos de Uso.
        </p>
      </div>
    );
  }

  return <UseCaseDiagram key={activeProject.id} project={activeProject} />;
};
