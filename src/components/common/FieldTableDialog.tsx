import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Sparkles, Table, X } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { Project } from '../../types/project';
import { listOf } from '../../utils/businessRules';
import { applyFieldTable, FIELD_TYPES, markdownTable, missingFields, noteText, planFieldTable, readFieldTable, typeInfo, usageText, writeFieldTable, type FieldStatus } from '../../utils/fieldTable';
import { fieldTablePrompt } from '../../utils/fieldTablePrompt';
import { groupRequirementsByConcept, isReportCategory } from '../../utils/requirementsUtils';

interface FieldTableDialogProps {
  project: Project;
  categoryId: string;
  /** Key of the dictionary in `conceptFields`. */
  groupKey: string;
  onClose: () => void;
}

const STATUS: Record<FieldStatus, { text: string; badge: string }> = {
  new: { text: 'novo', badge: 'badge-success' },
  changed: { text: 'muda', badge: 'badge-warning' },
  same: { text: 'igual', badge: '' },
  kept: { text: 'fica', badge: '' },
  leaving: { text: 'sai', badge: 'badge-danger' }
};

const hintStyle: React.CSSProperties = { fontSize: '0.8rem', color: 'var(--text-muted)' };
const textStyle: React.CSSProperties = { fontSize: '0.85rem', color: 'var(--text-secondary)' };
const warningStyle: React.CSSProperties = { fontSize: '0.8rem', color: 'var(--accent-warning)' };
const monoStyle: React.CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: '0.78rem', lineHeight: 1.5 };
const cellStyle: React.CSSProperties = { padding: '0.35rem 0.5rem', verticalAlign: 'top', textAlign: 'left' };

const count = (total: number, one: string, many: string): string => `${total} ${total === 1 ? one : many}`;

/** The tables of a copied page, document or spreadsheet, as Markdown. The HTML is only read: nothing of it goes to the page. */
const tablesIn = (html: string): string => {
  if (!/<table/i.test(html)) return '';
  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('br').forEach(br => br.replaceWith(' '));
  page.querySelectorAll('p, li, div').forEach(block => block.append(' '));
  return [...page.querySelectorAll('table')].map(table => markdownTable([...table.rows].map(row => [...row.cells].map(cell => cell.textContent ?? '')))).join('\n\n');
};

const Step: React.FC<{ number: number; title: string; children: React.ReactNode; ref?: React.Ref<HTMLElement> }> = ({ number, title, children, ref }) => (
  <section ref={ref} style={{ display: 'flex', gap: '0.75rem' }}>
    <span
      aria-hidden="true"
      style={{ flex: 'none', width: '1.6rem', height: '1.6rem', borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--bg-active-pill)', color: 'var(--accent-primary)', fontWeight: 700, fontSize: '0.85rem' }}
    >
      {number}
    </span>
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <h4 style={{ fontSize: '0.95rem', fontWeight: 700, lineHeight: '1.6rem' }}>{title}</h4>
      {children}
    </div>
  </section>
);

const HeaderRow: React.FC<{ titles: string[] }> = ({ titles }) => (
  <thead>
    <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
      {titles.map(title => (
        <th key={title} style={cellStyle}>{title}</th>
      ))}
    </tr>
  </thead>
);

/**
 * The field dictionary from a pasted table. The student asks an AI with the request made here, or brings the table from a
 * spreadsheet, and sees what each line becomes. Nothing changes before the button is pressed.
 */
export const FieldTableDialog: React.FC<FieldTableDialogProps> = ({ project, categoryId, groupKey, onClose }) => {
  const { updateRequirementsDoc } = useProject();
  const [pasted, setPasted] = useState('');
  // Null while the person did not choose
  const [keepChoice, setKeepChoice] = useState<boolean | null>(null);
  const [copied, setCopied] = useState<'request' | 'table' | null>(null);
  // The text in sight: to read before sending, or to copy by hand when the browser refuses
  const [shown, setShown] = useState<'request' | 'table' | null>(null);
  const [isRefused, setIsRefused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLElement>(null);

  const doc = project.requirementsDoc;
  const category = doc.functionalCategories.find(({ id }) => id === categoryId);
  const categoryName = category?.name ?? '';
  const isReport = isReportCategory(categoryName);
  const fields = useMemo(() => category?.conceptFields?.[groupKey] ?? [], [category, groupKey]);
  const group = category && groupRequirementsByConcept(category).find(({ key }) => key === groupKey);
  const title = group?.title || groupKey;

  const reading = useMemo(() => readFieldTable(pasted, isReport), [pasted, isReport]);
  const { missing, worthKeeping } = useMemo(() => missingFields(fields, reading.fields, isReport), [fields, reading, isReport]);
  const keepsMissing = keepChoice ?? worthKeeping;
  const plan = useMemo(() => planFieldTable(fields, reading.fields, isReport, keepsMissing), [fields, reading, isReport, keepsMissing]);
  const isEmpty = !pasted.trim();
  const canApply = !isEmpty && !reading.problem && applyFieldTable(doc, categoryId, groupKey, reading.fields, keepsMissing) !== doc;

  const texts = {
    request: () => fieldTablePrompt(project, { title, categoryName, isReport, requirements: group?.requirements ?? [], fields }),
    table: () => writeFieldTable(fields, isReport)
  };

  useEffect(() => {
    const before = document.activeElement;
    field.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const copy = async (what: 'request' | 'table') => {
    try {
      await navigator.clipboard.writeText(texts[what]());
      setCopied(what);
      setIsRefused(false);
      // Back from the chat, the answer goes straight to the right place
      field.current?.focus();
    } catch {
      setCopied(null);
      setIsRefused(true);
      setShown(what);
    }
  };

  const toggleRequest = () => {
    setShown(shown === 'request' ? null : 'request');
    setIsRefused(false);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    // In a low window the answer to the paste would be out of sight
    requestAnimationFrame(() => {
      preview.current?.scrollIntoView({ block: 'nearest' });
    });
    // A table copied from a page or a document loses its cells in the plain text
    const text = [tablesIn(e.clipboardData.getData('text/html')), e.clipboardData.getData('text/plain')].find(option => option && !readFieldTable(option, isReport).problem);
    if (!text) return;
    // A whole table takes the place of the one pasted before, instead of entering in the middle of it
    e.preventDefault();
    setPasted(text.trim());
  };

  const handleApply = () => {
    updateRequirementsDoc(current => applyFieldTable(current, categoryId, groupKey, reading.fields, keepsMissing));
    onClose();
  };

  const totalOf = (status: FieldStatus): number => plan.filter(planned => planned.status === status).length;
  const summary = canApply
    ? listOf([totalOf('new') > 0 && count(totalOf('new'), 'campo novo', 'campos novos'), totalOf('changed') > 0 && count(totalOf('changed'), 'muda', 'mudam'), totalOf('leaving') > 0 && count(totalOf('leaving'), 'sai', 'saem')].filter((text): text is string => !!text)) ||
      'Muda só a ordem dos campos'
    : !isEmpty && !reading.problem
      ? 'O dicionário já está igual à tabela'
      : '';

  const label = `Colar tabela de campos: ${title}`;
  return (
    <div className="modal-overlay" onClick={() => isEmpty && onClose()}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={label} onClick={e => e.stopPropagation()} style={{ maxWidth: '880px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Table color="var(--accent-primary)" size={20} />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{label}</h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">
            <X size={14} />
          </button>
        </div>

        <div style={{ padding: '1.1rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem', overflowY: 'auto' }}>
          <Step number={1} title="Peça à sua IA (se quiser)">
            <p style={textStyle}>
              O pedido já vai pronto: leva a descrição do sistema, os requisitos e as regras de {title}, e diz como a IA deve responder. Serve para qualquer chat.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn btn-generator btn-sm" onClick={() => copy('request')}>
                {copied === 'request' ? <Check size={14} /> : <Sparkles size={14} />}
                <span>Copiar pedido para a IA</span>
              </button>
              <button className="btn btn-outline btn-sm" aria-expanded={shown === 'request'} onClick={toggleRequest}>
                <span>{shown === 'request' ? 'Esconder o pedido' : 'Ver o pedido'}</span>
              </button>
              {fields.length > 0 && (
                <button className="btn btn-outline btn-sm" onClick={() => copy('table')} title="Os campos que o dicionário tem hoje, para levar a uma planilha ou a um chat">
                  {copied === 'table' ? <Check size={14} /> : <Copy size={14} />}
                  <span>Copiar só a tabela de hoje</span>
                </button>
              )}
            </div>
            <div aria-live="polite">
              {copied === 'request' && <p style={{ ...textStyle, color: 'var(--accent-success)' }}>Pedido copiado. Cole no chat da IA. Quando ela responder, copie a resposta e cole no passo 2.</p>}
              {copied === 'table' && <p style={{ ...textStyle, color: 'var(--accent-success)' }}>Tabela copiada.</p>}
              {isRefused && <p style={warningStyle}>O navegador não deixou copiar. Clique no texto abaixo e copie com Ctrl+C.</p>}
            </div>
            {shown && (
              <textarea
                readOnly
                className="form-textarea"
                aria-label={shown === 'request' ? 'Pedido para a IA' : 'Tabela de hoje'}
                value={texts[shown]()}
                onFocus={e => e.target.select()}
                style={{ ...monoStyle, minHeight: '30vh' }}
              />
            )}
          </Step>

          <Step number={2} title="Cole a tabela aqui">
            <p style={textStyle}>Pode colar a resposta inteira da IA: só a tabela é lida. Também servem células do Excel, do Word ou do Google Docs.</p>
            <textarea
              ref={field}
              className="form-textarea"
              aria-label="Tabela de campos"
              spellCheck={false}
              value={pasted}
              onPaste={handlePaste}
              onChange={e => setPasted(e.target.value)}
              placeholder={markdownTable([['Campo', 'Tipo', 'Uso', 'Observação'], isReport ? ['Data de início', 'date', 'filtro', ''] : ['Nome', 'text', 'obrigatório', ''], isReport ? ['Cidade', 'text', 'coluna', 'Exemplos: Vitória, Serra.'] : ['Situação', 'select', 'obrigatório, só leitura', 'Opções: Ativo, Inativo.']])}
              style={{ ...monoStyle, minHeight: '7.5rem', whiteSpace: 'pre', overflow: 'auto' }}
            />
            <details>
              <summary style={{ ...hintStyle, cursor: 'pointer' }}>Os {FIELD_TYPES.length} tipos de campo</summary>
              <p style={{ ...hintStyle, margin: '0.5rem 0' }}>
                Os nomes da tabela são os controles de formulário do HTML, que toda IA conhece. O nome da tela também é aceito.
              </p>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <HeaderRow titles={['Na tabela', 'Na tela', 'Para quê']} />
                <tbody>
                  {FIELD_TYPES.map(({ type, standard, label: name, hint }) => (
                    <tr key={type} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                      <td style={{ ...cellStyle, ...monoStyle, whiteSpace: 'nowrap' }}>{standard}</td>
                      <td style={cellStyle}>{name}</td>
                      <td style={cellStyle}>{hint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Step>

          <Step ref={preview} number={3} title="Confira antes de aplicar">
            {isEmpty && <p style={textStyle}>Os campos aparecem aqui assim que você colar a tabela.</p>}
            {!isEmpty && reading.problem && <p role="alert" style={{ ...textStyle, color: 'var(--accent-danger)' }}>{reading.problem}</p>}
            {!isEmpty && !reading.problem && (
              <>
                <p style={textStyle}>Leia linha por linha. O campo que você não sabe de onde veio sai da tabela ou vira pergunta para o cliente.</p>
                <div style={{ overflowX: 'auto' }}>
                  <table aria-label="Como o dicionário fica" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                    <HeaderRow titles={['', 'Campo', 'Tipo', 'Uso', 'Observação']} />
                    <tbody>
                      {plan.map(({ field: planned, status, changes, unknownType }, index) => (
                        <tr key={index} style={{ borderBottom: '1px solid var(--border-color-light)', opacity: status === 'leaving' ? 0.65 : 1 }}>
                          <td style={{ ...cellStyle, width: '1%' }}>
                            <span className={`badge ${STATUS[status].badge}`} style={{ fontSize: '0.65rem' }}>{STATUS[status].text}</span>
                          </td>
                          <td style={cellStyle}>
                            <strong style={{ textDecoration: status === 'leaving' ? 'line-through' : undefined }}>{planned.name}</strong>
                            {changes.length > 0 && <div style={hintStyle}>{changes.join('; ')}</div>}
                          </td>
                          <td style={cellStyle}>
                            {typeInfo(planned.type).label}
                            {unknownType && <div style={warningStyle}>não conheço “{unknownType}”: ficou {typeInfo(planned.type).label}</div>}
                          </td>
                          <td style={cellStyle}>{usageText(planned, isReport)}</td>
                          <td style={cellStyle}>{noteText(planned, isReport)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {missing.length > 0 && (
                  <label style={{ ...textStyle, display: 'flex', alignItems: 'baseline', gap: '0.5rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={keepsMissing} onChange={e => setKeepChoice(e.target.checked)} />
                    <span>Manter o que já estava no dicionário e não está na tabela: {listOf(missing.map(({ name }) => name))}</span>
                  </label>
                )}
                {reading.repeated.length > 0 && <p style={warningStyle}>Veio mais de uma vez, e vale a primeira linha: {listOf(reading.repeated)}.</p>}
                {reading.otherTables > 0 && <p style={warningStyle}>O texto tem mais de uma tabela de campos, e só a primeira foi lida. Cole uma de cada vez, cada uma no seu dicionário.</p>}
              </>
            )}
          </Step>
        </div>

        <div style={{ padding: '0.85rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
          <span aria-live="polite" style={{ ...textStyle, marginRight: 'auto' }}>{summary && `${summary}.`}</span>
          <button className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={!canApply} onClick={handleApply}>
            <Check size={16} />
            <span>{fields.length > 0 ? 'Aplicar' : canApply ? `Criar ${count(totalOf('new'), 'campo', 'campos')}` : 'Criar campos'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
