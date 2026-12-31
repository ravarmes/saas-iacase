import React from 'react';
import type { BusinessRule, BusinessRuleType } from '../../types/project';
import { RULE_TYPES } from '../../utils/businessRules';
import { Plus } from 'lucide-react';

export type RuleText = Pick<BusinessRule, 'statement' | 'type'>;

interface RuleFieldsProps {
  value: RuleText;
  onChange: (value: RuleText) => void;
}

/** The statement and the type of a business rule, with what each type means. */
export const RuleFields: React.FC<RuleFieldsProps> = ({ value, onChange }) => (
  <>
    <div className="form-group" style={{ marginBottom: 0 }}>
      <label className="form-label" htmlFor="rule-statement">Enunciado *</label>
      <textarea
        id="rule-statement"
        className="form-textarea"
        rows={2}
        placeholder="Ex: Cada aluno mantém no máximo 3 empréstimos ativos ao mesmo tempo."
        value={value.statement}
        onChange={e => onChange({ ...value, statement: e.target.value })}
      />
    </div>
    <div className="form-group" style={{ marginBottom: 0 }}>
      <label className="form-label" htmlFor="rule-type">Tipo</label>
      <select
        id="rule-type"
        className="form-select"
        value={value.type || ''}
        onChange={e => onChange({ ...value, type: (e.target.value || undefined) as BusinessRuleType | undefined })}
      >
        <option value="">Escolha o tipo...</option>
        {RULE_TYPES.map(({ value: type }) => (
          <option key={type} value={type}>{type}</option>
        ))}
      </select>
      <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)', minHeight: '1.2em' }}>
        {RULE_TYPES.find(({ value: type }) => type === value.type)?.hint || 'Pergunte-se: ela diz o que é verdade, limita, manda fazer, conclui ou calcula?'}
      </span>
    </div>
  </>
);

interface QuickRuleProps {
  /** Null while no rule is being written. It lives in the editor of the requirement, which also saves it. */
  draft: RuleText | null;
  onChange: (draft: RuleText | null) => void;
  onAdd: () => void;
}

/** Writes a rule without leaving the requirement that is being edited. */
export const QuickRule: React.FC<QuickRuleProps> = ({ draft, onChange, onAdd }) => {
  if (!draft) {
    return (
      <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ statement: '' })}>
        <Plus size={14} />
        <span>Escrever uma regra nova</span>
      </button>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.85rem', border: '1px dashed var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
      <RuleFields value={draft} onChange={onChange} />
      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange(null)}>Desistir</button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!draft.statement.trim()}
          onClick={onAdd}
        >
          Adicionar regra
        </button>
      </div>
    </div>
  );
};
