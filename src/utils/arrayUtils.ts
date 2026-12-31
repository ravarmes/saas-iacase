/** Moves the item at `from` to index `to` of the resulting list. Out-of-range moves return the list unchanged. */
export const moveItem = <T>(items: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

/**
 * Applies a change to one item, or returns the SAME list when there is nothing to change. A colleague's
 * snapshot may have replaced the list since the screen was drawn: writing the whole list back would undo
 * their work, and an item they deleted must not return. Old projects may repeat an id: only the first
 * one, which is the one the screen shows, is changed.
 */
export const changeById = <T extends { id: string }>(items: T[], id: string, change: (item: T) => T): T[] => {
  const index = items.findIndex(item => item.id === id);
  const changed = index < 0 ? undefined : change(items[index]);
  return !changed || changed === items[index] ? items : items.map((item, i) => (i === index ? changed : item));
};

const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Applies to the list of now what was added to and removed from the list that was opened. */
const mergeList = (opened: unknown[], edited: unknown[], current: unknown[]): unknown[] => [
  ...current.filter(item => edited.includes(item) || !opened.includes(item)),
  ...edited.filter(item => !opened.includes(item) && !current.includes(item))
];

/**
 * What an editor saves: only the fields the person changed since it was opened go over the current version of the
 * item. Saving the whole copy would undo what a colleague did meanwhile in the other fields.
 */
export const mergeEdited = <T extends object>(opened: T, edited: T, current: T): T => {
  const merged = { ...current };
  (Object.keys({ ...opened, ...edited }) as (keyof T)[]).forEach(key => {
    const [before, after, now] = [opened[key], edited[key], current[key]];
    if (isSame(before, after)) return;
    const lists = [before ?? [], after ?? [], now ?? []];
    if (lists.every(Array.isArray) && lists.flat().every(item => typeof item === 'string')) {
      merged[key] = mergeList(lists[0] as unknown[], lists[1] as unknown[], lists[2] as unknown[]) as T[keyof T];
    } else if (after === undefined) delete merged[key];
    else merged[key] = after;
  });
  return merged;
};
