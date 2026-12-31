import React, { useState } from 'react';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { exportContextMapToPNG } from '../../services/exportService';
import type { BoundaryForm, ContextRelation, ExternalSystem, Project, RelationChannel, TeamRelation } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { listOf } from '../../utils/businessRules';
import {
  addContext,
  BOUNDARY_FORMS,
  EMPTY_DOMAIN_MODEL,
  mapIssues,
  nameOnMap,
  newId,
  newRelation,
  RELATION_CHANNELS,
  relationTitle,
  removeExternalSystem,
  TEAM_RELATIONS
} from '../../utils/domainModel';
import { contextsInUse, mapHints } from '../../utils/contextSteps';
import { applyMapText, mapDrawing, mapItems, readMapText } from '../../utils/mermaid/contextMapText';
import { changesBetween } from '../../utils/mermaid/mermaidText';
import { BufferedTextArea, BufferedTextInput } from '../common/BufferedTextInput';
import { IssueList } from '../common/IssueList';
import { MermaidCanvas } from '../common/MermaidCanvas';
import { NameInput } from '../common/NameInput';
import { cardIntro as intro, cardTitle as title } from './cardStyles';

const item: React.CSSProperties = { border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.7rem 0.9rem' };
const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.75rem', marginTop: '0.75rem' };

interface ChoiceProps<T extends string> {
  label: string;
  value: T | undefined;
  options: { value: T; hint: string }[];
  onChange: (value: T | undefined) => void;
}

const Choice = <T extends string>({ label, value, options, onChange }: ChoiceProps<T>) => (
  <label className="form-label">
    {label}
    <select className="form-select" value={value || ''} onChange={e => onChange((e.target.value || undefined) as T | undefined)}>
      <option value="">não se aplica</option>
      {options.map(option => <option key={option.value} value={option.value}>{option.value}</option>)}
    </select>
    <span style={{ display: 'block', minHeight: '1.2em', fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-muted)', marginTop: '0.2rem' }}>
      {options.find(option => option.value === value)?.hint}
    </span>
  </label>
);

export const ContextMapTab: React.FC<{ project: Project }> = ({ project }) => {
  const { updateDomainModel } = useProject();
  const [selectedId, setSelectedId] = useState<string>();
  const [newSystem, setNewSystem] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [consumerId, setConsumerId] = useState('');
  /** While the two ends are clicked in the drawing. The supplier comes first. */
  const [linking, setLinking] = useState<{ sourceId?: string } | null>(null);
  const model = project.domainModel || EMPTY_DOMAIN_MODEL;
  const hints = mapHints(project);
  const lastingIds = contextsInUse(project);

  const changeRelation = (id: string, patch: Partial<ContextRelation>) =>
    updateDomainModel(current => {
      const relations = changeById(current.relations, id, relation => ({ ...relation, ...patch }));
      return relations === current.relations ? current : { ...current, relations };
    });
  /** Choosing the one on the other side turns the arrow around: nothing supplies itself. */
  const changeSide = ({ id, supplierId, consumerId }: ContextRelation, side: 'supplierId' | 'consumerId', value: string) => {
    const isOther = value === (side === 'supplierId' ? consumerId : supplierId);
    changeRelation(id, isOther ? { supplierId: consumerId, consumerId: supplierId } : { [side]: value });
  };
  const changeSystem = (id: string, patch: Partial<ExternalSystem>) =>
    updateDomainModel(current => {
      const externalSystems = changeById(current.externalSystems, id, system => ({ ...system, ...patch }));
      return externalSystems === current.externalSystems ? current : { ...current, externalSystems };
    });
  const handleRemoveSystem = ({ id, name, description }: ExternalSystem) => {
    const links = model.relations.filter(relation => relation.supplierId === id || relation.consumerId === id).length;
    if ((links === 0 && !description) || confirm(`Remover o sistema externo ${name}?${links > 0 ? `\n\nSaem do mapa as ligações dele (${links}).` : ''}`)) {
      updateDomainModel(current => removeExternalSystem(current, id));
    }
  };

  const addRelation = (supplier: string, consumer: string, reason?: string) => {
    const relation = newRelation(model, supplier, consumer, reason);
    updateDomainModel(current => ({ ...current, relations: [...current.relations, relation] }));
    setSelectedId(relation.id);
    setSupplierId('');
    setConsumerId('');
  };

  const sideOptions = (
    <>
      <optgroup label="Contextos">
        {model.contexts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </optgroup>
      {model.externalSystems.length > 0 && (
        <optgroup label="Sistemas externos">
          {model.externalSystems.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </optgroup>
      )}
    </>
  );

  const askName = (question: string): string => (prompt(question) || '').trim();
  const handleAddContext = () => {
    const name = askName('Nome do contexto:');
    if (name) updateDomainModel(current => addContext(current, name, project));
  };
  const addSystem = (name: string) => updateDomainModel(current => ({ ...current, externalSystems: [...current.externalSystems, { id: newId('ext'), name }] }));
  const handlePick = (id: string) => {
    if (![...model.contexts, ...model.externalSystems].some(box => box.id === linking?.sourceId)) setLinking({ sourceId: id });
    else if (linking?.sourceId && linking.sourceId !== id) {
      addRelation(linking.sourceId, id);
      setLinking(null);
    }
  };
  const selectedBox = [...model.contexts, ...model.externalSystems].find(({ id }) => id === selectedId);

  return (
    <>
      <div className="card">
        <h3 style={title}>Passo 4: ligar os contextos</h3>
        <p style={intro}>
          O mapa de contexto mostra quem fornece o quê para quem: a seta vai de quem fornece para quem usa. Crie e ligue as caixas pelos
          botões, e clique numa seta para dizer, logo abaixo, o que passa por ela.
        </p>
        <MermaidCanvas
          label="Mapa de contexto"
          drawing={mapDrawing(model)}
          selectedId={selectedId}
          onSelect={setSelectedId}
          linking={linking ? { sourceId: linking.sourceId, onPick: handlePick } : undefined}
          onCreate={handleAddContext}
          onExport={() => exportContextMapToPNG(project)}
          empty="O mapa liga os contextos entre si e aos sistemas de fora. Dê nome aos contextos primeiro, no passo 3."
          text={{
            title: 'Mapa de contexto em texto',
            read: readMapText,
            preview: (parsed, mode) => {
              const changesWith = (ids: string[]) => changesBetween(mapItems(model), mapItems(applyMapText(model, parsed, mode, ids)));
              const changes = changesWith(lastingIds);
              const staying = changesWith([]).removed.filter(name => !changes.removed.includes(name));
              return { ...changes, note: staying.length > 0 ? `Mesmo fora do texto, ${staying.length > 1 ? 'ficam' : 'fica'} ${listOf(staying)}, por ter conceitos: para tirar, mude os grupos nos passos 1 e 2.` : undefined };
            },
            onApply: (parsed, mode) => updateDomainModel(current => applyMapText(current, parsed, mode, lastingIds))
          }}
        >
          <button className="btn btn-primary btn-sm" onClick={handleAddContext}>
            <Plus size={14} />
            <span>Contexto</span>
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              const name = askName('Nome do sistema de fora:');
              if (name) addSystem(name);
            }}
          >
            <Plus size={14} />
            <span>Sistema de fora</span>
          </button>
          <button className={`btn btn-sm ${linking ? 'btn-primary' : 'btn-outline'}`} disabled={model.contexts.length + model.externalSystems.length < 2} onClick={() => setLinking(linking ? null : { sourceId: selectedBox?.id })}>
            <ArrowUpRight size={14} />
            <span>{linking ? 'Cancelar a ligação' : selectedBox ? `Ligar ${selectedBox.name} a…` : 'Ligar'}</span>
          </button>
          {linking && (
            <span role="status" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {linking.sourceId ? `Clique em quem usa o que ${nameOnMap(model, linking.sourceId)} fornece` : 'Clique em quem fornece'}
            </span>
          )}
        </MermaidCanvas>
        <IssueList issues={mapIssues(model)} />
      </div>

      <div className="card">
        <h3 style={title}>Ligações</h3>
        <p style={intro}>
          A seta vai de <strong>quem fornece</strong> o modelo para <strong>quem usa</strong>. Cheia: quem usa pergunta.
          Tracejada: quem fornece avisa. Uma ligação pode dizer como os times se combinam, de que forma o modelo atravessa a fronteira, ou as
          duas coisas.
        </p>
        {hints.length > 0 && (
          <div style={{ ...item, marginBottom: '0.75rem', fontSize: '0.85rem' }}>
            <strong>O modelo e as regras mostram ligações que o mapa não tem. Quem fornece?</strong> Se uma delas já passa por outro contexto, deixe-a de fora.
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.25rem' }}>
              {hints.map(hint => (
                <li key={`${hint.supplierId}|${hint.consumerId}`} style={{ marginBottom: '0.25rem' }}>
                  {nameOnMap(model, hint.supplierId)} e {nameOnMap(model, hint.consumerId)}: {hint.evidence}.{' '}
                  {[[hint.supplierId, hint.consumerId], [hint.consumerId, hint.supplierId]].map(([supplier, consumer]) => (
                    <button key={supplier} className="btn btn-outline btn-sm" style={{ padding: '0.1rem 0.5rem', marginRight: '0.35rem' }} onClick={() => addRelation(supplier, consumer)}>
                      {relationTitle(model, { supplierId: supplier, consumerId: consumer })}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.85rem' }}>
          {model.relations.map(relation => {
            const isOpen = relation.id === selectedId;
            const name = relationTitle(model, relation);
            return (
              <div key={relation.id} style={{ ...item, borderColor: isOpen ? 'var(--accent-primary)' : 'var(--border-color)' }}>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    aria-expanded={isOpen}
                    onClick={() => setSelectedId(isOpen ? undefined : relation.id)}
                    style={{ flex: 1, display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'var(--text-primary)', fontSize: '0.875rem' }}
                  >
                    <strong>{name}</strong>
                    {[relation.teams, relation.form].filter(Boolean).map(kind => <span key={kind} className="badge badge-primary">{kind}</span>)}
                    <span style={{ color: 'var(--text-secondary)' }}>{relation.passes}</span>
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    style={{ padding: '0.25rem' }}
                    title={`Remover a ligação ${name}`}
                    onClick={() => updateDomainModel(current => ({ ...current, relations: current.relations.filter(({ id }) => id !== relation.id) }))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {isOpen && (
                  <>
                    <div style={grid}>
                      <label className="form-label">
                        Quem fornece
                        <select className="form-select" value={relation.supplierId} onChange={e => changeSide(relation, 'supplierId', e.target.value)}>{sideOptions}</select>
                      </label>
                      <label className="form-label">
                        Quem usa
                        <select className="form-select" value={relation.consumerId} onChange={e => changeSide(relation, 'consumerId', e.target.value)}>{sideOptions}</select>
                      </label>
                      <Choice<TeamRelation> label="Como os times se combinam" value={relation.teams} options={TEAM_RELATIONS} onChange={teams => changeRelation(relation.id, { teams })} />
                      <Choice<BoundaryForm> label="Forma na fronteira" value={relation.form} options={BOUNDARY_FORMS} onChange={form => changeRelation(relation.id, { form })} />
                      <Choice<RelationChannel> label="Pergunta ou aviso" value={relation.channel} options={RELATION_CHANNELS} onChange={channel => changeRelation(relation.id, { channel })} />
                    </div>
                    <div style={grid}>
                      <label className="form-label">
                        O que passa
                        <BufferedTextArea className="form-textarea" placeholder="Ex.: título da obra; ExemplarDevolvido v1" value={relation.passes || ''} onCommit={text => changeRelation(relation.id, { passes: text.trim() || undefined })} />
                      </label>
                      <label className="form-label">
                        Por que esta ligação é assim
                        <BufferedTextArea className="form-textarea" placeholder="O motivo da escolha" value={relation.reason || ''} onCommit={text => changeRelation(relation.id, { reason: text.trim() || undefined })} />
                      </label>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.85rem' }}>
          <select className="form-select" aria-label="Quem fornece, na nova ligação" value={supplierId} onChange={e => setSupplierId(e.target.value)} style={{ width: '210px' }}>
            <option value="">Quem fornece…</option>
            {sideOptions}
          </select>
          <span aria-hidden="true">→</span>
          <select className="form-select" aria-label="Quem usa, na nova ligação" value={consumerId} onChange={e => setConsumerId(e.target.value)} style={{ width: '210px' }}>
            <option value="">Quem usa…</option>
            {sideOptions}
          </select>
          <button className="btn btn-primary btn-sm" disabled={!supplierId || !consumerId || supplierId === consumerId} onClick={() => addRelation(supplierId, consumerId)}>
            <Plus size={14} />
            <span>Adicionar ligação</span>
          </button>
        </div>
      </div>

      <div className="card">
        <h3 style={title}>Sistemas externos</h3>
        <p style={intro}>O que já existe fora do sistema e conversa com ele: outro sistema da organização, um serviço contratado, um calendário oficial.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.85rem' }}>
          {model.externalSystems.map(system => (
            <div key={system.id} style={{ ...item, display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <NameInput label="Nome do sistema externo" value={system.name} onCommit={name => changeSystem(system.id, { name })} style={{ width: '230px', fontWeight: 700 }} />
              <BufferedTextInput type="text" className="form-input" aria-label={`O que é ${system.name}`} placeholder="O que é e o que ele sabe" value={system.description || ''} onCommit={text => changeSystem(system.id, { description: text.trim() || undefined })} style={{ flex: 1, minWidth: '220px' }} />
              <button className="btn btn-danger btn-sm" style={{ padding: '0.3rem' }} title={`Remover ${system.name} e as ligações dele`} onClick={() => handleRemoveSystem(system)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <form
          onSubmit={e => {
            e.preventDefault();
            const name = newSystem.trim();
            if (!name) return;
            addSystem(name);
            setNewSystem('');
          }}
          style={{ display: 'flex', gap: '0.5rem', maxWidth: '460px' }}
        >
          <input type="text" className="form-input" placeholder="Nome do sistema externo" aria-label="Nome do novo sistema externo" value={newSystem} onChange={e => setNewSystem(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!newSystem.trim()} style={{ whiteSpace: 'nowrap' }}>
            <Plus size={14} />
            <span>Adicionar sistema</span>
          </button>
        </form>
      </div>
    </>
  );
};
