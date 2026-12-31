import React, { useEffect, useRef, useState } from 'react';

interface BufferedTextOptions {
  value: string;
  /** Called with the new text after the typing pause, and again on blur. When it answers `false`, the text was not accepted, and on blur the field shows the saved value again. */
  onCommit: (value: string) => void | boolean;
  commitDelayMs?: number;
}

type BufferedTextInputProps = BufferedTextOptions &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;

type BufferedTextAreaProps = BufferedTextOptions &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>;

/**
 * Keeps the characters being typed in local state and only
 * pushes them into the shared project after a short pause (or on blur).
 *
 * In a collaborative session the project state is replaced wholesale by remote
 * snapshots. A fully controlled input would be rewritten mid-word by any
 * snapshot that lands between two keystrokes — that is what erased characters
 * when students typed fast. While this field has focus the local draft wins, so
 * incoming snapshots can never rewrite what is under the caret.
 */
const useBufferedText = ({ value, onCommit, commitDelayMs = 400 }: BufferedTextOptions) => {
  const [draft, setDraft] = useState(value);
  const isFocusedRef = useRef(false);
  const hasTypedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  // Adopt external changes (another student's edit) only while not typing here.
  useEffect(() => {
    if (!isFocusedRef.current) setDraft(value);
  }, [value]);

  // Unmounting with a commit still pending saves the draft instead of dropping it.
  // A mousedown elsewhere can unmount the field (e.g. selecting another diagram
  // element swaps the properties panel) before the browser fires blur, and React
  // ignores a blur fired while the element is being removed.
  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
        commitRef.current(draftRef.current);
      }
    },
    []
  );

  const cancelPendingCommit = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const change = (next: string) => {
    setDraft(next);
    draftRef.current = next;
    hasTypedRef.current = true;
    cancelPendingCommit();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      commitRef.current(next);
    }, commitDelayMs);
  };

  const focus = () => {
    isFocusedRef.current = true;
    hasTypedRef.current = false;
  };

  // Only what was typed here is saved. When nothing was typed, the draft may be older than a colleague's
  // edit that arrived while the field had focus, and writing it back would erase that edit. When something
  // was typed, it is saved again even if already committed: a snapshot sent before it may have undone it.
  const blur = () => {
    isFocusedRef.current = false;
    cancelPendingCommit();
    if (!hasTypedRef.current) setDraft(value);
    else if (draft !== value && commitRef.current(draft) === false) setDraft(value);
  };

  return { draft, change, focus, blur };
};

export const BufferedTextInput: React.FC<BufferedTextInputProps> = ({
  value,
  onCommit,
  commitDelayMs,
  onFocus,
  onBlur,
  ...rest
}) => {
  const { draft, change, focus, blur } = useBufferedText({ value, onCommit, commitDelayMs });

  return (
    <input
      {...rest}
      value={draft}
      onChange={event => change(event.target.value)}
      onFocus={event => {
        focus();
        onFocus?.(event);
      }}
      onBlur={event => {
        blur();
        onBlur?.(event);
      }}
    />
  );
};

/**
 * The same, for a text that may wrap: the box grows with it where the browser supports that. There the
 * browser ignores `rows`, so the minimum height gives it back its meaning (lines, padding and border).
 */
export const BufferedTextArea: React.FC<BufferedTextAreaProps> = ({
  value,
  onCommit,
  commitDelayMs,
  onFocus,
  onBlur,
  style,
  rows = 1,
  ...rest
}) => {
  const { draft, change, focus, blur } = useBufferedText({ value, onCommit, commitDelayMs });

  return (
    <textarea
      {...rest}
      rows={rows}
      style={{ minHeight: `calc(${rows}lh + 1.2rem + 2px)`, ...style, fieldSizing: 'content' } as React.CSSProperties}
      value={draft}
      onChange={event => change(event.target.value)}
      onFocus={event => {
        focus();
        onFocus?.(event);
      }}
      onBlur={event => {
        blur();
        onBlur?.(event);
      }}
    />
  );
};
