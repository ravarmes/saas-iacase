import React from 'react';

interface ContextFilterProps {
  contexts: string[];
  /** Empty when the whole drawing is shown. */
  value: string;
  onChange: (context: string) => void;
}

/** With one context at a time the drawing is large enough to be read. Only what is shown changes, never the project. */
export const ContextFilter: React.FC<ContextFilterProps> = ({ contexts, value, onChange }) =>
  contexts.length < 2 ? null : (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
      Mostrar
      <select className="form-select" style={{ width: 'auto', padding: '0.25rem 0.5rem', fontSize: '0.8rem' }} value={value} onChange={event => onChange(event.target.value)}>
        <option value="">todos os contextos</option>
        {contexts.map(context => (
          <option key={context} value={context}>{context}</option>
        ))}
      </select>
    </label>
  );
