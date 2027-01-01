/**
 * Several names typed in one field, separated by commas: "Cliente, Veículo, Peça" creates three items. Only for fields that
 * hold a NAME. A sentence (a rule, a question, a step) has commas of its own and must never pass through here.
 */

/** A comma inside parentheses or a generic type belongs to the name: "Endereço (rua, número)", "Map<String, int>". */
const SEPARATOR = /[,;\n](?![^(]*\)|[^<]*>)/;

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The names in the order they were typed, without the blank and the repeated ones. */
export const splitNames = (text: string): string[] =>
  text
    .split(SEPARATOR)
    .map(name => name.trim())
    .filter((name, index, all) => !!name && all.findIndex(other => same(other, name)) === index);

/** What to create, and what the list already has: pasting a longer version of the same list brings only the new names. */
export const newNames = (text: string, existing: string[] = []): { added: string[]; repeated: string[] } => {
  const isKnown = (name: string): boolean => existing.some(other => same(other, name));
  const names = splitNames(text);
  return { added: names.filter(name => !isKnown(name)), repeated: names.filter(isKnown) };
};

/**
 * Renames an item. When several names are typed in it, each becomes an item, right after it: the first one keeps the id,
 * and with it whatever points to the item. That is how a list saved as one single name is taken apart.
 */
export const renameOrSplit = <T extends { id: string; name: string }>(items: T[], id: string, text: string, create: (name: string, from: T) => T): T[] => {
  const target = items.find(item => item.id === id);
  const names = splitNames(text);
  if (!target || names.length === 0) return items;
  const { added } = newNames(text, items.filter(item => item !== target).map(item => item.name));
  const [first, ...others] = names.length > 1 && added.length > 0 ? added : names.slice(0, 1);
  return items.flatMap(item => (item === target ? [{ ...item, name: first }, ...others.map(name => create(name, item))] : [item]));
};
