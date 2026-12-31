import React from 'react';

type GrowingInputProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
};

/** A field of one paragraph that shows all of it: the box grows with the text, and Enter does not break the line. */
export const GrowingInput: React.FC<GrowingInputProps> = ({ value, onChange, style, ...rest }) => (
  <textarea
    {...rest}
    rows={1}
    className="form-textarea"
    style={{ minHeight: 0, resize: 'none', lineHeight: 1.45, ...style, fieldSizing: 'content' } as React.CSSProperties}
    value={value}
    onChange={event => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
    onKeyDown={event => {
      if (event.key === 'Enter') event.preventDefault();
    }}
  />
);
