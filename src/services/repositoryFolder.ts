import { CASE_FOLDER, projectFilesAmong } from '../utils/repositoryLink';

/** The folder of the repository on the computer of the student, through the File System Access API (Chrome and Edge). */

type Permission = 'granted' | 'denied' | 'prompt';
type Folder = FileSystemDirectoryHandle & {
  queryPermission?: (mode: { mode: 'readwrite' }) => Promise<Permission>;
  requestPermission?: (mode: { mode: 'readwrite' }) => Promise<Permission>;
};
type Picker = (options: { id: string; mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;

const pickerOf = (): Picker | undefined => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

export const canOpenFolder = (): boolean => !!pickerOf();

/** Null when the student closes the window without choosing. */
export const chooseFolder = async (): Promise<FileSystemDirectoryHandle | null> => {
  try {
    return (await pickerOf()?.call(window, { id: 'iacase', mode: 'readwrite' })) ?? null;
  } catch (error) {
    if ((error as DOMException).name === 'AbortError') return null;
    throw error;
  }
};

/** Without `ask`, only looks. The browser only shows the question right after a click. */
export const canUse = async (folder: Folder, ask = false): Promise<boolean> => {
  const mode = { mode: 'readwrite' } as const;
  const current = (await folder.queryPermission?.(mode)) ?? 'granted';
  if (current === 'granted' || !ask) return current === 'granted';
  return (await folder.requestPermission?.(mode)) === 'granted';
};

const folderAt = async (root: FileSystemDirectoryHandle, names: string[], create = false): Promise<FileSystemDirectoryHandle | null> => {
  let folder = root;
  try {
    for (const name of names) folder = await folder.getDirectoryHandle(name, { create });
    return folder;
  } catch (error) {
    if ((error as DOMException).name === 'NotFoundError') return null;
    throw error;
  }
};

/** Where the projects of the folder are. The student may choose the repository, `docs` or `docs/case` itself. */
export const findProjects = async (root: FileSystemDirectoryHandle): Promise<{ folder: string[]; files: string[]; isCaseFolder: boolean }> => {
  for (const names of [CASE_FOLDER, CASE_FOLDER.slice(1), []]) {
    const folder = await folderAt(root, names);
    if (!folder) continue;
    const found: string[] = [];
    for await (const [name, handle] of folder.entries()) if (handle.kind === 'file') found.push(name);
    const isCaseFolder = names.length > 0 || root.name === CASE_FOLDER[1];
    // In a folder that is not docs/case, any other JSON (package.json) would look like a project
    const files = isCaseFolder ? projectFilesAmong(found) : found.filter(name => /-projeto\.json$/i.test(name));
    if (isCaseFolder || files.length > 0) return { folder: names, files, isCaseFolder };
  }
  return { folder: CASE_FOLDER, files: [], isCaseFolder: false };
};

export interface FileSnapshot {
  text: string;
  modifiedAt: number;
}

/** Null when the file is not there. */
export const readFileAt = async (root: FileSystemDirectoryHandle, path: string[], known?: FileSnapshot): Promise<FileSnapshot | null> => {
  const folder = await folderAt(root, path.slice(0, -1));
  try {
    const file = await (await folder?.getFileHandle(path[path.length - 1]))?.getFile();
    if (!file) return null;
    return known && file.lastModified === known.modifiedAt ? known : { text: await file.text(), modifiedAt: file.lastModified };
  } catch (error) {
    if ((error as DOMException).name === 'NotFoundError') return null;
    throw error;
  }
};

/**
 * The browser writes in another file and only then changes one for the other: nobody reads half of it. `known` is the file
 * the text was made from: when it is no longer that one, nothing is written, and the answer is null.
 */
export const writeFileAt = async (root: FileSystemDirectoryHandle, path: string[], text: string, known: FileSnapshot | null): Promise<FileSnapshot | null> => {
  const folder = (await folderAt(root, path.slice(0, -1), true))!;
  const handle = await folder.getFileHandle(path[path.length - 1], { create: true });
  const writable = await handle.createWritable();
  await writable.write(text);
  const current = await handle.getFile();
  if (known ? current.lastModified !== known.modifiedAt : current.size > 0) {
    await writable.abort();
    return null;
  }
  await writable.close();
  // Read again, because the AI may have written right after
  const after = await handle.getFile();
  return { text: await after.text(), modifiedAt: after.lastModified };
};

/* ------------------------------------------------------------------ *
 * Remembered between visits. A folder only fits in IndexedDB
 * ------------------------------------------------------------------ */

export interface RememberedLink {
  projectId: string;
  root: FileSystemDirectoryHandle;
  path: string[];
}

/** The same file, even when one folder was chosen inside the other. False while it does not exist. */
export const isSameFile = async (a: Pick<RememberedLink, 'root' | 'path'>, b: Pick<RememberedLink, 'root' | 'path'>): Promise<boolean> => {
  const handleOf = async ({ root, path }: Pick<RememberedLink, 'root' | 'path'>) => (await folderAt(root, path.slice(0, -1)))?.getFileHandle(path[path.length - 1]);
  try {
    const [one, other] = await Promise.all([handleOf(a), handleOf(b)]);
    return !!one && !!other && (await one.isSameEntry(other));
  } catch {
    return false;
  }
};

const STORE = 'repository-links';

const inStore = <T>(mode: IDBTransactionMode, request: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const opening = indexedDB.open('iacase', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: 'projectId' });
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const database = opening.result;
      const asked = request(database.transaction(STORE, mode).objectStore(STORE));
      asked.onsuccess = () => resolve(asked.result);
      asked.onerror = () => reject(asked.error);
      asked.transaction!.oncomplete = () => database.close();
    };
  });

export const rememberedLinks = (): Promise<RememberedLink[]> => inStore('readonly', store => store.getAll() as IDBRequest<RememberedLink[]>);
export const rememberLink = (link: RememberedLink): Promise<unknown> => inStore('readwrite', store => store.put(link));
export const forgetLink = (projectId: string): Promise<unknown> => inStore('readwrite', store => store.delete(projectId) as IDBRequest<unknown>);
