import React, { useState } from 'react';
import { Database, Plus, RotateCcw, Zap } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { DomainConcept, Project } from '../../types/project';
import { affinitiesOf, clustersOf, conceptsWithoutGroup, groupTitle, moveConcept, planOf, restartPlan, startPlan } from '../../utils/contextSteps';
import { cardIntro, cardItem, cardTitle } from './cardStyles';

const NEW_GROUP = '__new__';

/** Step 1 of the contexts: the concepts around each event. The tool sets the groups up and the student arranges them. */
export const GroupStep: React.FC<{ project: Project }> = ({ project }) => {
  const { changeProject, setCurrentView } = useProject();
  const [draggedId, setDraggedId] = useState<string>();
  const [targetId, setTargetId] = useState<string>();
  const concepts = project.domainConcepts || [];
  const plan = planOf(project);
  const clusters = clustersOf(project);

  if (concepts.length === 0) {
    return (
      <div className="card">
        <h3 style={cardTitle}>Passo 1: agrupar</h3>
        <p style={cardIntro}>Os grupos saem dos conceitos. Escreva primeiro os cadastros e os eventos do sistema.</p>
        <button className="btn btn-primary btn-sm" onClick={() => setCurrentView('domain-concepts')}>Ir para Conceitos do Domínio</button>
      </div>
    );
  }

  const move = (conceptId: string, groupId: string) => changeProject(current => moveConcept(current, conceptId, groupId === NEW_GROUP ? undefined : groupId));
  const titleOf = (groupId: string): string => groupTitle(project, plan?.groups.find(({ id }) => id === groupId)?.conceptIds || []);
  const groupOf = (conceptId: string): string | undefined => plan?.groups.find(({ conceptIds }) => conceptIds.includes(conceptId))?.id;

  /** Why the registration is there, and which other event has as good a claim to it. */
  const reasonOf = (concept: DomainConcept): React.ReactNode => {
    if (concept.category !== 'Cadastro') return null;
    const affinities = affinitiesOf(project, concept);
    const own = affinities.find(({ event }) => groupOf(event.id) === groupOf(concept.id));
    const home = clusters.find(({ conceptIds }) => conceptIds.includes(concept.id));
    // An event of the same context has no claim to make: the two groups were joined
    const rival = affinities.find(({ event, points }) => !home?.conceptIds.includes(event.id) && points >= (own?.points ?? 0));
    return (
      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
        {own ? `Com ${own.event.name}: ${own.reasons.join(', ')}.` : 'Nenhum evento deste grupo o usa.'}
        {rival && (
          <span style={{ display: 'block', color: own?.points === rival.points ? 'var(--accent-warning)' : undefined }}>
            {own?.points === rival.points
              ? `Empate com ${rival.event.name}: ${rival.reasons.join(', ')}. Deixe no grupo que muda ${concept.name} no dia a dia, ou leve para um grupo novo.`
              : `Também com ${rival.event.name}: ${rival.reasons.join(', ')}.`}
          </span>
        )}
      </span>
    );
  };

  const renderConcept = (concept: DomainConcept) => (
    <div
      key={concept.id}
      draggable
      onDragStart={e => {
        e.dataTransfer.setData('text/plain', concept.id);
        e.dataTransfer.effectAllowed = 'move';
        setDraggedId(concept.id);
      }}
      onDragEnd={() => {
        setDraggedId(undefined);
        setTargetId(undefined);
      }}
      style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-primary)', padding: '0.5rem 0.65rem', cursor: 'grab', opacity: draggedId === concept.id ? 0.5 : 1 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
        {concept.category === 'Processo' ? <Zap size={14} color="#f59e0b" aria-label="Evento" /> : <Database size={14} color="#10b981" aria-label="Cadastro" />}
        <strong style={{ flex: 1, minWidth: '90px', fontSize: '0.9rem' }}>{concept.name}</strong>
        <select
          className="form-select"
          aria-label={`Mover ${concept.name} para outro grupo`}
          value=""
          onChange={e => move(concept.id, e.target.value)}
          style={{ width: '96px', fontSize: '0.75rem', padding: '0.2rem 0.4rem' }}
        >
          <option value="">Mover…</option>
          {plan?.groups.filter(({ id }) => id !== groupOf(concept.id)).map(({ id }) => <option key={id} value={id}>para {titleOf(id)}</option>)}
          <option value={NEW_GROUP}>para um grupo novo</option>
        </select>
      </div>
      {plan && reasonOf(concept)}
    </div>
  );

  const dropZone = (groupId: string) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setTargetId(groupId);
    },
    onDragLeave: () => setTargetId(undefined),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setTargetId(undefined);
      const id = e.dataTransfer.getData('text/plain');
      if (concepts.some(concept => concept.id === id)) move(id, groupId);
    }
  });
  const loose = conceptsWithoutGroup(project);
  const hasContexts = concepts.some(({ context }) => context?.trim());

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h3 style={cardTitle}>Passo 1: agrupar pelos eventos</h3>
        {plan && (
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              if (confirm('Montar os grupos de novo, a partir dos eventos?\n\nOs grupos que você arrumou e as respostas do passo 2 se perdem. Os contextos já criados ficam, sem conceitos.')) changeProject(restartPlan);
            }}
          >
            <RotateCcw size={14} />
            <span>Montar de novo</span>
          </button>
        )}
      </div>
      <p style={cardIntro}>
        Cada evento começa um grupo, e cada cadastro fica com o evento que mais o usa: o que tem linha com ele no modelo, regra em comum
        ou requisito que o cita. A ferramenta monta e você arruma: arraste um conceito para outro grupo, ou use "Mover…".
      </p>
      {!plan ? (
        <button className="btn btn-primary" onClick={() => changeProject(startPlan)}>
          {hasContexts ? 'Começar pelos contextos que já existem' : 'Montar os grupos'}
        </button>
      ) : (
        <>
          {loose.length > 0 && (
            <div style={{ ...cardItem, borderColor: 'var(--accent-warning)', marginBottom: '0.75rem' }}>
              <strong style={{ fontSize: '0.85rem' }}>Ainda sem grupo</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.5rem', marginTop: '0.5rem' }}>{loose.map(renderConcept)}</div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '0.75rem', alignItems: 'start' }}>
            {plan.groups.map(group => {
              const context = clusters.find(({ groupIds }) => groupIds.includes(group.id))?.context;
              return (
                <section
                  key={group.id}
                  aria-label={`Grupo de ${titleOf(group.id)}`}
                  {...dropZone(group.id)}
                  style={{ ...cardItem, borderTop: `6px solid ${context?.color || 'var(--border-color)'}`, outline: targetId === group.id ? '2px dashed var(--accent-primary)' : undefined }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    <span>Grupo de {titleOf(group.id)}</span>
                    {context && <strong style={{ color: 'var(--text-secondary)' }}>{context.name}</strong>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    {concepts.filter(({ id }) => group.conceptIds.includes(id)).sort((a, b) => Number(b.category === 'Processo') - Number(a.category === 'Processo')).map(renderConcept)}
                  </div>
                </section>
              );
            })}
            <div
              {...dropZone(NEW_GROUP)}
              style={{ ...cardItem, borderStyle: 'dashed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', minHeight: '90px', fontSize: '0.85rem', color: 'var(--text-muted)', outline: targetId === NEW_GROUP ? '2px dashed var(--accent-primary)' : undefined }}
            >
              <Plus size={14} />
              <span>Solte aqui para um grupo novo</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
