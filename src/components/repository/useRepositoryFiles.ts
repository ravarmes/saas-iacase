import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import { canUse, forgetLink, isSameFile, readFileAt, rememberedLinks, rememberLink, writeFileAt, type FileSnapshot, type RememberedLink } from '../../services/repositoryFolder';
import type { Project } from '../../types/project';
import { contentOf, fileTextOf, nextStep, partsThatDiffer, printOf, type SyncBase } from '../../utils/fileSync';
import { opened } from '../../utils/openedProject';
import { isOlderThan, readProjectFile } from '../../utils/projectImport';

/** How often the file is looked at, and how long typing has to pause before it is saved. */
const LOOK_EVERY_MS = 1500;
const SAVE_AFTER_MS = 600;

/**
 * `waiting`: the browser asks again for the permission on each visit. `conflict`: both sides changed. `older`: the file went
 * back in time (Git changed the branch), and the project belongs to a group. `unreadable`: someone is in the middle of writing,
 * or left the JSON broken. In all of them, and in the two others, nothing is written over the file.
 */
export type LinkStatus = 'saved' | 'waiting' | 'conflict' | 'older' | 'unreadable' | 'missing' | 'failed';
export type Side = 'here' | 'file';

export interface LinkView {
  path: string;
  status: LinkStatus;
  savedAt?: number;
}

/**
 * What the file brought to the screen, with the project of before, to go back. The AI often writes more than once: while the
 * notice is open, `before` stays the one of the first time.
 */
export interface FileNews {
  projectId: string;
  acronym: string;
  parts: string[];
  before: Project;
  after: Project;
  /** Someone worked on the screen between one writing and the next. */
  isEdited: boolean;
}

interface LiveLink extends RememberedLink {
  view: LinkView;
  /** What both were when they were equal. */
  base?: SyncBase;
  isBusy?: boolean;
  file?: FileSnapshot;
  /** The print of each side only changes with the project or the text it came from. */
  prints: Partial<{ project: Project; here: string; text: string; there: string }>;
}

export const useRepositoryFiles = () => {
  const { projects, replaceProject, fileBases, rememberFileBase, collaborationProject, examplePlace } = useProject();
  const projectsRef = useRef(projects);
  const replaceRef = useRef(replaceProject);
  const basesRef = useRef(fileBases);
  const sharedIdRef = useRef(collaborationProject?.id);
  // Before anything else reads them: a late copy of the projects would be written over the file.
  useLayoutEffect(() => {
    projectsRef.current = projects;
    replaceRef.current = replaceProject;
    basesRef.current = fileBases;
    sharedIdRef.current = collaborationProject?.id;
  });

  const links = useRef(new Map<string, LiveLink>());
  const [views, setViews] = useState<Record<string, LinkView>>({});
  const [news, setNews] = useState<FileNews | null>(null);

  /** A writing may end after the student turned the link off: from then on it says nothing. */
  const isLive = (link: LiveLink): boolean => links.current.get(link.projectId) === link;

  const show = useCallback((link: LiveLink, change: Partial<LinkView>) => {
    if (!isLive(link)) return;
    const isSame = Object.entries(change).every(([key, value]) => link.view[key as keyof LinkView] === value);
    if (isSame) return;
    link.view = { ...link.view, ...change };
    setViews(current => ({ ...current, [link.projectId]: link.view }));
  }, []);

  const unlink = useCallback((projectId: string) => {
    links.current.delete(projectId);
    setViews(({ [projectId]: _gone, ...others }) => others);
    rememberFileBase(projectId, undefined);
    void forgetLink(projectId);
  }, [rememberFileBase]);

  /** `choice` answers a conflict, or says which side stays when the two are linked for the first time. */
  const sync = useCallback(
    async (projectId: string, choice?: Side) => {
      const link = links.current.get(projectId);
      if (!link || link.isBusy || link.view.status === 'waiting' || (link.view.status === 'conflict' && !choice)) return;
      link.isBusy = true;
      try {
        const file = await readFileAt(link.root, link.path, link.file);
        if (!isLive(link)) return;
        const project = projectsRef.current.find(({ id }) => id === projectId);
        if (!project) return unlink(projectId);
        const { prints } = link;
        if (prints.project !== project) Object.assign(prints, { project, here: printOf(contentOf(project)) });

        const agree = (base: SyncBase) => {
          if (!isLive(link)) return;
          link.base = base;
          show(link, { status: 'saved', savedAt: Date.now() });
          rememberFileBase(projectId, base);
        };
        const write = async () => {
          const text = fileTextOf(project, file?.text);
          const written = await writeFileAt(link.root, link.path, text, file);
          // Someone wrote first: the next look finds that both changed
          if (!written) return;
          link.file = written;
          // The print of what went from here, and not of what is there: another writing right after it is still news
          agree({ here: prints.here!, file: printOf(text) });
        };

        if (choice === 'here') return await write();
        if (!file) return show(link, { status: 'missing' });
        link.file = file;
        if (prints.text !== file.text) Object.assign(prints, { text: file.text, there: printOf(file.text) });
        const now: SyncBase = { here: prints.here!, file: prints.there! };
        if (link.base && now.here === link.base.here && now.file === link.base.file) return show(link, { status: 'saved' });

        const incoming = readProjectFile(file.text);
        if (!incoming) return show(link, { status: 'unreadable' });
        const step = nextStep(link.base, now, contentOf(opened({ ...incoming, id: projectId })) === contentOf(project));
        if (step === 'agree') return agree(now);
        if (choice !== 'file' && step === 'write') return await write();
        if (choice !== 'file' && step === 'ask') return show(link, { status: 'conflict' });
        // An edited file keeps its date. An older one is Git bringing another version, and here it would go to the whole group
        if (choice !== 'file' && sharedIdRef.current === projectId && isOlderThan(incoming, project)) return show(link, { status: 'older' });

        const kept = replaceRef.current(projectId, incoming);
        projectsRef.current = projectsRef.current.map(other => (other.id === projectId ? kept : other));
        Object.assign(prints, { project: kept, here: printOf(contentOf(kept)) });
        agree({ here: prints.here!, file: now.file });
        setNews(current => {
          const open = current?.projectId === projectId ? current : undefined;
          const before = open?.before ?? project;
          const parts = partsThatDiffer(before, kept);
          if (parts.length === 0) return open ? null : current;
          return { projectId, acronym: kept.acronym, parts, before, after: kept, isEdited: !!open && (open.isEdited || open.after !== project) };
        });
      } catch (error) {
        // The permission may be taken back while the page is open
        if (await canUse(link.root).catch(() => false)) {
          if (link.view.status !== 'failed') console.error('Falha ao sincronizar com o arquivo do repositório:', error);
          show(link, { status: 'failed' });
        } else show(link, { status: 'waiting' });
      } finally {
        link.isBusy = false;
      }
    },
    [show, unlink, rememberFileBase]
  );

  const start = useCallback(({ projectId, root, path }: RememberedLink, status: LinkStatus, base?: SyncBase) => {
    const view: LinkView = { path: path.join('/'), status };
    links.current.set(projectId, { projectId, root, path, base, view, prints: {} });
    setViews(current => ({ ...current, [projectId]: view }));
  }, []);

  /** From now on, both are kept equal. Without a choice, the two are already the same. */
  const connect = useCallback(
    async (project: Project, root: FileSystemDirectoryHandle, path: string[], choice?: Side) => {
      const link = { projectId: project.id, root, path };
      // Two projects in one file would take turns erasing each other
      for (const other of [...links.current.values()]) if (other.projectId !== project.id && (await isSameFile(other, link))) unlink(other.projectId);
      projectsRef.current = [project, ...projectsRef.current.filter(({ id }) => id !== project.id)];
      start(link, 'saved');
      void rememberLink(link);
      await sync(project.id, choice);
    },
    [start, sync, unlink]
  );

  /** Right after a click, or the browser does not show the question. */
  const reconnect = useCallback(
    async (projectId: string) => {
      const link = links.current.get(projectId);
      if (!link || !(await canUse(link.root, true))) return;
      show(link, { status: 'saved' });
      await sync(projectId);
    },
    [show, sync]
  );

  const undoNews = useCallback(() => {
    if (!news) return;
    const isEdited = news.isEdited || projectsRef.current.find(({ id }) => id === news.projectId) !== news.after;
    if (isEdited && !confirm('O projeto também mudou aqui na tela depois do que veio do arquivo.\n\nOK: volta ao que era antes, e o que foi feito na tela depois disso também se perde.\nCancelar: deixa como está.')) return;
    replaceRef.current(news.projectId, news.before);
    setNews(null);
  }, [news]);

  // The links of the last visits. In the example none of their projects is here, and they would all be forgotten
  useEffect(() => {
    if (examplePlace) return;
    let isGone = false;
    const load = async () => {
      for (const link of await rememberedLinks()) {
        const isGranted = await canUse(link.root).catch(() => false);
        if (isGone) return;
        if (links.current.has(link.projectId)) continue;
        if (!projectsRef.current.some(({ id }) => id === link.projectId)) void forgetLink(link.projectId);
        else start(link, isGranted ? 'saved' : 'waiting', basesRef.current[link.projectId]);
      }
    };
    load().catch(error => console.error('Falha ao abrir as pastas da última visita:', error));
    return () => {
      isGone = true;
    };
  }, [start, examplePlace]);

  useEffect(() => {
    const lookAtAll = () => links.current.forEach((_link, projectId) => void sync(projectId));
    const timer = setInterval(lookAtAll, LOOK_EVERY_MS);
    window.addEventListener('focus', lookAtAll);
    // Leaving the page: what was just typed goes to the file
    document.addEventListener('visibilitychange', lookAtAll);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', lookAtAll);
      document.removeEventListener('visibilitychange', lookAtAll);
    };
  }, [sync]);

  useEffect(() => {
    const timer = setTimeout(() => links.current.forEach((_link, projectId) => void sync(projectId)), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [projects, sync]);

  return { views, news, clearNews: () => setNews(null), undoNews, connect, reconnect, resolve: sync, unlink };
};
