import React, { useState } from 'react';
import { ArrowRight, Trash2 } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { ClueAnswer, ContextComparison, Project } from '../../types/project';
import {
  answerComparison,
  clustersOf,
  comparisonIssues,
  decidedComparisons,
  factsOfPair,
  groupTitle,
  pendingPairs,
  planOf,
  removeComparison,
  verdictOf,
  type PairFacts
} from '../../utils/contextSteps';
import { BufferedTextArea } from '../common/BufferedTextInput';
import { IssueList } from '../common/IssueList';
import { cardIntro, cardItem, cardTitle } from './cardStyles';

type Clue = 'words' | 'people' | 'rules' | 'records';

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
const orNone = (items: string[]): string => items.join(', ') || 'nada escrito ainda';

/** The four clues of chapter 1, each with what the project already says about it. */
const CLUES: { key: Clue; label: string; question: string; evidence: (facts: PairFacts) => React.ReactNode }[] = [
  {
    key: 'words',
    label: 'Palavras',
    question: 'A mesma palavra quer dizer a mesma coisa nos dois lados?',
    evidence: ({ sharedWords }) => (sharedWords.length > 0 ? `Os requisitos dos dois lados falam de: ${sharedWords.join(', ')}.` : 'Nenhum conceito aparece nos requisitos dos dois lados.')
  },
  {
    key: 'people',
    label: 'Pessoas',
    question: 'Quem sabe as regras é a mesma pessoa?',
    evidence: ({ sides }) => sides.map(({ title, people }) => <span key={title} style={{ display: 'block' }}>{title}: {orNone(people)}</span>)
  },
  {
    key: 'rules',
    label: 'Regras',
    question: 'As regras tratam da mesma coisa, a ponto de uma depender da outra?',
    evidence: ({ sides, sharedRules }) => (
      <>
        <span style={{ display: 'block' }}>Nos dois lados: {sharedRules.join(', ') || 'nenhuma'}</span>
        {sides.map(({ title, rules }) => <span key={title} style={{ display: 'block' }}>Só em {title}: {rules.join(', ') || 'nenhuma'}</span>)}
      </>
    )
  },
  {
    key: 'records',
    label: 'Registros',
    question: 'O que se anota fica no mesmo lugar, na mesma ficha?',
    evidence: ({ sides, lines }) => (
      <>
        {sides.map(({ title, concepts }) => <span key={title} style={{ display: 'block' }}>{title} anota: {concepts.join(', ')}</span>)}
        {lines.length > 0 && <span style={{ display: 'block' }}>Linha no modelo: {lines.join('; ')}</span>}
      </>
    )
  }
];

const DECISIONS = { juntar: 'ficam juntos', separar: 'ficam separados' };

/** Step 2 of the contexts: the groups that touch, two at a time, by the four clues. */
export const CompareStep: React.FC<{ project: Project }> = ({ project }) => {
  const { changeProject } = useProject();
  /** The card stays on the screen after the last answer, to show the result. Empty = the next one of the list. */
  const [openIds, setOpenIds] = useState<[string, string]>();
  const [manual, setManual] = useState<[string, string]>(['', '']);
  const plan = planOf(project);

  if (!plan) {
    return (
      <div className="card">
        <h3 style={cardTitle}>Passo 2: comparar</h3>
        <p style={cardIntro}>A comparação é entre os grupos. Monte-os primeiro, no passo 1.</p>
      </div>
    );
  }

  const clusters = clustersOf(project);
  const pending = pendingPairs(project);
  const decided = decidedComparisons(project);
  const exists = (ids: [string, string] | undefined): boolean => !!ids && ids.every(id => plan.groups.some(group => group.id === id));
  const current = exists(openIds) ? factsOfPair(project, openIds!) : pending[0];
  const comparisonOf = (ids: [string, string]): ContextComparison =>
    plan.comparisons.find(({ groupIds }) => groupIds.every(id => ids.includes(id))) ?? { groupIds: ids };
  const answer = (ids: [string, string], patch: Partial<ContextComparison>) => {
    setOpenIds(ids);
    changeProject(project => answerComparison(project, ids, patch));
  };
  const rules = project.requirementsDoc?.businessRules || [];
  const titleOf = ({ sides }: PairFacts): string => sides.map(({ title }) => title).join(' × ');

  const renderCard = (facts: PairFacts) => {
    const comparison = comparisonOf(facts.groupIds);
    const { same, different, isTie, decision } = verdictOf(comparison);
    const others = pending.filter(({ groupIds }) => !groupIds.every(id => facts.groupIds.includes(id)));
    return (
      <section aria-label={`Comparação ${titleOf(facts)}`} style={{ ...cardItem, borderColor: 'var(--accent-primary)' }}>
        <div style={{ fontSize: '1rem', fontWeight: 700 }}>{titleOf(facts)}</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.6rem', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--text-muted)' }}>
                <th style={{ padding: '0.35rem 0.5rem' }}>Pista</th>
                <th style={{ padding: '0.35rem 0.5rem' }}>O que o projeto já diz</th>
                <th style={{ padding: '0.35rem 0.5rem', width: '170px' }}>Sua resposta</th>
              </tr>
            </thead>
            <tbody>
              {CLUES.map(({ key, label, question, evidence }) => (
                <tr key={key} style={{ borderTop: '1px solid var(--border-color)', verticalAlign: 'top' }}>
                  <td style={{ padding: '0.55rem 0.5rem', minWidth: '210px' }}>
                    <strong>{label}</strong>
                    <span style={{ display: 'block', color: 'var(--text-secondary)' }}>{question}</span>
                  </td>
                  <td style={{ padding: '0.55rem 0.5rem', minWidth: '240px', color: 'var(--text-secondary)' }}>{evidence(facts)}</td>
                  <td style={{ padding: '0.55rem 0.5rem' }}>
                    <div role="group" aria-label={label} style={{ display: 'flex', gap: '0.35rem' }}>
                      {(['igual', 'muda'] as ClueAnswer[]).map(value => (
                        <button
                          key={value}
                          className={`btn btn-sm ${comparison[key] === value ? 'btn-primary' : 'btn-outline'}`}
                          aria-pressed={comparison[key] === value}
                          onClick={() => answer(facts.groupIds, { [key]: comparison[key] === value ? undefined : value })}
                        >
                          {value === 'igual' ? 'Igual' : 'Muda'}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {facts.sharedRules.length > 0 && (
          <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            {facts.sharedRules.map(id => <li key={id}><strong>{id}</strong> {rules.find(rule => rule.id === id)?.statement}</li>)}
          </ul>
        )}
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem', fontSize: '0.9rem' }}>
          <span>
            {plural(same, 'igual', 'iguais')}, {plural(different, 'muda', 'mudam')}
            {isTie ? '. Empate: as pistas não decidem, a equipe decide.' : decision ? ': ' : `. ${plural(4 - same - different, 'pista sem resposta', 'pistas sem resposta')}.`}
            {!isTie && decision && <strong>{DECISIONS[decision]}</strong>}
          </span>
          {isTie &&
            (['juntar', 'separar'] as const).map(value => (
              <button key={value} className={`btn btn-sm ${comparison.decision === value ? 'btn-primary' : 'btn-outline'}`} aria-pressed={comparison.decision === value} onClick={() => answer(facts.groupIds, { decision: value })}>
                {value === 'juntar' ? 'Juntar' : 'Separar'}
              </button>
            ))}
          {decision && others.length > 0 && (
            <button className="btn btn-primary btn-sm" onClick={() => setOpenIds(undefined)}>
              <span>Próxima comparação</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
        {decision && (
          <label className="form-label" style={{ display: 'block', marginTop: '0.75rem' }}>
            {isTie ? 'Motivo da decisão' : 'Motivo (opcional)'}
            <BufferedTextArea
              className="form-textarea"
              rows={2}
              placeholder="O que pesou na decisão. Serve depois para a ADR dos contextos"
              value={comparison.reason || ''}
              onCommit={text => changeProject(project => answerComparison(project, facts.groupIds, { reason: text.trim() || undefined }))}
            />
          </label>
        )}
        {!decision && others.length > 0 && (
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.6rem 0 0' }}>
            Depois desta: {others.map(titleOf).join(' · ')}. Quando dois grupos se juntam, outras comparações saem da lista.
          </p>
        )}
      </section>
    );
  };

  const clusterOptions = (
    <>
      <option value="">Grupo…</option>
      {clusters.map(({ groupIds, conceptIds, context }) => <option key={groupIds[0]} value={groupIds[0]}>{context?.name || groupTitle(project, conceptIds)}</option>)}
    </>
  );

  return (
    <div className="card">
      <h3 style={cardTitle}>Passo 2: comparar os grupos que se tocam</h3>
      <p style={cardIntro}>
        Dois grupos se tocam quando têm uma linha no modelo ou uma regra em comum. Responda às quatro pistas: três ou quatro iguais
        juntam os grupos, três ou quatro que mudam os separam. Com duas para cada lado, a equipe decide e escreve o motivo.
      </p>
      {current ? (
        renderCard(current)
      ) : (
        <p style={{ fontSize: '0.9rem', margin: 0 }}>
          {decided.length > 0 ? 'Todas as comparações foram feitas.' : 'Nenhum grupo se toca: falta linha entre as classes do modelo conceitual ou regra ligada aos requisitos.'}
        </p>
      )}

      {decided.length > 0 && (
        <>
          <h4 style={{ fontSize: '0.95rem', margin: '1.25rem 0 0.5rem' }}>Comparações feitas</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {decided.map(comparison => {
              const facts = factsOfPair(project, comparison.groupIds);
              const { same, different, decision } = verdictOf(comparison);
              return (
                <div key={comparison.groupIds.join('|')} style={{ ...cardItem, padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <button
                    onClick={() => setOpenIds(comparison.groupIds)}
                    style={{ flex: 1, display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'var(--text-primary)', fontSize: '0.875rem' }}
                  >
                    <strong>{titleOf(facts)}</strong>
                    <span className={`badge ${decision === 'juntar' ? 'badge-success' : 'badge-primary'}`}>{DECISIONS[decision!]}</span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {plural(same, 'igual', 'iguais')}, {plural(different, 'muda', 'mudam')}{comparison.reason ? `. ${comparison.reason}` : ''}
                    </span>
                  </button>
                  <button className="btn btn-danger btn-sm" style={{ padding: '0.25rem' }} title={`Desfazer a comparação ${titleOf(facts)}`} onClick={() => {
                      if (confirm(`Desfazer a comparação ${titleOf(facts)}? As quatro respostas e o motivo se perdem.`)) changeProject(project => removeComparison(project, comparison.groupIds));
                    }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <h4 style={{ fontSize: '0.95rem', margin: '1.25rem 0 0.5rem' }}>Como os grupos estão</h4>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {clusters.map(({ groupIds, conceptIds, context }) => (
          <span key={groupIds[0]} style={{ ...cardItem, padding: '0.4rem 0.7rem', fontSize: '0.85rem', borderLeft: `6px solid ${context?.color || 'var(--border-color)'}` }}>
            {(project.domainConcepts || []).filter(({ id }) => conceptIds.includes(id)).map(({ name }) => name).join(', ')}
          </span>
        ))}
      </div>
      {clusters.length > 1 && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.85rem', fontSize: '0.85rem' }}>
          <span>Comparar outros dois:</span>
          <select className="form-select" aria-label="Primeiro grupo" value={manual[0]} onChange={e => setManual([e.target.value, manual[1]])} style={{ width: '210px' }}>{clusterOptions}</select>
          <span aria-hidden="true">×</span>
          <select className="form-select" aria-label="Segundo grupo" value={manual[1]} onChange={e => setManual([manual[0], e.target.value])} style={{ width: '210px' }}>{clusterOptions}</select>
          <button
            className="btn btn-outline btn-sm"
            disabled={!manual[0] || !manual[1] || manual[0] === manual[1]}
            onClick={() => {
              answer(manual, {});
              setManual(['', '']);
            }}
          >
            Comparar
          </button>
        </div>
      )}
      <IssueList issues={comparisonIssues(project)} />
    </div>
  );
};
