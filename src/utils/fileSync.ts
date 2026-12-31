import type { Project } from '../types/project';

/**
 * The project on the screen and the file of the repository, kept equal. The AI, `npm run case` and Git change the file; the
 * student changes the screen. Each side is compared with what it was the last time both were equal.
 */

/** What a side was when both were equal, short enough to be remembered between visits. */
export interface SyncBase {
  here: string;
  file: string;
}

export type SyncStep = 'nothing' | 'write' | 'read' | 'agree' | 'ask';

/** cyrb53: tells two texts apart, and nothing else depends on it. */
export const printOf = (text: string): string => {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The room gives the fields back in another order (jsonb does not keep it), and that is not a change. */
export const textOf = (value: unknown): string =>
  JSON.stringify(value, (_key, part: unknown) => (isRecord(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part)) ?? '';

/** The date of the last change is not a change. */
export const contentOf = (project: Project): string => textOf({ ...project, updatedAt: '' });

/** `isSame`: both sides changed, and to the same thing. */
export const nextStep = (base: SyncBase | undefined, now: SyncBase, isSame: boolean): SyncStep => {
  const hasChangedHere = now.here !== base?.here;
  const hasChangedThere = now.file !== base?.file;
  if (!hasChangedHere && !hasChangedThere) return 'nothing';
  if (isSame) return 'agree';
  if (hasChangedHere && hasChangedThere) return 'ask';
  return hasChangedHere ? 'write' : 'read';
};

/** The fields in the order of the model, and then the new ones. An item of a list follows the one with the same id. */
const inOrderOf = (value: unknown, model: unknown): unknown => {
  if (Array.isArray(value)) {
    const models: unknown[] = Array.isArray(model) ? model : [];
    const byId = new Map(models.filter(isRecord).map(item => [item.id, item]));
    return value.map((item: unknown, i) => inOrderOf(item, (isRecord(item) && item.id !== undefined && byId.get(item.id)) || (models[i] ?? models[0])));
  }
  if (!isRecord(value)) return value;
  const like = isRecord(model) ? model : {};
  const keys = new Set([...Object.keys(like).filter(key => key in value), ...Object.keys(value)]);
  return Object.fromEntries([...keys].map(key => [key, inOrderOf(value[key], like[key])]));
};

/** As `npm run case` writes it, with the order and the last line the file had, so that Git only shows what changed. */
export const fileTextOf = (project: Project, before = ''): string => {
  let model: unknown;
  try {
    model = JSON.parse(before);
  } catch {
    // No file yet, or a broken one that the student chose to replace
  }
  return JSON.stringify(inOrderOf(project, model), null, 2) + (/\n$/.test(before) ? '\n' : '');
};

const PARTS: [keyof Project, string][] = [
  ['domainConcepts', 'Conceitos'],
  ['conceptualModel', 'Modelo Conceitual'],
  ['requirementsDoc', 'Requisitos'],
  ['domainModel', 'Modelo de Domínio'],
  ['scheduleTasks', 'Cronograma'],
  ['useCases', 'Casos de Uso'],
  ['useCaseDiagram', 'Diagrama de Casos de Uso'],
  ['classDiagram', 'Diagrama de Classes'],
  ['objectDiagram', 'Diagrama de Objetos']
];

/** In the words of the menu. Whatever is not a screen of its own is "Dados do projeto". */
export const partsThatDiffer = (a: Project, b: Project): string[] => {
  const isDifferent = (key: string): boolean => textOf(a[key as keyof Project]) !== textOf(b[key as keyof Project]);
  const known = new Set<string>([...PARTS.map(([key]) => key), 'updatedAt']);
  const others = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => !known.has(key));
  return [...PARTS.filter(([key]) => isDifferent(key)).map(([, name]) => name), ...(others.some(isDifferent) ? ['Dados do projeto'] : [])];
};
