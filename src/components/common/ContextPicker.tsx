import React, { useEffect, useRef, useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import { addContext, colorOfContext, contextOptions } from '../../utils/domainModel';

interface ContextPickerProps {
  value: string | undefined;
  /** Receives the name as registered, or undefined when none is chosen. */
  onChange: (context: string | undefined) => void;
  label: string;
  title?: string;
  /** Text of the empty choice. */
  emptyText?: string;
  /** Inside an editor with Cancelar: a new name only joins the list of the Domain Model when the editor is saved, by whoever saves it. */
  isDraft?: boolean;
  style?: React.CSSProperties;
}

const NEW_CONTEXT = '__new__';

interface NewContextInputProps {
  label: string;
  /** Called once, with an empty name when the person gave up. */
  onFinish: (name: string) => void;
  style?: React.CSSProperties;
}

/**
 * The name is confirmed on leaving the field, and also when the field is taken off the screen before the blur: clicking
 * another class of the diagram swaps the whole panel.
 */
const NewContextInput: React.FC<NewContextInputProps> = ({ label, onFinish, style }) => {
  const [name, setName] = useState('');
  const latest = useRef({ name, onFinish });
  latest.current = { name, onFinish };
  const isFinished = useRef(false);

  const finish = (typed: string) => {
    if (isFinished.current) return;
    isFinished.current = true;
    latest.current.onFinish(typed.trim());
  };
  useEffect(
    () => () => {
      if (!isFinished.current && latest.current.name.trim()) latest.current.onFinish(latest.current.name.trim());
    },
    []
  );

  return (
    <input
      type="text"
      className="form-input"
      aria-label={label}
      placeholder="Nome do contexto"
      value={name}
      autoFocus
      onChange={e => setName(e.target.value)}
      onBlur={() => finish(name)}
      onKeyDown={e => {
        if (e.key === 'Enter') finish(name);
        if (e.key === 'Escape') finish('');
      }}
      style={style}
    />
  );
};

/**
 * Chooses a bounded context of the project. Choosing instead of typing keeps one spelling for each context, and a new
 * one typed here goes to the list of the Domain Model.
 */
export const ContextPicker: React.FC<ContextPickerProps> = ({ value, onChange, label, title, emptyText = 'Contexto…', isDraft = false, style }) => {
  const { activeProject, updateDomainModel } = useProject();
  const [isTyping, setIsTyping] = useState(false);
  if (!activeProject) return null;

  const options = contextOptions(activeProject);
  const isSame = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const current = value?.trim() ? options.find(name => isSame(name, value)) ?? value.trim() : '';
  const color = colorOfContext(activeProject.domainModel, current);

  const handleNew = (name: string) => {
    setIsTyping(false);
    if (!name) return;
    if (!isDraft) updateDomainModel(model => addContext(model, name, activeProject));
    onChange(options.find(option => isSame(option, name)) ?? name);
  };

  if (isTyping) {
    return (
      <NewContextInput
        label={`Nome do novo contexto, para ${label}`}
        onFinish={handleNew}
        style={{ width: '150px', fontSize: '0.8rem', padding: '0.3rem 0.5rem', ...style }}
      />
    );
  }

  return (
    <select
      className="form-select"
      aria-label={label}
      title={title}
      value={current}
      onChange={e => (e.target.value === NEW_CONTEXT ? setIsTyping(true) : onChange(e.target.value || undefined))}
      style={{
        width: '150px',
        fontSize: '0.8rem',
        padding: '0.3rem 0.5rem',
        borderLeft: color ? `6px solid ${color}` : undefined,
        color: current ? undefined : 'var(--text-muted)',
        ...style
      }}
    >
      <option value="">{emptyText}</option>
      {(current && !options.includes(current) ? [...options, current] : options).map(name => (
        <option key={name} value={name}>{name}</option>
      ))}
      <option value={NEW_CONTEXT}>+ Novo contexto…</option>
    </select>
  );
};
