import React, { useState } from 'react';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { exportStateMachineToPNG } from '../../services/exportService';
import type { EntityState, Project, StateMachine, StateTransition } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { citationsOf, toggleRule } from '../../utils/businessRules';
import { EMPTY_DOMAIN_MODEL, isFinalState, newId, removeState, situationsToBring, stateIssues, stateName } from '../../utils/domainModel';
import { changesBetween } from '../../utils/mermaid/mermaidText';
import { applyStateText, readStateText, START_ID, stateDrawing, stateItems } from '../../utils/mermaid/stateText';
import { BufferedTextInput } from '../common/BufferedTextInput';
import { ContextPicker } from '../common/ContextPicker';
import { IssueList } from '../common/IssueList';
import { MermaidCanvas } from '../common/MermaidCanvas';
import { NameInput } from '../common/NameInput';
import { RulePicker } from '../common/RulePicker';

const heading: React.CSSProperties = { fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-primary)' };
const subheading: React.CSSProperties = { fontSize: '0.95rem', fontWeight: 700, margin: '1.25rem 0 0.5rem' };

export const StateMachinesTab: React.FC<{ project: Project }> = ({ project }) => {
  const { updateDomainModel } = useProject();
  const { stateMachines, glossary } = project.domainModel || EMPTY_DOMAIN_MODEL;
  const [openedId, setOpenedId] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [newEntity, setNewEntity] = useState('');
  const [newState, setNewState] = useState('');
  /** While the two ends are clicked in the drawing. The start is one of the possible first ends. */
  const [linking, setLinking] = useState<{ sourceId?: string } | null>(null);
  const machine = stateMachines.find(({ id }) => id === openedId) ?? stateMachines[0];

  const changeMachine = (change: (current: StateMachine) => StateMachine) =>
    updateDomainModel(current => {
      const changed = changeById(current.stateMachines, machine.id, change);
      return changed === current.stateMachines ? current : { ...current, stateMachines: changed };
    });
  const changeState = (id: string, patch: Partial<EntityState>) =>
    changeMachine(current => {
      const states = changeById(current.states, id, state => ({ ...state, ...patch }));
      return states === current.states ? current : { ...current, states };
    });
  const changeTransition = (id: string, change: (transition: StateTransition) => StateTransition) =>
    changeMachine(current => {
      const transitions = changeById(current.transitions, id, change);
      return transitions === current.transitions ? current : { ...current, transitions };
    });

  const handleAddMachine = (e: React.FormEvent) => {
    e.preventDefault();
    const entity = newEntity.trim();
    if (!entity) return;
    // It may be typed as the concept (Empréstimo) or as the class (Emprestimo)
    const isEntity = (name: string | undefined): boolean => name?.trim().toLowerCase() === entity.toLowerCase();
    const context =
      project.domainConcepts?.find(({ name }) => isEntity(name))?.context ?? glossary.find(({ term, codeName }) => isEntity(term) || isEntity(codeName))?.context;
    const added: StateMachine = { id: newId('sm'), entity, context, states: [], transitions: [] };
    updateDomainModel(current => ({ ...current, stateMachines: [...current.stateMachines, added] }));
    setOpenedId(added.id);
    setNewEntity('');
  };

  /** The first state is the one the entity is born in. */
  const addStates = (names: string[]) => {
    const added = names.map((name): EntityState => ({ id: newId('st'), name }));
    changeMachine(current => ({
      ...current,
      states: [...current.states, ...added],
      transitions:
        current.states.length === 0 && current.transitions.length === 0 ? [{ id: newId('tr'), to: added[0].id, event: '' }] : current.transitions
    }));
    setSelectedId(added[0].id);
  };
  const addState = (name: string) => addStates([name]);
  const written = machine ? situationsToBring(project, machine) : [];
  const handleAddState = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newState.trim()) return;
    addState(newState.trim());
    setNewState('');
  };
  const handleAskState = () => {
    const name = (prompt('Nome da situação (ex.: emprestado):') || '').trim();
    if (name) addState(name);
  };

  const addTransition = (from: string | undefined, to: string) => {
    const added: StateTransition = { id: newId('tr'), from, to, event: '' };
    changeMachine(current => ({ ...current, transitions: [...current.transitions, added] }));
    setSelectedId(added.id);
  };
  const handlePick = (id: string) => {
    if (!linking?.sourceId || (linking.sourceId !== START_ID && !machine.states.some(state => state.id === linking.sourceId))) setLinking({ sourceId: id });
    // Nothing goes to the start, and a state may go to itself (renovar)
    else if (id !== START_ID) {
      addTransition(linking.sourceId === START_ID ? undefined : linking.sourceId, id);
      setLinking(null);
    }
  };
  const selectedState = machine?.states.find(({ id }) => id === selectedId);

  const stateOptions = machine?.states.map(({ id, name }) => <option key={id} value={id}>{name}</option>);

  return (
    <>
      <div className="card">
        <h3 style={heading}>Estados</h3>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.35rem 0 1rem', maxWidth: '85ch' }}>
          Algumas entidades mudam de situação, e cada situação permite umas operações e proíbe outras. Desenhe só essas: uma
          entidade que apenas existe não precisa de estados.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {stateMachines.map(({ id, entity }) => (
            <button
              key={id}
              className={`btn btn-sm ${id === machine?.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => {
                setOpenedId(id);
                setSelectedId(undefined);
                setLinking(null);
              }}
            >
              {entity}
            </button>
          ))}
          <form onSubmit={handleAddMachine} style={{ display: 'flex', gap: '0.5rem' }}>
            <input type="text" list="state-entities" className="form-input" placeholder="Entidade" aria-label="Entidade que muda de situação" value={newEntity} onChange={e => setNewEntity(e.target.value)} style={{ width: '200px' }} />
            <datalist id="state-entities">
              {(project.domainConcepts || []).map(({ id, name }) => <option key={id} value={name} />)}
            </datalist>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!newEntity.trim()} style={{ whiteSpace: 'nowrap' }}>
              <Plus size={14} />
              <span>Adicionar entidade</span>
            </button>
          </form>
        </div>
      </div>

      {machine && (
        <div className="card">
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <h3 style={heading}>{machine.entity}</h3>
            <ContextPicker label={`Contexto de ${machine.entity}`} value={machine.context} onChange={context => changeMachine(current => ({ ...current, context }))} />
            <button
              className="btn btn-danger btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                if (machine.states.length === 0 || confirm(`Remover os estados e as transições de ${machine.entity}?`)) {
                  updateDomainModel(current => ({ ...current, stateMachines: current.stateMachines.filter(({ id }) => id !== machine.id) }));
                }
              }}
            >
              <Trash2 size={13} />
              <span>Remover</span>
            </button>
          </div>

          <MermaidCanvas
            key={machine.id}
            label={`Estados de ${machine.entity}`}
            drawing={stateDrawing(machine)}
            selectedId={selectedId}
            onSelect={setSelectedId}
            linking={linking ? { sourceId: linking.sourceId, onPick: handlePick } : undefined}
            onCreate={handleAskState}
            onExport={() => exportStateMachineToPNG(project, machine)}
            empty="Crie a primeira situação: é nela que a entidade nasce."
            text={{
              title: `Estados de ${machine.entity} em texto`,
              read: readStateText,
              preview: (parsed, mode) => changesBetween(stateItems(machine), stateItems(applyStateText(machine, parsed, mode))),
              onApply: (parsed, mode) => changeMachine(current => applyStateText(current, parsed, mode))
            }}
          >
            <button className="btn btn-primary btn-sm" onClick={handleAskState}>
              <Plus size={14} />
              <span>Situação</span>
            </button>
            <button className={`btn btn-sm ${linking ? 'btn-primary' : 'btn-outline'}`} disabled={machine.states.length === 0} onClick={() => setLinking(linking ? null : { sourceId: selectedState?.id })}>
              <ArrowUpRight size={14} />
              <span>{linking ? 'Cancelar a ligação' : selectedState ? `De ${selectedState.name} para…` : 'Ligar'}</span>
            </button>
            {written.length > 0 && !linking && (
              <button className="btn btn-outline btn-sm" title={written.join(', ')} onClick={() => addStates(written)}>
                <Plus size={14} />
                <span>Trazer do campo Situação ({written.length})</span>
              </button>
            )}
            {linking && (
              <span role="status" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {linking.sourceId ? `Clique na situação para onde vai quem está em ${stateName(machine, linking.sourceId === START_ID ? undefined : linking.sourceId)}` : 'Clique na situação de onde sai'}
              </span>
            )}
          </MermaidCanvas>

          <h4 style={subheading}>Situações</h4>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {machine.states.map(state => (
              <span key={state.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', border: `1px solid ${state.id === selectedId ? 'var(--accent-primary)' : 'var(--border-color)'}`, borderRadius: 'var(--radius-full)', padding: '0.15rem 0.5rem 0.15rem 0.25rem' }}>
                <NameInput label="Nome da situação" value={state.name} onCommit={name => changeState(state.id, { name })} style={{ width: 'auto', minWidth: '8ch', border: 'none', background: 'transparent', padding: '0.2rem 0.4rem', fontWeight: 600, fieldSizing: 'content' } as React.CSSProperties} />
                {isFinalState(machine, state.id) && <span className="badge badge-purple" title="Nenhuma transição sai daqui">final</span>}
                <button
                  title={`Remover ${state.name} e as transições dele`}
                  onClick={() => changeMachine(current => removeState(current, state.id))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-danger)', display: 'flex' }}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
            <form onSubmit={handleAddState} style={{ display: 'flex', gap: '0.4rem' }}>
              <input type="text" className="form-input" placeholder="Ex.: emprestado" aria-label="Nova situação" value={newState} onChange={e => setNewState(e.target.value)} style={{ width: '170px' }} />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!newState.trim()}>
                <Plus size={14} />
                <span>Situação</span>
              </button>
            </form>
          </div>

          {machine.states.length > 0 && (
            <>
              <h4 style={subheading}>Transições</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {machine.transitions.map(transition => (
                  <div
                    key={transition.id}
                    onFocus={() => setSelectedId(transition.id)}
                    style={{ border: `1px solid ${transition.id === selectedId ? 'var(--accent-primary)' : 'var(--border-color)'}`, borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.7rem 0.9rem' }}
                  >
                    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'end', flexWrap: 'wrap' }}>
                      <label className="form-label" style={{ width: '170px' }}>
                        De
                        <select className="form-select" value={transition.from ?? START_ID} onChange={e => changeTransition(transition.id, current => ({ ...current, from: e.target.value === START_ID ? undefined : e.target.value }))}>
                          <option value={START_ID}>● início</option>
                          {stateOptions}
                        </select>
                      </label>
                      <label className="form-label" style={{ width: '170px' }}>
                        Para
                        <select className="form-select" value={transition.to} onChange={e => changeTransition(transition.id, current => ({ ...current, to: e.target.value }))}>{stateOptions}</select>
                      </label>
                      <label className="form-label" style={{ flex: 1, minWidth: '170px' }}>
                        O que provoca
                        <BufferedTextInput type="text" className="form-input" placeholder="Ex.: devolver" value={transition.event} onCommit={text => changeTransition(transition.id, current => ({ ...current, event: text.trim() }))} />
                      </label>
                      <label className="form-label" style={{ flex: 1.4, minWidth: '200px' }}>
                        Só se
                        <BufferedTextInput type="text" className="form-input" placeholder="Condição, quando houver" value={transition.condition || ''} onCommit={text => changeTransition(transition.id, current => ({ ...current, condition: text.trim() || undefined }))} />
                      </label>
                      <button className="btn btn-danger btn-sm" style={{ padding: '0.35rem', marginBottom: '0.35rem' }} title="Remover a transição" onClick={() => changeMachine(current => ({ ...current, transitions: current.transitions.filter(({ id }) => id !== transition.id) }))}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ marginTop: '0.5rem' }}>
                      <div className="form-label">Regras de negócio que a transição segue</div>
                      <RulePicker
                        rules={project.requirementsDoc?.businessRules}
                        value={citationsOf(transition.rules)}
                        onToggle={citation => changeTransition(transition.id, current => ({ ...current, rules: toggleRule(current.rules, citation) || undefined }))}
                        emptyText="O Documento de Requisitos ainda não tem regras de negócio."
                      />
                    </div>
                  </div>
                ))}
              </div>
              <button
                className="btn btn-outline btn-sm"
                style={{ marginTop: '0.6rem' }}
                onClick={() => {
                  const last = machine.states[machine.states.length - 1].id;
                  const isBorn = machine.transitions.some(({ from }) => from === undefined);
                  addTransition(isBorn ? machine.states[0].id : undefined, isBorn ? last : machine.states[0].id);
                }}
              >
                <Plus size={14} />
                <span>Adicionar transição</span>
              </button>
            </>
          )}
          <IssueList issues={stateIssues(machine, project.requirementsDoc)} />
        </div>
      )}
    </>
  );
};
