import React, { useState } from 'react';
import { Database, Plus, Trash2, Zap } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { BoundedContext, DomainConcept, Project, Subdomain, SubdomainType } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { classesWithoutConcept, clustersOf, groupTitle, nameCluster, placeClass, type Cluster } from '../../utils/contextSteps';
import {
  addContext,
  CONTEXT_COLORS,
  contextIssues,
  EMPTY_DOMAIN_MODEL,
  newId,
  removeContext,
  removeSubdomain,
  renameContext,
  SUBDOMAIN_TYPES,
  unregisteredContexts
} from '../../utils/domainModel';
import { isReportCategory } from '../../utils/requirementsUtils';
import { AddNamesForm } from '../common/AddNamesForm';
import { BufferedTextArea } from '../common/BufferedTextInput';
import { ContextPicker } from '../common/ContextPicker';
import { IssueList } from '../common/IssueList';
import { NameInput } from '../common/NameInput';
import { cardIntro, cardItem, cardTitle, fieldGrid } from './cardStyles';

const list: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '0.85rem' };
const summary: React.CSSProperties = { cursor: 'pointer', fontWeight: 700, fontSize: '0.95rem' };

/** The one name of a group. Lists of names go through `AddNamesForm`. */
const NameForm: React.FC<{ placeholder: string; button: string; onAdd: (name: string) => void }> = ({ placeholder, button, onAdd }) => {
  const [name, setName] = useState('');
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName('');
      }}
      style={{ display: 'flex', gap: '0.5rem', maxWidth: '460px' }}
    >
      <input type="text" className="form-input" placeholder={placeholder} aria-label={placeholder} value={name} onChange={e => setName(e.target.value)} />
      <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()} style={{ whiteSpace: 'nowrap' }}>
        <Plus size={14} />
        <span>{button}</span>
      </button>
    </form>
  );
};

const ConceptChips: React.FC<{ concepts: DomainConcept[] }> = ({ concepts }) => (
  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
    {concepts.map(({ id, name, category }) => (
      <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem', padding: '0.15rem 0.55rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-color)', background: 'var(--bg-primary)' }}>
        {category === 'Processo' ? <Zap size={12} color="#f59e0b" aria-label="Evento" /> : <Database size={12} color="#10b981" aria-label="Cadastro" />}
        {name}
      </span>
    ))}
  </div>
);

/** Step 3 of the contexts: each group left by the comparisons gets a name, and says what it owns. */
export const NameStep: React.FC<{ project: Project }> = ({ project }) => {
  const { changeProject, updateDomainModel, updateRequirementsDoc } = useProject();
  const model = project.domainModel || EMPTY_DOMAIN_MODEL;
  const clusters = clustersOf(project);
  const unregistered = unregisteredContexts(project);
  const conceptsIn = ({ conceptIds }: Cluster): DomainConcept[] => (project.domainConcepts || []).filter(({ id }) => conceptIds.includes(id));
  const withoutConcepts = model.contexts.filter(({ id }) => !clusters.some(({ context }) => context?.id === id));
  const reports = (project.requirementsDoc?.functionalCategories || []).filter(({ name }) => isReportCategory(name)).flatMap(({ requirements }) => requirements || []);
  const looseClasses = classesWithoutConcept(project);

  const changeSubdomain = (id: string, patch: Partial<Subdomain>) =>
    updateDomainModel(current => {
      const subdomains = changeById(current.subdomains, id, subdomain => ({ ...subdomain, ...patch }));
      return subdomains === current.subdomains ? current : { ...current, subdomains };
    });
  const changeContext = (id: string, patch: Partial<BoundedContext>) =>
    updateDomainModel(current => {
      const contexts = changeById(current.contexts, id, context => ({ ...context, ...patch }));
      return contexts === current.contexts ? current : { ...current, contexts };
    });
  /** The type is of the part of the business the context serves. Without one, the context gets a part with its name. */
  const changeType = (context: BoundedContext, patch: Pick<Subdomain, 'type'> | Pick<Subdomain, 'justification'>) =>
    updateDomainModel(current => {
      const known = current.subdomains.find(({ id }) => id === current.contexts.find(({ id }) => id === context.id)?.subdomainId);
      if (known) return { ...current, subdomains: current.subdomains.map(subdomain => (subdomain === known ? { ...subdomain, ...patch } : subdomain)) };
      const subdomain = { id: newId('sub'), name: context.name, ...patch };
      return { ...current, subdomains: [...current.subdomains, subdomain], contexts: changeById(current.contexts, context.id, other => ({ ...other, subdomainId: subdomain.id })) };
    });

  const countIn = (items: { context?: string }[] | undefined, name: string): number =>
    (items || []).filter(({ context }) => context?.trim().toLowerCase() === name.toLowerCase()).length;
  /** "1 classe · 2 termos", or nothing when nobody uses the name. */
  const usageOf = (name: string): string => {
    const uses: [{ context?: string }[] | undefined, string, string][] = [
      [reports, 'relatório', 'relatórios'],
      [project.useCases, 'caso de uso', 'casos de uso'],
      [project.conceptualModel?.nodes, 'classe do modelo conceitual', 'classes do modelo conceitual'],
      [project.classDiagram?.nodes, 'classe', 'classes'],
      [model.glossary, 'termo', 'termos'],
      [model.stateMachines, 'entidade com estados', 'entidades com estados']
    ];
    return uses
      .map(([items, one, many]) => ({ count: countIn(items, name), one, many }))
      .filter(({ count }) => count > 0)
      .map(({ count, one, many }) => `${count} ${count === 1 ? one : many}`)
      .join(' · ');
  };

  const handleRemoveSubdomain = (subdomain: Subdomain) => {
    const isBlank = !subdomain.responsibility && !subdomain.justification && !model.contexts.some(({ subdomainId }) => subdomainId === subdomain.id);
    if (isBlank || confirm(`Remover o subdomínio ${subdomain.name}? Os contextos dele ficam, sem subdomínio.`)) {
      updateDomainModel(current => removeSubdomain(current, subdomain.id));
    }
  };

  const handleRemoveContext = (context: BoundedContext) => {
    const usage = usageOf(context.name);
    const relations = model.relations.filter(relation => relation.supplierId === context.id || relation.consumerId === context.id).length;
    const warnings = [
      usage && `Ainda usa este nome: ${usage}.`,
      relations > 0 && `Saem do mapa as ligações dele (${relations}).`
    ].filter(Boolean);
    const isBlank = !usage && relations === 0 && !context.owns && !context.doesNotOwn;
    if (isBlank || confirm([`Remover o contexto ${context.name}?`, ...warnings].join('\n\n'))) {
      updateDomainModel(current => removeContext(current, context.id));
    }
  };

  const handleNameCluster = (cluster: Cluster, name: string) => {
    if (nameCluster(project, cluster.groupIds[0], name) === project) {
      alert(`${name} já é o nome de outro grupo. Para juntar os dois, volte ao passo 2.`);
      return;
    }
    changeProject(current => nameCluster(current, cluster.groupIds[0], name));
  };

  const renderContext = (context: BoundedContext, concepts: DomainConcept[]) => {
    const subdomain = model.subdomains.find(({ id }) => id === context.subdomainId);
    return (
      <div key={context.id} style={{ ...cardItem, borderLeft: `8px solid ${context.color || 'var(--border-color)'}` }}>
        {concepts.length > 0 && <ConceptChips concepts={concepts} />}
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <NameInput
            label="Nome do contexto"
            value={context.name}
            onCommit={name => {
              if (renameContext(model, context.id, name) === model) alert(`O nome ficou como estava, "${context.name}": já existe um contexto chamado ${name}.`);
              else updateDomainModel(current => renameContext(current, context.id, name));
            }}
            style={{ fontWeight: 700, maxWidth: '260px' }}
          />
          <select
            className="form-select"
            aria-label={`Tipo de ${context.name}`}
            value={subdomain?.type || ''}
            onChange={e => changeType(context, { type: (e.target.value || undefined) as SubdomainType | undefined })}
            style={{ width: '170px' }}
          >
            <option value="">Tipo…</option>
            {SUBDOMAIN_TYPES.map(({ value }) => <option key={value} value={value}>{value}</option>)}
          </select>
          <div role="group" aria-label={`Cor de ${context.name}`} style={{ display: 'flex', gap: '0.25rem' }}>
            {CONTEXT_COLORS.map(({ name, value }) => (
              <button
                key={value}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={context.color === value}
                onClick={() => changeContext(context.id, { color: value })}
                style={{ width: '20px', height: '20px', borderRadius: '4px', background: value, cursor: 'pointer', border: context.color === value ? '2px solid var(--text-primary)' : '1px solid var(--border-color)' }}
              />
            ))}
          </div>
          <span style={{ flex: 1, minWidth: '160px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{usageOf(context.name)}</span>
          {concepts.length === 0 && (
            <button className="btn btn-danger btn-sm" style={{ padding: '0.3rem' }} title={`Remover ${context.name}`} onClick={() => handleRemoveContext(context)}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
        <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
          {SUBDOMAIN_TYPES.find(({ value }) => value === subdomain?.type)?.hint}
        </span>
        <div style={fieldGrid}>
          <label className="form-label">
            Possui
            <BufferedTextArea className="form-textarea" rows={2} placeholder="Dados e regras que só ele guarda e muda" value={context.owns || ''} onCommit={text => changeContext(context.id, { owns: text.trim() || undefined })} />
          </label>
          <label className="form-label">
            Não possui
            <BufferedTextArea className="form-textarea" rows={2} placeholder="O que ele usa e é de outro contexto. Diga de qual" value={context.doesNotOwn || ''} onCommit={text => changeContext(context.id, { doesNotOwn: text.trim() || undefined })} />
          </label>
          <label className="form-label">
            Por que é deste tipo
            <BufferedTextArea className="form-textarea" rows={2} placeholder="Por que é principal, de suporte ou genérico neste negócio" value={subdomain?.justification || ''} onCommit={text => changeType(context, { justification: text.trim() || undefined })} />
          </label>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="card">
        <h3 style={cardTitle}>Passo 3: dar nome aos contextos</h3>
        <p style={cardIntro}>
          Cada grupo que sobrou da comparação é um contexto delimitado: um modelo com fronteira, dono dos seus dados e das suas palavras.
          No código, cada um vira um módulo. Ao receber o nome, ele ganha uma cor, que pinta os conceitos, as classes e a caixa no mapa.
        </p>
        {unregistered.length > 0 && (
          <div style={{ ...cardItem, display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem', fontSize: '0.85rem' }}>
            <span>Já usados no projeto e ainda sem cadastro: <strong>{unregistered.join(', ')}</strong></span>
            <button className="btn btn-primary btn-sm" onClick={() => updateDomainModel(current => unregistered.reduce((all, name) => addContext(all, name, project), current))}>
              <Plus size={14} />
              <span>Cadastrar</span>
            </button>
          </div>
        )}
        {clusters.length === 0 && <p style={{ fontSize: '0.9rem' }}>Os contextos saem dos grupos. Monte-os no passo 1 e compare-os no passo 2.</p>}
        <div style={list}>
          {clusters.map(cluster =>
            cluster.context ? (
              renderContext(cluster.context, conceptsIn(cluster))
            ) : (
              <div key={cluster.groupIds[0]} style={{ ...cardItem, borderLeft: '8px solid var(--border-color)' }}>
                <ConceptChips concepts={conceptsIn(cluster)} />
                <NameForm placeholder={`Nome do contexto de ${groupTitle(project, cluster.conceptIds)}`} button="Dar nome" onAdd={name => handleNameCluster(cluster, name)} />
              </div>
            )
          )}
        </div>
        <IssueList issues={contextIssues(project)} />
      </div>

      <div className="card">
        <h3 style={cardTitle}>Contextos sem conceito</h3>
        <p style={cardIntro}>
          Um contexto pode existir só para um serviço do negócio que nenhum conceito mostra, como avisar as pessoas. Ele não sai dos grupos:
          acrescente aqui. Login e histórico do que mudou já vêm prontos no projeto e não são contextos.
        </p>
        <div style={list}>{withoutConcepts.map(context => renderContext(context, []))}</div>
        <AddNamesForm
          button="Adicionar contexto"
          placeholder="Um contexto, ou vários separados por vírgula"
          label="Novo contexto"
          existing={model.contexts.map(({ name }) => name)}
          onAdd={names => updateDomainModel(current => names.reduce((all, name) => addContext(all, name, project), current))}
          style={{ maxWidth: '520px' }}
        />
      </div>

      {model.contexts.length > 0 && (looseClasses.length > 0 || reports.length > 0) && (
        <div className="card">
          <h3 style={cardTitle}>Classes e relatórios</h3>
          <p style={cardIntro}>
            As classes com nome de conceito já seguem o contexto dele. Diga o contexto das outras e o dos relatórios: é ele que responde pelos
            dados que aparecem ali.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.5rem 1rem', fontSize: '0.875rem' }}>
            {looseClasses.map(node => (
              <div key={node.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span>{node.label}</span>
                <ContextPicker
                  label={`Contexto da classe ${node.label}`}
                  value={node.context}
                  onChange={context => changeProject(current => placeClass(current, node, context))}
                />
              </div>
            ))}
            {reports.map(report => (
              <div key={report.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span>{report.id} {report.name}</span>
                <ContextPicker
                  label={`Contexto do relatório ${report.name}`}
                  value={report.context}
                  onChange={context =>
                    updateRequirementsDoc(doc => ({
                      ...doc,
                      functionalCategories: doc.functionalCategories.map(category => ({ ...category, requirements: changeById(category.requirements, report.id, other => ({ ...other, context })) }))
                    }))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <details className="card">
        <summary style={summary}>Subdomínios do negócio{model.subdomains.length > 0 && ` (${model.subdomains.length})`}</summary>
        <p style={cardIntro}>
          O contexto é do <strong>software</strong>, e o subdomínio é a parte do <strong>negócio</strong> que ele atende, que existiria mesmo
          sem o sistema. Cada contexto já nasce com um, do mesmo nome. Mexa aqui só quando não for um para um: dois contextos que atendem à
          mesma parte, ou uma parte do negócio que fica fora do sistema.
        </p>
        <div style={list}>
          {model.subdomains.map(subdomain => (
            <div key={subdomain.id} style={cardItem}>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <NameInput label="Nome do subdomínio" value={subdomain.name} onCommit={name => changeSubdomain(subdomain.id, { name })} style={{ fontWeight: 700, width: '260px' }} />
                <select
                  className="form-select"
                  aria-label={`Classificação de ${subdomain.name}`}
                  value={subdomain.type || ''}
                  onChange={e => changeSubdomain(subdomain.id, { type: (e.target.value || undefined) as SubdomainType | undefined })}
                  style={{ width: '170px' }}
                >
                  <option value="">Tipo…</option>
                  {SUBDOMAIN_TYPES.map(({ value }) => <option key={value} value={value}>{value}</option>)}
                </select>
                <span style={{ flex: 1 }} />
                <button className="btn btn-danger btn-sm" style={{ padding: '0.3rem' }} title={`Remover ${subdomain.name}`} onClick={() => handleRemoveSubdomain(subdomain)}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div style={fieldGrid}>
                <label className="form-label">
                  O que esta parte do negócio faz
                  <BufferedTextArea className="form-textarea" value={subdomain.responsibility || ''} onCommit={text => changeSubdomain(subdomain.id, { responsibility: text.trim() || undefined })} />
                </label>
                <label className="form-label">
                  Por que é deste tipo
                  <BufferedTextArea className="form-textarea" value={subdomain.justification || ''} onCommit={text => changeSubdomain(subdomain.id, { justification: text.trim() || undefined })} />
                </label>
              </div>
            </div>
          ))}
        </div>
        {model.contexts.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '0.5rem 1rem', margin: '0 0 0.85rem', fontSize: '0.875rem' }}>
            {model.contexts.map(context => (
              <label key={context.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span>{context.name} atende a</span>
                <select className="form-select" value={context.subdomainId || ''} onChange={e => changeContext(context.id, { subdomainId: e.target.value || undefined })} style={{ width: '180px', fontSize: '0.8rem', padding: '0.3rem 0.5rem' }}>
                  <option value="">Subdomínio…</option>
                  {model.subdomains.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        <AddNamesForm
          button="Adicionar subdomínio"
          placeholder="Um subdomínio, ou vários separados por vírgula"
          label="Novo subdomínio"
          existing={model.subdomains.map(({ name }) => name)}
          onAdd={names => {
            const added = names.map(name => ({ id: newId('sub'), name }));
            updateDomainModel(current => ({ ...current, subdomains: [...current.subdomains, ...added] }));
          }}
          style={{ maxWidth: '520px' }}
        />
      </details>
    </>
  );
};
