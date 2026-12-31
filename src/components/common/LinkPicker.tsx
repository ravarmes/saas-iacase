import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';

export interface LinkOption {
  id: string;
  text: string;
}

interface LinkPickerProps {
  /** The options, under the title of their group. A group without a title shows only its options. */
  groups: { title?: string; options: LinkOption[] }[];
  /** Ids of the options that are linked. */
  value: string[];
  onToggle: (id: string, isLinked: boolean) => void;
  /** Shown when there is nothing to choose. */
  emptyText: string;
  /** Long texts take one line each; short ones sit side by side. */
  hasLongTexts?: boolean;
  /** Title of the group with the linked ids that are not among the options. Without it, they are not shown. */
  unknownTitle?: string;
  badgeClass?: string;
}

const idStyle: React.CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: '0.75rem', whiteSpace: 'nowrap' };

/** A list of checkboxes that opens on demand and, closed, shows what is linked. */
export const LinkPicker: React.FC<LinkPickerProps> = ({
  groups,
  value,
  onToggle,
  emptyText,
  hasLongTexts = false,
  unknownTitle,
  badgeClass = 'badge-primary'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const options = groups.flatMap(group => group.options);
  const linked = options.filter(option => value.includes(option.id));
  const unknown = unknownTitle ? value.filter(id => !options.some(option => option.id === id)) : [];

  if (options.length === 0 && unknown.length === 0) {
    return <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{emptyText}</p>;
  }

  const renderOption = (option: LinkOption) => (
    <label
      key={option.id}
      style={{ display: 'flex', alignItems: hasLongTexts ? 'baseline' : 'center', gap: '0.5rem', padding: '0.15rem 0', cursor: 'pointer', fontSize: '0.85rem' }}
    >
      <input type="checkbox" checked={value.includes(option.id)} onChange={e => onToggle(option.id, e.target.checked)} />
      <span style={idStyle}>{option.id}</span>
      <span>{option.text}</span>
    </label>
  );
  const groupTitleStyle: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem' };

  const count = linked.length + unknown.length;
  // Open, the list below already shows the long texts, so the summary only counts them.
  const summaryText =
    count === 0 ? 'Clique para escolher.' : isOpen && hasLongTexts ? `Marque na lista: ${count} de ${options.length + unknown.length}` : null;

  return (
    <details
      style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)' }}
      onToggle={e => setIsOpen(e.currentTarget.open)}
    >
      <summary style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', listStyle: 'none', padding: '0.55rem 0.75rem', cursor: 'pointer', fontSize: '0.85rem' }}>
        <ChevronRight size={15} style={{ flexShrink: 0, marginTop: '0.2rem', transform: isOpen ? 'rotate(90deg)' : undefined }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {summaryText && <span style={{ color: 'var(--text-muted)' }}>{summaryText}</span>}
          {!summaryText &&
            linked.map(option =>
              hasLongTexts ? (
                <div key={option.id} style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', padding: '0.1rem 0', lineHeight: 1.45 }}>
                  <span className={`badge ${badgeClass}`} style={{ ...idStyle, flexShrink: 0 }}>{option.id}</span>
                  <span>{option.text}</span>
                </div>
              ) : (
                <span key={option.id} className={`badge ${badgeClass}`} style={{ marginRight: '0.35rem' }} title={option.text}>
                  {option.id} - {option.text}
                </span>
              )
            )}
          {!summaryText &&
            unknown.map(id => (
              <span key={id} className="badge badge-danger" style={{ ...idStyle, marginRight: '0.35rem' }} title={unknownTitle}>{id}</span>
            ))}
        </div>
      </summary>
      <div style={{ maxHeight: '260px', overflowY: 'auto', padding: '0.5rem 0.75rem', borderTop: '1px solid var(--border-color)' }}>
        {groups.filter(group => group.options.length > 0).map((group, index) => (
          <div key={group.title || index} style={{ marginBottom: '0.6rem' }}>
            {group.title && <div style={groupTitleStyle}>{group.title}</div>}
            {group.options.map(renderOption)}
          </div>
        ))}
        {unknown.length > 0 && (
          <div>
            <div style={groupTitleStyle}>{unknownTitle}</div>
            {unknown.map(id => renderOption({ id, text: 'desmarque para retirar' }))}
          </div>
        )}
      </div>
    </details>
  );
};
