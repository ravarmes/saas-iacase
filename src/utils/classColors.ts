/**
 * Background (fill) colours of UML classes. Pure module shared by the class
 * diagram editor and the PNG export, so a painted class looks the same on
 * screen and in the exported image.
 *
 * The colour paints the attribute and method compartments; the name
 * compartment keeps its neutral header. A class without `fillColor` renders
 * exactly as before (theme colours), so existing projects are untouched.
 */

export interface ClassFillPreset {
  name: string;
  value: string;
}

// Soft tones keep the default dark text legible; the vivid yellow mirrors the
// classic "highlighter" used to point out a class during a lecture.
export const CLASS_FILL_PRESETS: ClassFillPreset[] = [
  { name: 'Amarelo', value: '#fff200' },
  { name: 'Amarelo claro', value: '#fef08a' },
  { name: 'Laranja', value: '#fed7aa' },
  { name: 'Vermelho', value: '#fecaca' },
  { name: 'Rosa', value: '#fbcfe8' },
  { name: 'Roxo', value: '#e9d5ff' },
  { name: 'Azul', value: '#bfdbfe' },
  { name: 'Ciano', value: '#a5f3fc' },
  { name: 'Verde', value: '#bbf7d0' },
  { name: 'Lima', value: '#d9f99d' },
  { name: 'Cinza', value: '#e2e8f0' }
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Returns the stored colour only when it is a plain `#rrggbb` value. Anything
 * else (missing, corrupted or injected by a remote snapshot) is ignored, which
 * also keeps the value safe to interpolate into the exported SVG markup.
 */
export const normalizeClassFill = (fill: string | undefined): string | undefined =>
  fill && HEX_COLOR.test(fill) ? fill.toLowerCase() : undefined;

/** Relative luminance (WCAG) of a `#rrggbb` colour, from 0 (black) to 1 (white). */
const luminance = (hex: string): number => {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

export interface ClassFillTextColors {
  text: string;
  attributeType: string;
  returnType: string;
  /** Line between compartments: the neutral border colour vanishes on a painted class. */
  divider: string;
}

/**
 * Text colours for a painted class. They don't follow the app theme: dark text
 * on a light fill and light text on a dark fill, so a yellow class stays legible
 * in dark mode and a navy custom colour stays legible in light mode.
 */
export const getClassFillTextColors = (fill: string): ClassFillTextColors =>
  luminance(fill) > 0.18
    ? { text: '#0f172a', attributeType: '#0369a1', returnType: '#6b21a8', divider: '#64748b' }
    : { text: '#f8fafc', attributeType: '#7dd3fc', returnType: '#d8b4fe', divider: '#cbd5e1' };
