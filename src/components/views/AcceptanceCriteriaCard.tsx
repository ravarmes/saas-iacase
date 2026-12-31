import React from 'react';
import type { AcceptanceCriterion, RequirementsDocument, UseCase } from '../../types/project';
import {
  countLegacyCriteria,
  criterionLabel,
  describeOrigin,
  findCriteriaIssues,
  newCriterion,
  originOptions,
  suggestCriteria,
  withCriteria
} from '../../utils/acceptanceCriteria';
import { citationsOf, missingRuleIssues, toggleRule } from '../../utils/businessRules';
import { BufferedTextArea } from '../common/BufferedTextInput';
import { RulePicker } from '../common/RulePicker';
import { CheckCircle2, ClipboardCheck, Plus, Sparkles, Trash2 } from 'lucide-react';

interface AcceptanceCriteriaCardProps {
  useCase: UseCase;
  useCases: UseCase[];
  requirementsDoc: RequirementsDocument | undefined;
  /** Receives a function, so that the change lands on the current version of the use case. */
  onChange: (change: (useCase: UseCase) => UseCase) => void;
  /** Moves the criteria of the whole project that are still typed in the postconditions. */
  onMoveLegacy: () => void;
}

const SENTENCE_FIELDS = [
  { key: 'given', label: 'Dado', placeholder: 'a situação antes: um aluno com multa pendente' },
  { key: 'when', label: 'quando', placeholder: 'a ação: a bibliotecária tenta emprestar um exemplar a ele' },
  { key: 'then', label: 'então', placeholder: 'o que se confere: o empréstimo é recusado e o valor devido aparece' }
] as const;

export const AcceptanceCriteriaCard: React.FC<AcceptanceCriteriaCardProps> = ({ useCase, useCases, requirementsDoc, onChange, onMoveLegacy }) => {
  const criteria = useCase.acceptanceCriteria || [];
  const criteriaIssues = findCriteriaIssues(useCase);
  const issues = [...criteriaIssues, ...missingRuleIssues(useCase, requirementsDoc)];
  const ruleIdsOfUseCase = (requirementsDoc?.functionalCategories || [])
    .flatMap(category => category.requirements)
    .filter(requirement => useCase.linkedRequirementIds?.includes(requirement.id))
    .flatMap(requirement => requirement.businessRuleIds || []);
  const legacyCount = countLegacyCriteria(useCases);
  const suggestions = suggestCriteria(useCase);
  const origins = originOptions(useCase);

  const changeCriteria = (change: (criteria: AcceptanceCriterion[], useCase: UseCase) => AcceptanceCriterion[]) =>
    onChange(current => {
      const before = current.acceptanceCriteria || [];
      const after = change(before, current);
      return after === before ? current : withCriteria(current, after);
    });
  const updateCriterion = (number: number, changes: Partial<AcceptanceCriterion>) =>
    changeCriteria(current =>
      current.some(c => c.number === number) ? current.map(c => (c.number === number ? { ...c, ...changes } : c)) : current
    );

  const handleDelete = (criterion: AcceptanceCriterion) => {
    if (confirm(`Excluir o critério ${criterionLabel(useCase, criterion)}? Os outros mantêm o número, e o dele não volta a ser usado.`)) {
      changeCriteria(current => current.filter(c => c.number !== criterion.number));
    }
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-success)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <ClipboardCheck size={18} />
          <span>Critérios de Aceite</span>
        </h3>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {suggestions.length > 0 && (
            <button
              className="btn btn-generator btn-sm"
              onClick={() => changeCriteria((current, uc) => [...current, ...suggestCriteria(uc)])}
              title="Criar um critério para cada fluxo que ainda não tem, com o que o fluxo já diz"
            >
              <Sparkles size={14} />
              <span>Criar a partir dos Fluxos</span>
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => changeCriteria((current, uc) => [...current, newCriterion(uc)])}>
            <Plus size={14} />
            <span>Novo Critério</span>
          </button>
        </div>
      </div>

      <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', margin: '0.5rem 0 1rem' }}>
        Dizem quando o caso de uso está pronto. Cada fluxo rende ao menos um critério, e cada critério vira um teste automatizado.
      </p>

      {legacyCount > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            border: '1px solid var(--accent-warning)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.85rem'
          }}
        >
          <span>
            {legacyCount === 1
              ? 'Há 1 critério escrito nas Pós-Condições deste projeto.'
              : `Há ${legacyCount} critérios escritos nas Pós-Condições deste projeto.`}
          </span>
          <button className="btn btn-outline btn-sm" onClick={onMoveLegacy}>
            Trazer para os Critérios de Aceite
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {criteria.map(criterion => (
          <div
            key={`${useCase.id}-${criterion.number}`}
            style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '1rem', background: 'var(--bg-primary)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              <span className="badge badge-success" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', fontWeight: 700 }}>
                {criterionLabel(useCase, criterion)}
              </span>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1, minWidth: '240px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Verifica:</span>
                <select
                  className="form-select"
                  style={{ flex: 1, padding: '0.2rem 0.4rem', fontSize: '0.825rem' }}
                  value={describeOrigin(useCase, criterion.origin) ? criterion.origin : ''}
                  onChange={e => updateCriterion(criterion.number, { origin: e.target.value })}
                >
                  <option value="" disabled>Escolha o fluxo...</option>
                  {origins.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => handleDelete(criterion)}
                title={`Excluir o critério ${criterionLabel(useCase, criterion)}`}
              >
                <Trash2 size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {SENTENCE_FIELDS.map(field => (
                <label key={field.key} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <span style={{ width: '58px', paddingTop: '0.5rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-success)', textAlign: 'right', flexShrink: 0 }}>
                    {field.label}
                  </span>
                  <BufferedTextArea
                    className="form-textarea"
                    style={{ flex: 1, minHeight: 0, resize: 'vertical' }}
                    rows={1}
                    value={criterion[field.key]}
                    onCommit={text => updateCriterion(criterion.number, { [field.key]: text })}
                    placeholder={field.placeholder}
                  />
                </label>
              ))}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <span style={{ width: '58px', paddingTop: '0.6rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'right', flexShrink: 0 }}>
                  Regra
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <RulePicker
                    rules={requirementsDoc?.businessRules}
                    value={citationsOf(criterion.rules)}
                    onToggle={citation =>
                      changeCriteria(current =>
                        current.map(c => (c.number === criterion.number ? { ...c, rules: toggleRule(c.rules, citation) } : c))
                      )
                    }
                    suggested={{ title: 'Regras dos requisitos deste caso de uso', ids: ruleIdsOfUseCase }}
                    emptyText="O Documento de Requisitos ainda não tem regras de negócio."
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {issues.length > 0 ? (
        <div style={{ marginTop: criteria.length > 0 ? '1rem' : 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--accent-warning)' }}>Falta:</strong>
          <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.25rem' }}>
            {issues.map(issue => (
              <li key={issue} style={{ marginBottom: '0.2rem' }}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--accent-success)' }}>
          <CheckCircle2 size={16} />
          <span>Todo fluxo tem critério.</span>
        </div>
      )}
    </div>
  );
};
