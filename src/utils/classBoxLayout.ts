import type { DiagramNode, UMLAttribute, UMLMethod } from '../types/project';
import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH } from './classDiagramGeometry.ts';

/**
 * Size of a UML class box and the position of its compartments, shared by the
 * editor (ClassDiagramView) and the PNG export (exportService), so both draw the
 * same box and attach the relationship lines to the same border.
 *
 * The stored `width`/`height` are the class's default (minimum) size. A class
 * whose name, attributes or methods don't fit grows just enough to hold them,
 * and shrinks back when they are shortened or removed. The fitted size is
 * computed on every render and never stored: classes that already fit render
 * exactly as before, and collaborators never overwrite each other's sizes.
 *
 * In a conceptual model (`DiagramData.isConceptual`) a class is a single
 * compartment with its name, whatever attributes and methods it stores.
 */

const CLASS_HEADER_HEIGHT = 32;
/** Baseline of the class name inside the header. */
const CLASS_NAME_BASELINE = 21;
/** Added to the header, above the name, by the category of the class («entity»). */
const CATEGORY_HEIGHT = 13;
export const CATEGORY_FONT_SIZE = 10;
/** Left inset of attribute and method text. */
export const CLASS_TEXT_INSET = 8;
const CLASS_ROW_HEIGHT = 18;
/** Space kept after the longest attribute or method. */
const TEXT_RIGHT_INSET = 10;
/** Space kept on each side of the centered class name. */
const NAME_INSET = 12;
/** A compartment is its rows plus this padding; an empty one keeps the minimum height. */
const COMPARTMENT_PADDING = 10;
const MIN_COMPARTMENT_HEIGHT = 25;

/** Height of a class in a conceptual model, and the baseline that centers its name. */
const CONCEPTUAL_CLASS_HEIGHT = 48;
const CONCEPTUAL_NAME_BASELINE = 28;

const NAME_FONT_SIZE = 12;
const MEMBER_FONT_SIZE = 11;

/**
 * Font of the PNG export. The exported SVG is rasterized as an image, which
 * cannot use the page's web font (Inter), so it falls back to system fonts.
 * Keep it in sync with the `font-family` used by exportClassDiagramToPNG.
 */
export const EXPORT_FONT_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const FALLBACK_EDITOR_FONT_FAMILY = "Inter, system-ui, -apple-system, sans-serif";

/** An attribute or method line: the plain part, then the type drawn in its own colour. */
export interface MemberText {
  text: string;
  type: string;
}

/** '+ nome: ' + 'String' — the exact strings the editor and the export draw. */
export const getAttributeText = (attribute: UMLAttribute): MemberText => ({
  text: `${attribute.visibility} ${attribute.name}: `,
  type: attribute.type
});

/** '+ calcular(x: int): ' + 'number'. Without a return type nothing is invented in its place. */
export const getMethodText = (method: UMLMethod): MemberText => ({
  text: `${method.visibility} ${method.name}(${method.parameters || ''})${method.returnType ? ': ' : ''}`,
  type: method.returnType || ''
});

/** '«aggregate root»', drawn above the name. A conceptual model has no categories yet. */
export const getCategoryText = (node: DiagramNode): string => (node.category ? `«${node.category}»` : '');

// ---------------------------------------------------------------------------
// Text measurement
// ---------------------------------------------------------------------------

type FontWeight = 'normal' | '600' | 'bold';

let measureContext: CanvasRenderingContext2D | null | undefined;
let editorFontFamily: string | undefined;
const widthCache = new Map<string, number>();
/** Typing creates a new string per keystroke: the cache is dropped instead of growing forever. */
const MAX_CACHED_WIDTHS = 4000;

const getMeasureContext = (): CanvasRenderingContext2D | null => {
  if (measureContext === undefined) {
    measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  return measureContext;
};

/** While the web font is still loading the canvas measures a fallback font: those widths are not kept. */
const areFontsSettled = () =>
  typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded';

/**
 * Width of a line of text, in px. It is the widest of the editor font and the
 * export font, so the text fits the box both on screen and in the PNG. Outside
 * a browser (no canvas) it falls back to an average character width.
 */
const measureTextWidth = (text: string, fontSize: number, weight: FontWeight): number => {
  if (!text) return 0;
  const key = `${weight}|${fontSize}|${text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) return cached;

  const context = getMeasureContext();
  let width = 0;
  if (context) {
    // The SVG text inherits the page font (body { font-family: var(--font-sans) }).
    editorFontFamily ??= getComputedStyle(document.body).fontFamily || FALLBACK_EDITOR_FONT_FAMILY;
    for (const family of [editorFontFamily, EXPORT_FONT_FAMILY]) {
      context.font = `${weight} ${fontSize}px ${family}`;
      width = Math.max(width, context.measureText(text).width);
    }
  } else {
    width = text.length * fontSize * (weight === 'normal' ? 0.6 : 0.66);
  }

  if (areFontsSettled()) {
    if (widthCache.size >= MAX_CACHED_WIDTHS) widthCache.clear();
    widthCache.set(key, width);
  }
  return width;
};

// The type is drawn semi-bold in the export (regular on screen): measuring it
// semi-bold covers both.
const memberWidth = ({ text, type }: MemberText) =>
  measureTextWidth(text, MEMBER_FONT_SIZE, 'normal') + measureTextWidth(type, MEMBER_FONT_SIZE, '600');

// ---------------------------------------------------------------------------
// Box layout
// ---------------------------------------------------------------------------

export interface ClassBoxLayout {
  /** Drawn size: the stored size, grown to fit the content. */
  width: number;
  height: number;
  /** Height of the name compartment: the whole box in a conceptual model. */
  headerHeight: number;
  nameBaseline: number;
  /** Top of the methods compartment (the line under the attributes), from the top of the class. */
  methodsTop: number;
}

const compartmentHeight = (rows: number) => Math.max(MIN_COMPARTMENT_HEIGHT, rows * CLASS_ROW_HEIGHT + COMPARTMENT_PADDING);

const getNameWidth = (node: DiagramNode) => measureTextWidth(node.label, NAME_FONT_SIZE, 'bold') + 2 * NAME_INSET;

export const getClassBoxLayout = (node: DiagramNode, isConceptual = false): ClassBoxLayout => {
  if (isConceptual) {
    // The stored width still applies, so a class keeps its columns when the members come back.
    return {
      width: Math.max(node.width || DEFAULT_NODE_WIDTH, Math.ceil(getNameWidth(node))),
      height: CONCEPTUAL_CLASS_HEIGHT,
      headerHeight: CONCEPTUAL_CLASS_HEIGHT,
      nameBaseline: CONCEPTUAL_NAME_BASELINE,
      methodsTop: CONCEPTUAL_CLASS_HEIGHT
    };
  }

  const attributes = node.attributes || [];
  const methods = node.methods || [];
  const categoryText = getCategoryText(node);
  const categoryHeight = categoryText ? CATEGORY_HEIGHT : 0;
  const headerHeight = CLASS_HEADER_HEIGHT + categoryHeight;
  const methodsTop = headerHeight + compartmentHeight(attributes.length);
  // The class only grows when its rows don't fit. An empty methods compartment
  // doesn't count for that check: existing diagrams draw it thinner than the
  // minimum, or not at all, and must keep their size. A class that does grow
  // gets a full-height empty compartment.
  const rowsBottom = methodsTop + (methods.length ? compartmentHeight(methods.length) : 0);
  const storedHeight = node.height || DEFAULT_NODE_HEIGHT;
  const height = storedHeight >= rowsBottom ? storedHeight : methodsTop + compartmentHeight(methods.length);

  let longestMember = 0;
  for (const attribute of attributes) longestMember = Math.max(longestMember, memberWidth(getAttributeText(attribute)));
  for (const method of methods) longestMember = Math.max(longestMember, memberWidth(getMethodText(method)));
  const contentWidth = Math.max(
    getNameWidth(node),
    categoryText ? measureTextWidth(categoryText, CATEGORY_FONT_SIZE, 'normal') + 2 * NAME_INSET : 0,
    longestMember > 0 ? CLASS_TEXT_INSET + longestMember + TEXT_RIGHT_INSET : 0
  );

  return {
    width: Math.max(node.width || DEFAULT_NODE_WIDTH, Math.ceil(contentWidth)),
    height,
    headerHeight,
    nameBaseline: CLASS_NAME_BASELINE + categoryHeight,
    methodsTop
  };
};
