import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Plus, Replace, X } from 'lucide-react';
import { listOf } from '../../utils/businessRules';
import type { ApplyMode, TextChanges, TextReading } from '../../utils/mermaid/mermaidText';

/** What the dialog needs to know about each kind of diagram. */
export interface TextBridge<T> {
  title: string;
  read: (text: string) => TextReading<T>;
  preview: (parsed: T, mode: ApplyMode) => TextChanges;
  onApply: (parsed: T, mode: ApplyMode) => void;
}

interface MermaidTextDialogProps<T> {
  text: string;
  bridge: TextBridge<T>;
  onClose: () => void;
}

const count = (total: number, one: string, many: string): string => `${total} ${total === 1 ? one : many}`;

/** The diagram as text: to copy to the repository or to a chat, and to paste what came from there. Nothing changes before a button is pressed. */
export const MermaidTextDialog = <T,>({ text, bridge, onClose }: MermaidTextDialogProps<T>) => {
  const [typed, setTyped] = useState(text);
  const [opened, setOpened] = useState(text);
  const field = useRef<HTMLTextAreaElement>(null);
  // A colleague changed the diagram, and here there is nothing to lose yet
  if (text !== opened && typed === opened) {
    setOpened(text);
    setTyped(text);
  }
  const isOutdated = text !== opened;
  const [isCopied, setIsCopied] = useState(false);
  const { title, read, preview, onApply } = bridge;
  const isChanged = typed.trim() !== text.trim();

  const { reading, changes } = useMemo(() => {
    const result = read(typed);
    return { reading: result, changes: result.problem ? null : preview(result.parsed, 'replace') };
    // The bridge is made at each drawing of the screen, and only the two texts matter here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, text]);

  useEffect(() => {
    const before = document.activeElement;
    field.current?.focus();
    return () => {
      if (before instanceof HTMLElement || before instanceof SVGElement) before.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The editor behind deletes the selected element with Del
      if (['Escape', 'Delete', 'Backspace'].includes(e.key)) e.stopImmediatePropagation();
      if (e.key === 'Escape') onClose();
    };
    // Before the listener of the expanded editor, that Esc also closes
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const apply = (mode: ApplyMode) => {
    if (reading.problem) return;
    const leaving = changes?.removed ?? [];
    const warnings = [
      isOutdated && 'O diagrama mudou depois que você abriu esta janela. O que mudou nele e não está no seu texto se perde.',
      leaving.length > 0 && `Sai do diagrama: ${listOf(leaving)}.`
    ].filter(Boolean);
    if (mode === 'replace' && warnings.length > 0 && !confirm([...warnings, 'Trocar o diagrama pelo texto?'].join('\n\n'))) return;
    onApply(reading.parsed, mode);
    onClose();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(typed);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 1500);
  };

  const summary = changes && [
    changes.added.length > 0 && `Entra: ${listOf(changes.added)}.`,
    changes.removed.length > 0 && `Não está no texto: ${listOf(changes.removed)}.`,
    changes.addedLines > 0 && `${count(changes.addedLines, 'ligação nova', 'ligações novas')}.`,
    changes.removedLines > 0 && `${count(changes.removedLines, 'ligação do diagrama não está', 'ligações do diagrama não estão')} no texto.`,
    changes.changedLines > 0 && `${count(changes.changedLines, 'ligação muda', 'ligações mudam')}.`,
    changes.note
  ].filter(Boolean);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} style={{ maxWidth: '860px', width: '94vw', padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{title}</h3>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">
            <X size={14} />
          </button>
        </div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Este é o diagrama em texto. Copie para levar ao repositório ou a um chat, ou cole aqui um texto Mermaid pronto. Nada muda no diagrama antes de você apertar um dos botões.
        </p>
        <textarea
          ref={field}
          className="form-textarea"
          aria-label="Texto Mermaid do diagrama"
          spellCheck={false}
          value={typed}
          onChange={e => setTyped(e.target.value)}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', lineHeight: 1.5, minHeight: '42vh', whiteSpace: 'pre', overflow: 'auto' }}
        />
        <div aria-live="polite" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.25rem', maxHeight: '18vh', overflowY: 'auto' }}>
          {isOutdated && <span style={{ color: 'var(--accent-warning)' }}>O diagrama mudou depois que você abriu esta janela. Confira o que sai antes de trocar.</span>}
          {isChanged && reading.problem && <span style={{ color: 'var(--accent-danger)' }}>{reading.problem}</span>}
          {isChanged && summary && summary.length === 0 && <span>Os elementos e as ligações são os mesmos. Muda só o que está dentro deles.</span>}
          {isChanged && summary?.map(line => <span key={String(line)}>{line}</span>)}
          {reading.ignored.length > 0 && (
            <span style={{ color: 'var(--accent-warning)' }}>
              {count(reading.ignored.length, 'linha não foi entendida e fica de fora', 'linhas não foram entendidas e ficam de fora')}: {reading.ignored.slice(0, 5).map(line => `“${line}”`).join('  ')}
              {reading.ignored.length > 5 && ' …'}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button className="btn btn-outline btn-sm" onClick={copy} style={{ marginRight: 'auto' }}>
            {isCopied ? <Check size={14} /> : <Copy size={14} />}
            <span>{isCopied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button className="btn btn-outline btn-sm" disabled={!isChanged || !!reading.problem} onClick={() => apply('add')} title="Põe no diagrama o que o texto tem, e nada sai">
            <Plus size={14} />
            <span>Só acrescentar</span>
          </button>
          <button className="btn btn-primary btn-sm" disabled={!isChanged || !!reading.problem} onClick={() => apply('replace')} title="O diagrama fica igual ao texto">
            <Replace size={14} />
            <span>Trocar pelo texto</span>
          </button>
        </div>
      </div>
    </div>
  );
};
