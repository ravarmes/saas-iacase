import React, { useState } from 'react';
import type { BusinessRule, Project, RequirementsDocument } from '../../types/project';
import {
  addBusinessRule,
  changeBusinessRule,
  findRuleIssues,
  linkedRequirementIds,
  nextRuleId,
  removeBusinessRule,
  ruleUsage,
  type LinkChange
} from '../../utils/businessRules';
import { forbiddenWordHints } from '../../utils/glossaryWords';
import { IssueList } from '../common/IssueList';
import { RequirementPicker } from '../common/RequirementPicker';
import { RuleFields } from '../common/RuleFields';
import { Edit2, Plus, Scale, Trash2 } from 'lucide-react';

interface BusinessRulesCardProps {
  project: Project;
  /** Receives a function, so that the change lands on the current version of the document. */
  onChange: (change: (doc: RequirementsDocument) => RequirementsDocument) => void;
}

const cell: React.CSSProperties = { padding: '0.6rem 0.75rem' };
const mono: React.CSSProperties = { fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' };

interface EditingRule {
  /** The rule as it was when the editor opened. Null for a new one. */
  opened: BusinessRule | null;
  rule: BusinessRule;
  /** Only what was marked or unmarked here: the other links may be changed by a colleague meanwhile. */
  links: LinkChange[];
}

export const BusinessRulesCard: React.FC<BusinessRulesCardProps> = ({ project, onChange }) => {
  const [editing, setEditing] = useState<EditingRule | null>(null);
  const { requirementsDoc: doc, useCases } = project;
  const rules = doc.businessRules || [];
  const usage = ruleUsage(doc, useCases);
  const issues = findRuleIssues(doc, useCases);

  const handleSave = () => {
    if (!editing) return;
    const { opened, links } = editing;
    const rule = { ...editing.rule, statement: editing.rule.statement.trim(), source: editing.rule.source?.trim() || undefined };
    if (!rule.statement) {
      alert('Escreva o enunciado da regra.');
      return;
    }
    if (opened && !rules.some(other => other.id === opened.id)) {
      alert(`Um colega excluiu a regra ${opened.id} enquanto você a editava. Se ela ainda vale, salve outra vez: ela entra como regra nova, com outro número.`);
      setEditing({ ...editing, opened: null, rule: { ...rule, id: nextRuleId(doc, project) } });
      return;
    }
    onChange(current => (opened ? changeBusinessRule(current, opened, rule, links) : addBusinessRule(current, project, rule, links)));
    setEditing(null);
  };

  const handleToggleRequirement = (id: string, isLinked: boolean) => {
    const requirement = doc.functionalCategories.flatMap(category => category.requirements).find(req => req.id === id);
    if (editing && requirement) setEditing({ ...editing, links: [...editing.links, { requirement, isLinked }] });
  };

  const handleDelete = (rule: BusinessRule) => {
    const criteria = usage.get(rule.id)?.criteria || [];
    const warning =
      criteria.length > 0
        ? `\n\nEla é citada em ${criteria.join(', ')}. Os critérios continuam citando o número: reveja cada um depois.`
        : '\n\nAs outras regras mantêm o número.';
    if (confirm(`Excluir a regra ${rule.id}?${warning}`)) onChange(current => removeBusinessRule(current, rule.id));
  };

  return (
    <div className="card" id="regras-de-negocio">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Scale size={18} />
          <span>4. Regras de Negócio</span>
        </h3>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => setEditing({ opened: null, rule: { id: nextRuleId(doc, project), statement: '' }, links: [] })}
        >
          <Plus size={14} />
          <span>Adicionar Regra</span>
        </button>
      </div>

      <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', margin: '0.5rem 0 1rem' }}>
        Teste do papel: se a regra continuaria valendo com fichas de papel, ela é do negócio e fica aqui. Se fala da
        qualidade do sistema, como tempo de resposta e segurança, é requisito não funcional e fica na seção 3. Escreva cada
        regra uma vez: os requisitos e os critérios de aceite apontam para ela pelo número.
      </p>

      {rules.length === 0 ? (
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Nenhuma regra de negócio cadastrada.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ ...cell, width: '90px' }}>ID</th>
              <th style={cell}>Regra</th>
              <th style={{ ...cell, width: '150px' }}>Tipo</th>
              <th style={{ ...cell, width: '260px' }}>Usada em</th>
              <th style={{ ...cell, width: '80px', textAlign: 'center' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {rules.map(rule => {
              const { requirements, criteria } = usage.get(rule.id) || { requirements: [], criteria: [] };
              return (
                <tr key={rule.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                  <td style={cell}>
                    <span className="badge badge-warning" style={mono}>{rule.id}</span>
                  </td>
                  <td style={{ ...cell, lineHeight: 1.45 }}>
                    {rule.statement}
                    {rule.source && <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>Origem: {rule.source}</div>}
                  </td>
                  <td style={cell}>
                    {rule.type ? <span className="badge badge-primary">{rule.type}</span> : <span style={{ color: 'var(--text-muted)' }}>-</span>}
                  </td>
                  <td style={cell}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {requirements.map(id => <span key={id} className="badge badge-purple" style={mono} title="Requisito funcional">{id}</span>)}
                      {criteria.map(label => <span key={label} className="badge badge-success" style={mono} title="Critério de aceite">{label}</span>)}
                      {requirements.length + criteria.length === 0 && <span style={{ color: 'var(--text-muted)' }}>-</span>}
                    </div>
                  </td>
                  <td style={{ ...cell, textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'center' }}>
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ padding: '0.25rem' }}
                        onClick={() => setEditing({ opened: rule, rule, links: [] })}
                        title={`Editar a regra ${rule.id}`}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button className="btn btn-danger btn-sm" style={{ padding: '0.25rem' }} onClick={() => handleDelete(rule)} title={`Excluir a regra ${rule.id}`}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {issues.length > 0 && (
        <div style={{ marginTop: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--accent-warning)' }}>Falta:</strong>
          <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.25rem' }}>
            {issues.map(issue => (
              <li key={issue} style={{ marginBottom: '0.2rem' }}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      <IssueList label="Confira:" note="se a palavra tem outro sentido na regra, deixe-a." issues={forbiddenWordHints(project)} />

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span className="badge badge-warning" style={mono}>{editing.rule.id}</span>
                <span>Regra de Negócio</span>
              </h3>
              <button className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>✕</button>
            </div>

            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <RuleFields value={editing.rule} onChange={changes => setEditing({ ...editing, rule: { ...editing.rule, ...changes } })} />
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Vale para os requisitos</label>
                <RequirementPicker
                  requirementsDoc={doc}
                  value={linkedRequirementIds(doc, editing.rule.id, editing.links)}
                  onToggle={handleToggleRequirement}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="rule-source">Origem (opcional)</label>
                <input
                  id="rule-source"
                  type="text"
                  className="form-input"
                  placeholder="Quem disse ou onde está escrito. Ex: regulamento da biblioteca, art. 5º"
                  value={editing.rule.source || ''}
                  onChange={e => setEditing({ ...editing, rule: { ...editing.rule, source: e.target.value } })}
                />
              </div>
            </div>

            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
              <button className="btn btn-outline" onClick={() => setEditing(null)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave}>Salvar Regra</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
