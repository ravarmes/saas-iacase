import type { Mermaid } from 'mermaid';
import type { MermaidDrawing } from '../utils/mermaid/mermaidText';

/**
 * Turns the text of a diagram into a picture. Mermaid and its layout weigh a few megabytes, so they are only fetched when
 * the first diagram opens. The text is made by the project and typed by people: `strict` cleans what goes to the page.
 */

const PAPER = '#f8fafc';
const INK = '#0f172a';
const LINE = '#475569';

const load = async (): Promise<Mermaid> => {
  const [{ default: mermaid }, { default: elk }] = await Promise.all([import('mermaid'), import('@mermaid-js/layout-elk')]);
  mermaid.registerLayoutLoaders(elk);
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    layout: 'elk',
    theme: 'base',
    fontFamily: "'Segoe UI', Arial, sans-serif",
    themeVariables: { fontFamily: "'Segoe UI', Arial, sans-serif", fontSize: '15px', primaryColor: '#e2e8f0', primaryTextColor: INK, primaryBorderColor: '#334155', lineColor: LINE, textColor: INK, background: PAPER },
    class: { hideEmptyMembersBox: true, padding: 30, nodeSpacing: 90, rankSpacing: 90 },
    flowchart: { nodeSpacing: 60, rankSpacing: 90, wrappingWidth: 220 },
    state: { nodeSpacing: 60, rankSpacing: 80 }
  } as Parameters<Mermaid['initialize']>[0]);
  return mermaid;
};

let loading: Promise<Mermaid> | undefined;
const mermaidLibrary = (): Promise<Mermaid> => {
  loading ??= load().catch(error => {
    // Without network the next try has to fetch it again
    loading = undefined;
    throw error;
  });
  return loading;
};

export interface Picture {
  svg: string;
  width: number;
  height: number;
}

/** The multiplicity is what most people get wrong: it cannot be the smallest text of the drawing. */
const STYLE = `<style>.edgeTerminals text { font-size: 15px; font-weight: 700; fill: ${INK}; paint-order: stroke; stroke: ${PAPER}; stroke-width: 3px; stroke-linejoin: round; }</style>`;

type Point = [x: number, y: number];

/** Where a line touches a box, and where it comes from: the two first or the two last points of the path. */
const endsOf = (path: string): { at: Point; from: Point }[] => {
  const numbers = (path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const points: Point[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]]);
  if (points.length < 2) return [];
  const last = points.length - 1;
  return [
    { at: points[0], from: points.find(([x, y]) => Math.hypot(x - points[0][0], y - points[0][1]) > 1) ?? points[1] },
    { at: points[last], from: points.findLast(([x, y]) => Math.hypot(x - points[last][0], y - points[last][1]) > 1) ?? points[last - 1] }
  ];
};

/**
 * Mermaid centres the multiplicity beside the box, over the line and over the ones of the other lines. Here it sits on
 * its own line, just out of the box.
 */
const placeMultiplicities = (svg: string): string => {
  const page = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (page.querySelector('parsererror')) return svg;
  const paths = new Map<string, string>();
  page.querySelectorAll('.edgePaths [data-id]').forEach(line => paths.set(line.getAttribute('data-id')!, line.querySelector('path')?.getAttribute('d') ?? ''));
  page.querySelectorAll('.edgeTerminals[data-id]').forEach(group => {
    const ends = endsOf(paths.get(group.getAttribute('data-id')!) ?? '');
    group.querySelectorAll('text').forEach(text => {
      const [x, y] = [Number(text.getAttribute('x')), Number(text.getAttribute('y'))];
      const distanceTo = ({ at }: (typeof ends)[number]): number => Math.hypot(at[0] - x, at[1] - y);
      const end = [...ends].sort((a, b) => distanceTo(a) - distanceTo(b))[0];
      if (!end) return;
      const [dx, dy] = [end.from[0] - end.at[0], end.from[1] - end.at[1]];
      const isFlat = Math.abs(dx) >= Math.abs(dy);
      text.setAttribute('text-anchor', isFlat && dx < 0 ? 'end' : 'start');
      text.setAttribute('x', String(end.at[0] + (isFlat && dx < 0 ? -7 : 7)));
      text.setAttribute('y', String(end.at[1] + (isFlat ? -4 : dy > 0 ? 18 : -8)));
    });
  });
  return new XMLSerializer().serializeToString(page);
};

let count = 0;

export const sourceOf = ({ text, style }: Pick<MermaidDrawing, 'text' | 'style'>): string => [text, ...style].join('\n');

/** Rejects when Mermaid does not understand the text, with the line it stopped at. */
export const renderMermaid = async (source: string): Promise<Picture> => {
  const mermaid = await mermaidLibrary();
  const { svg } = await mermaid.render(`mermaid-drawing-${++count}`, source);
  const box = /viewBox="([\d.\s-]+)"/.exec(svg)?.[1].trim().split(/\s+/).map(Number);
  return { svg: placeMultiplicities(svg).replace(/^<svg[^>]*>/, opening => opening + STYLE), width: box?.[2] || 600, height: box?.[3] || 400 };
};
