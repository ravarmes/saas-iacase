import React, { useState } from 'react';

interface NameInputProps {
  value: string;
  label: string;
  /** Receives the new name, trimmed and never empty. When it is refused, the field goes back to the stored one. */
  onCommit: (name: string) => void;
  style?: React.CSSProperties;
}

/**
 * A name others point to, saved when the person leaves the field: saved in the middle of the typing, it would rename
 * the item everywhere. A name cannot be empty, so clearing the field brings the stored one back.
 */
export const NameInput: React.FC<NameInputProps> = ({ value, label, onCommit, style }) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      className="form-input"
      aria-label={label}
      value={draft ?? value}
      onChange={e => setDraft(e.target.value)}
      onBlur={() => {
        const name = draft?.trim();
        if (name && name !== value) onCommit(name);
        setDraft(null);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(null);
      }}
      style={style}
    />
  );
};
