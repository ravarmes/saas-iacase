import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Code, Download, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { renderMermaid, sourceOf, type Picture } from '../../services/mermaidRenderer';
import { lineKeyOf, type MermaidDrawing } from '../../utils/mermaid/mermaidText';
import { MermaidTextDialog, type TextBridge } from './MermaidTextDialog';

interface MermaidCanvasProps<T> {
  drawing: MermaidDrawing;
  label: string;
  selectedId?: string;
  /** Without it the drawing is only for reading. */
  onSelect?: (id: string | undefined) => void;
  /** While two boxes are being linked, a click on a box picks it instead of selecting it. */
  linking?: { sourceId?: string; onPick: (id: string) => void };
  /** Two clicks on an empty place. */
  onCreate?: () => void;
  onExport: () => void;
  /** Without it, the text of the drawing is not shown: nothing could be pasted back. */
  text?: TextBridge<T>;
  /** Shown while there is nothing to draw. */
  empty: React.ReactNode;
  /** Buttons that create and link, before the ones every canvas has. */
  children?: React.ReactNode;
  /** The canvas takes the height it is given, instead of growing with the drawing. */
  isFilling?: boolean;
}

const SMALLEST_FIT = 0.45;
const REDRAW_DELAY = 150;
const compact: React.CSSProperties = { padding: '0.25rem 0.45rem' };

/** Makes the boxes and lines of the drawing clickable: they get the id they have in the project. */
const markElements = (svg: SVGSVGElement, { nodeIds, linkIds }: MermaidDrawing) => {
  const mark = (element: Element, id: string | undefined, name?: string) => {
    if (!id) return;
    element.setAttribute('data-element', id);
    if (!name) return;
    element.setAttribute('tabindex', '0');
    element.setAttribute('role', 'button');
    element.setAttribute('aria-label', name);
  };
  svg.querySelectorAll('g.node[data-id], g.cluster[data-id]').forEach(box => mark(box, nodeIds[box.getAttribute('data-id')!], box.textContent?.trim().slice(0, 80) || 'elemento'));
  const lineIds = new Map<string, string>();
  svg.querySelectorAll('g[data-ast][data-id]').forEach(group => {
    const key = lineKeyOf(group.getAttribute('data-ast')!);
    const id = linkIds[key];
    const path = group.querySelector('path');
    if (!id || !path) return;
    lineIds.set(group.getAttribute('data-id')!, id);
    mark(group, id, `Ligação: ${key.replace('[*]start', 'início').replace(/#\d+$/, '').replace('>', ' → ')}`);
    // A line is two pixels wide: an invisible wide one takes the click
    const target = path.cloneNode() as SVGPathElement;
    ['class', 'stroke-dasharray', 'marker-end', 'marker-start', 'role', 'aria-label'].forEach(name => target.removeAttribute(name));
    target.setAttribute('style', 'fill:none;stroke:transparent;stroke-width:18px;pointer-events:stroke');
    group.append(target);
  });
  svg.querySelectorAll('.edgeLabel[data-id], .edgeTerminals[data-id]').forEach(text => mark(text, lineIds.get(text.getAttribute('data-id')!)));
};

/** Mermaid places the boxes, so nothing is dragged: people create, name, link and delete by clicking. */
export const MermaidCanvas = <T,>({ drawing, label, selectedId, onSelect, linking, onCreate, onExport, text, empty, children, isFilling }: MermaidCanvasProps<T>) => {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [available, setAvailable] = useState(0);
  const [isTextOpen, setIsTextOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const hasElements = Object.keys(drawing.nodeIds).length > 0;
  const source = sourceOf(drawing);
  const latest = useRef(drawing);
  latest.current = drawing;
  const isReadOnly = !onSelect;

  useEffect(() => {
    if (!hasElements) {
      setPicture(null);
      setProblem(null);
      return;
    }
    let isCurrent = true;
    // Typing a name changes the text at each letter
    const timer = setTimeout(() => {
      renderMermaid(source)
        .then(drawn => {
          if (!isCurrent) return;
          setPicture(drawn);
          setProblem(null);
        })
        .catch((error: unknown) => {
          if (isCurrent) setProblem(error instanceof Error ? error.message : String(error));
        });
    }, REDRAW_DELAY);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [source, hasElements]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setAvailable(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!host.current) return;
    host.current.innerHTML = picture?.svg ?? '';
    const svg = host.current.querySelector('svg');
    if (!svg) return;
    svg.style.maxWidth = 'none';
    svg.style.display = 'block';
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    if (!isReadOnly) markElements(svg, latest.current);
  }, [picture, isReadOnly]);

  useLayoutEffect(() => {
    host.current?.querySelectorAll('[data-element]').forEach(element => {
      const id = element.getAttribute('data-element');
      element.classList.toggle('is-selected', id === selectedId);
      element.classList.toggle('is-link-source', id === linking?.sourceId);
    });
  }, [picture, selectedId, linking?.sourceId]);

  const fit = picture && available ? Math.max(SMALLEST_FIT, Math.min(1, (available - 48) / picture.width)) : 1;
  const scale = zoom === 'fit' ? fit : zoom;
  const step = (change: number) => setZoom(Math.round(Math.min(2.5, Math.max(0.3, scale + change)) * 100) / 100);

  const idAt = (target: EventTarget): string | undefined => (target as Element).closest('[data-element]')?.getAttribute('data-element') ?? undefined;
  const isBox = (id: string): boolean => Object.values(drawing.nodeIds).includes(id);
  const choose = (id: string | undefined) => {
    if (!linking) onSelect?.(id);
    else if (id && isBox(id)) linking.onPick(id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', ...(isFilling && { flex: 1, minWidth: 0, minHeight: 0 }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
        {children}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" style={compact} onClick={() => step(-0.15)} title="Diminuir zoom" aria-label="Diminuir zoom">
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: '0.775rem', fontWeight: 700, width: '42px', textAlign: 'center' }}>{Math.round(scale * 100)}%</span>
          <button className="btn btn-outline btn-sm" style={compact} onClick={() => step(0.15)} title="Aumentar zoom" aria-label="Aumentar zoom">
            <ZoomIn size={14} />
          </button>
          <button className="btn btn-outline btn-sm" style={compact} onClick={() => setZoom('fit')} title="Ajustar à largura" aria-label="Ajustar à largura">
            <Maximize size={14} />
          </button>
          {text && (
            <button className="btn btn-outline btn-sm" onClick={() => setIsTextOpen(true)} title="Ver, copiar e colar o texto Mermaid deste diagrama">
              <Code size={14} />
              <span>Texto Mermaid</span>
            </button>
          )}
          <button className="btn btn-outline btn-sm" onClick={onExport} disabled={!hasElements}>
            <Download size={14} />
            <span>Baixar PNG</span>
          </button>
        </div>
      </div>

      {problem && (
        <div role="alert" style={{ fontSize: '0.8rem', color: 'var(--accent-danger)' }}>
          O desenho não pôde ser atualizado: {problem.split('\n')[0]}
        </div>
      )}

      <div
        ref={scroller}
        className={`mermaid-canvas${linking ? ' is-linking' : ''}`}
        style={isFilling ? { flex: 1, minHeight: 0 } : { maxHeight: '62vh', minHeight: '160px' }}
        onClick={e => choose(idAt(e.target))}
        onDoubleClick={e => {
          if (!linking && !idAt(e.target)) onCreate?.();
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          const id = idAt(e.target);
          if (!id) return;
          e.preventDefault();
          choose(id);
        }}
      >
        {!hasElements ? (
          <div style={{ padding: '2.5rem 1.5rem', textAlign: 'center', color: '#475569', fontSize: '0.9rem' }}>{empty}</div>
        ) : (
          !picture && !problem && <div style={{ padding: '2.5rem', textAlign: 'center', color: '#475569', fontSize: '0.85rem' }}>Desenhando…</div>
        )}
        <div ref={host} role="group" aria-label={label} style={picture ? { width: picture.width * scale, height: picture.height * scale, margin: '16px auto' } : undefined} />
      </div>

      {isTextOpen && text && <MermaidTextDialog text={drawing.text} bridge={text} onClose={() => setIsTextOpen(false)} />}
    </div>
  );
};
