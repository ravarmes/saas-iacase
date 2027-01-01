import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { SliceKind, SlicePlan } from '../../utils/requirementPlan';

const KIND_TITLES: { kind: SliceKind; title: string; rule: string }[] = [
  { kind: 'process', title: 'Processos de negócio', rule: 'um caso de uso por ação do negócio' },
  { kind: 'registration', title: 'Cadastros', rule: 'um caso de uso por operação: incluir, alterar, excluir, visualizar' },
  { kind: 'report', title: 'Relatórios', rule: 'um caso de uso por relatório' }
];

interface SliceRow {
  key: string;
  name: string;
  context?: string;
  requirementIds: string[];
}

interface SlicePlanDialogProps {
  title: string;
  /** What each checked row becomes, e.g. "tarefas". */
  itemsLabel: string;
  plan: SlicePlan;
  /** Shown under the list, e.g. what stays out. */
  notes?: string[];
  onConfirm: (chosenKeys: string[]) => void;
  onClose: () => void;
}

/**
 * Shows how the requirements were divided into use cases, before anything is created. The plan is the one of the
 * project as it is now: if a colleague changes the document while the dialog is open, the list changes with it.
 */
export const SlicePlanDialog: React.FC<SlicePlanDialogProps> = ({ title, itemsLabel, plan, notes = [], onConfirm, onClose }) => {
  const { create, extend } = plan;
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const isChosen = ({ key }: { key: string }): boolean => !unchecked.includes(key);
  const chosen = [...create, ...extend].filter(isChosen);
  const created = create.filter(isChosen).length;

  const toggle = (key: string) =>
    setUnchecked(current => (current.includes(key) ? current.filter(k => k !== key) : [...current, key]));

  const renderGroup = (groupTitle: string, rule: string, rows: SliceRow[]) => (
    <div key={groupTitle}>
      <div style={{ fontSize: '0.8rem', marginBottom: '0.4rem' }}>
        <strong style={{ color: 'var(--accent-primary)' }}>{groupTitle}</strong>
        <span style={{ color: 'var(--text-muted)' }}> · {rule}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
        {rows.map(row => (
          <label
            key={row.key}
            style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.45rem 0.7rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', cursor: 'pointer', fontSize: '0.875rem' }}
          >
            <input type="checkbox" checked={isChosen(row)} onChange={() => toggle(row.key)} />
            <span style={{ flex: 1 }}>
              {row.context && <span style={{ color: 'var(--text-muted)' }}>{row.context} · </span>}
              <strong>{row.name}</strong>
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'right' }}>
              {row.requirementIds.join(', ')}
            </span>
          </label>
        ))}
      </div>
    </div>
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-label={title}
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles color="var(--accent-primary)" size={20} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>{title}</h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            Cada linha é um caso de uso: uma fatia do sistema, feita do banco à tela. Desmarque o que não vai ser construído.
          </p>

          {KIND_TITLES.map(({ kind, title: kindTitle, rule }) => {
            const ofKind = create.filter(slice => slice.kind === kind);
            if (ofKind.length === 0) return null;
            return renderGroup(kindTitle, rule, ofKind);
          })}
          {extend.length > 0 && renderGroup('O que já existe', 'passa a atender também estes requisitos', extend)}
          {create.length + extend.length === 0 && (
            <p style={{ fontSize: '0.875rem' }}>Não falta mais nada: alguém da equipe acabou de criar o que estava nesta lista.</p>
          )}

          {notes.map(note => (
            <p key={note} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{note}</p>
          ))}
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
          <button className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={chosen.length === 0} onClick={() => onConfirm(chosen.map(slice => slice.key))}>
            <Sparkles size={16} />
            <span>{created > 0 || chosen.length === 0 ? `Criar ${created} ${itemsLabel}` : 'Ligar os requisitos'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
