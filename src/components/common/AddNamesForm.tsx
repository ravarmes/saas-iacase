import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { newNames } from '../../utils/nameList';

interface AddNamesFormProps {
  button: string;
  placeholder: string;
  label: string;
  /** Receives one name for each item to create, and never an empty list. */
  onAdd: (names: string[]) => void;
  /** Names the list already has: they are not created again, and the form says so. Omit it where a name may repeat. */
  existing?: string[];
  /** When given, the button also works with the field empty, and creates an item to be named in its own line. */
  onAddBlank?: () => void;
  /** In the place of the plus sign, where two of these forms are side by side. */
  icon?: React.ReactNode;
  /** Id of a datalist with suggestions. */
  list?: string;
  style?: React.CSSProperties;
  inputStyle?: React.CSSProperties;
  buttonStyle?: React.CSSProperties;
}

/** Adds items by name, one or several separated by commas. The button says how many before they are created. */
export const AddNamesForm: React.FC<AddNamesFormProps> = ({ button, placeholder, label, onAdd, existing, onAddBlank, icon = <Plus size={14} />, list, style, inputStyle, buttonStyle }) => {
  const [text, setText] = useState('');
  const [alreadyThere, setAlreadyThere] = useState<string[]>([]);
  const { added, repeated } = newNames(text, existing);
  const isBlank = added.length + repeated.length === 0;

  return (
    <div style={style}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (isBlank) onAddBlank?.();
          if (added.length > 0) onAdd(added);
          setText('');
          setAlreadyThere(repeated);
        }}
        style={{ display: 'flex', gap: '0.5rem' }}
      >
        <input
          type="text"
          className="form-input"
          placeholder={placeholder}
          aria-label={label}
          title="Para criar vários de uma vez, separe os nomes por vírgula"
          list={list}
          value={text}
          onChange={e => {
            setText(e.target.value);
            setAlreadyThere([]);
          }}
          style={{ minWidth: 0, ...inputStyle }}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={isBlank && !onAddBlank} style={{ whiteSpace: 'nowrap', ...buttonStyle }}>
          {icon}
          <span>{added.length > 1 ? `${button} (${added.length})` : button}</span>
        </button>
      </form>
      {alreadyThere.length > 0 && (
        <p role="status" style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
          Já {alreadyThere.length > 1 ? 'estavam' : 'estava'} na lista: {alreadyThere.join(', ')}.
        </p>
      )}
    </div>
  );
};
