import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import type { Project, RequirementsDocument, UseCase, DiagramData, ObjectDiagramData, ScheduleTask, ProjectResource, DomainConcept, DomainModel, SystemDescription } from '../types/project';
import { sampleProject } from '../data/sampleProject';
import { EMPTY_DOMAIN_MODEL, followConceptTerms, followContextNames } from '../utils/domainModel';
import { withLastUseCaseNumber } from '../utils/acceptanceCriteria';
import { followConceptNames, followUseCases, renumberRequirements } from '../utils/requirementPlan';

import { createRoom, enterRoom, openRoom } from '../services/supabaseClient';
import { EMPTY_CONCEPTUAL_MODEL } from '../utils/conceptualModel';
import { EMPTY_SYSTEM_DESCRIPTION } from '../utils/systemDescription';
import { withScheduledDates } from '../services/scheduleEngine';
import { opened, renumberScheduleTasks } from '../utils/openedProject';
import { contentOf, type SyncBase } from '../utils/fileSync';
import { RoomSync, type RoomState, type RoomVersion } from '../utils/roomSync';
import { copyBeforeRoom, copyOfGroup, projectOfRoom, withJoinedProject, workPrintOf, type SharedRoom } from '../utils/sharedRoom';
import { readStored, storedText, type Agreed } from '../utils/storedProjects';
import { readExampleLink, type ExamplePlace } from '../utils/exampleLink';

export type ActiveView =
  | 'projects'
  | 'system-description'
  | 'domain-concepts'
  | 'requirements'
  | 'domain-model'
  | 'usecases'
  | 'uc-diagram'
  | 'conceptual-model'
  | 'class-diagram'
  | 'database-model'
  | 'schedule';

/**
 * A new value, or a function of the current one. Fields that save after a pause need the function: a
 * colleague's snapshot may have replaced the value they were drawn from. Returning it as it came writes nothing.
 */
type Change<T> = T | ((current: T) => T);

interface ProjectContextType {
  projects: Project[];
  activeProjectId: string | null;
  activeProject: Project | null;
  currentView: ActiveView;
  darkMode: boolean;
  /** The page came from a link of the example (see `exampleLink`): only the example is open, and nothing is kept. */
  examplePlace: ExamplePlace | null;
  
  // Collaboration state
  collaborationCode: string | null;
  /** The project the room shares. The other ones stay out of it, even when they are open. */
  collaborationProject: Project | null;
  activeUsers: string[];
  /** Whether the group already has what is on this screen. The reason comes with 'refused'. */
  roomState: { state: RoomState; reason?: string };
  /** The name of the copy with what the group had in the places that were also changed here, without network. */
  groupCopy: string | null;
  clearGroupCopy: () => void;
  /** Throws, with the reason, when the room could not be created. */
  startCollaboration: (code: string) => Promise<void>;
  /** Null when there is no such room. `keptCopy` is the name of the copy with what was done here, outside the room. */
  joinCollaboration: (code: string) => Promise<{ keptCopy?: string } | null>;
  /** False when the person chose to stay, because the last changes did not reach the group. */
  leaveCollaboration: () => Promise<boolean>;

  setCurrentView: (view: ActiveView) => void;
  setDarkMode: (dark: boolean) => void;
  setActiveProjectId: (id: string | null) => void;
  createProject: (projectData: Partial<Project>) => Project;
  updateProject: (id: string, projectData: Partial<Project>) => void;
  /** The project of the room only goes when the group has the last change. */
  deleteProject: (id: string) => Promise<void>;
  loadSampleProject: () => void;
  exportProjectJSON: () => void;
  /** Adds the project of a file, or puts it in the place of the one with the given id. */
  /** Returns the project as it was kept, and so does `replaceProject`. */
  importProject: (project: Project, replacedId?: string) => Project;
  /** For the file of the repository: another project may be open while its file changes. */
  replaceProject: (id: string, project: Project) => Project;
  /** What the project and its file were the last time they were equal. Undefined forgets it. */
  fileBases: Record<string, SyncBase>;
  rememberFileBase: (id: string, base: SyncBase | undefined) => void;
  /** The browser has no more room: what changes here is not kept for the next visit. */
  isStorageFull: boolean;

  // Partial updates for active project
  /** The change receives an empty description when the project has none, and returning it as it came writes nothing. */
  updateSystemDescription: (change: (current: SystemDescription) => SystemDescription) => void;
  updateDomainConcepts: (change: Change<DomainConcept[] | undefined>) => void;
  /** The change receives an empty model when the project has none, and returning it as it came writes nothing. */
  updateDomainModel: (change: (current: DomainModel) => DomainModel) => void;
  /** For a change that writes in several parts at once, already consistent (see `contextSteps`). Returning the project as it came writes nothing. */
  changeProject: (change: (current: Project) => Project) => void;
  updateRequirementsDoc: (change: Change<RequirementsDocument>) => void;
  updateUseCases: (change: Change<UseCase[]>) => void;
  updateUseCaseDiagram: (change: Change<DiagramData>) => void;
  updateConceptualModel: (change: Change<DiagramData>) => void;
  updateClassDiagram: (change: Change<DiagramData>) => void;
  updateObjectDiagram: (change: Change<ObjectDiagramData | undefined>) => void;
  updateScheduleTasks: (change: Change<ScheduleTask[]>) => void;
  updateResources: (resources: ProjectResource[]) => void;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

const STORAGE_KEY_PROJECTS = 'iacase_projects_v4';
const STORAGE_KEY_ACTIVE = 'iacase_active_id_v4';
const STORAGE_KEY_THEME = 'iacase_theme_v4';

/** One for the whole visit: leaving the example loads the page again, without it in the address. */
const examplePlace = readExampleLink(window.location.search);

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [stored] = useState(() => {
    if (examplePlace) return { projects: [opened(sampleProject)], agreed: {} };
    try {
      const { projects, agreed } = readStored(localStorage.getItem(STORAGE_KEY_PROJECTS));
      return { projects: projects?.map(opened) ?? [sampleProject], agreed };
    } catch (e) {
      console.error('Failed to load projects from storage:', e);
      return { projects: [sampleProject], agreed: {} };
    }
  });
  const [projects, setProjects] = useState<Project[]>(stored.projects);
  const [agreed, setAgreed] = useState<Agreed>(stored.agreed);
  const [isStorageFull, setIsStorageFull] = useState(false);
  // For what comes after an answer of the network, when the projects of the render are already old. In a layout effect, so
  // that they are right as soon as `flushSync` returns
  const projectsRef = React.useRef(projects);
  const agreedRef = React.useRef(agreed);
  useLayoutEffect(() => {
    projectsRef.current = projects;
    agreedRef.current = agreed;
  }, [projects, agreed]);

  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(() => {
    if (examplePlace) return sampleProject.id;
    const savedId = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (savedId && projects.some(p => p.id === savedId)) return savedId;
    return projects[0]?.id || null;
  });

  // Ensure activeProjectId is never null if projects exist
  useEffect(() => {
    if (!activeProjectId && projects.length > 0) {
      setActiveProjectIdState(projects[0].id);
    }
  }, [activeProjectId, projects]);

  const [currentView, setCurrentView] = useState<ActiveView>(examplePlace?.view ?? 'projects');
  const [darkMode, setDarkModeState] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
  });

  // Save to LocalStorage
  useEffect(() => {
    if (examplePlace) return;
    try {
      localStorage.setItem(STORAGE_KEY_PROJECTS, storedText(projects, agreed));
      setIsStorageFull(false);
    } catch (e) {
      console.error('Failed to save projects:', e);
      setIsStorageFull(true);
    }
  }, [projects, agreed]);

  const rememberFileBase = useCallback((id: string, base: SyncBase | undefined) => {
    setAgreed(current => ({ ...current, [id]: { ...current[id], file: base } }));
  }, []);
  const rememberRoomWork = (project: Project) => {
    const room = workPrintOf(project);
    setAgreed(current => ({ ...current, [project.id]: { ...current[project.id], room } }));
  };
  const fileBases = useMemo(() => Object.fromEntries(Object.entries(agreed).flatMap(([id, { file }]) => (file ? [[id, file]] : []))), [agreed]);

  useEffect(() => {
    if (examplePlace) return;
    if (activeProjectId) {
      localStorage.setItem(STORAGE_KEY_ACTIVE, activeProjectId);
    } else {
      localStorage.removeItem(STORAGE_KEY_ACTIVE);
    }
  }, [activeProjectId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_THEME, darkMode ? 'dark' : 'light');
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  /* ---------------- the room of the group: see RoomSync ---------------- */

  const [room, setRoom] = useState<(SharedRoom & { start: RoomVersion }) | null>(null);
  const [activeUsers, setActiveUsers] = useState<string[]>([]);
  const [roomState, setRoomState] = useState<{ state: RoomState; reason?: string }>({ state: 'saved' });
  const [groupCopy, setGroupCopy] = useState<string | null>(null);
  const syncRef = React.useRef<RoomSync | null>(null);

  // Presence key must survive re-subscriptions, otherwise every reconnection
  // registers a brand new "student" in the room.
  const collaboratorNameRef = React.useRef<string>(`Aluno-${Math.floor(1000 + Math.random() * 9000)}`);

  useEffect(() => {
    if (!room) return;
    const line = enterRoom(room.code, collaboratorNameRef.current, () => syncRef.current?.news(), setActiveUsers);
    const sync = new RoomSync(line, room.start, {
      current: () => projectOfRoom(projectsRef.current, room),
      // Now, and not in the next render: the next thing the sync does is to compare the screen with the room
      receive: join => flushSync(() => setProjects(prev => withJoinedProject(prev, room, join))),
      show: (state, reason) => setRoomState(shown => (shown.state === state && shown.reason === reason ? shown : { state, reason })),
      keepCopy: theirs => {
        const copy = copyOfGroup(theirs);
        setProjects(prev => [...prev, copy]);
        setGroupCopy(copy.name);
      },
      agree: rememberRoomWork
    });
    syncRef.current = sync;
    return () => {
      sync.stop();
      line.leave();
      if (syncRef.current === sync) syncRef.current = null;
    };
  }, [room]);

  useEffect(() => {
    syncRef.current?.changed();
  }, [projects]);

  const changeRoom = (next: (SharedRoom & { start: RoomVersion }) | null) => {
    setRoom(next);
    setRoomState({ state: 'saved' });
    setActiveUsers([]);
  };

  const startCollaboration = async (code: string): Promise<void> => {
    if (!activeProject) return;
    const start = await createRoom(code, activeProject);
    changeRoom({ code, projectId: activeProject.id, start });
    rememberRoomWork(activeProject);
  };

  const joinCollaboration = async (code: string): Promise<{ keptCopy?: string } | null> => {
    const start = await openRoom(code);
    if (!start) return null;
    const remote = start.project;
    // Reloading the page leaves the room, and the work goes on alone: the version of the group cannot erase it
    const mine = projectsRef.current.find(p => p.id === remote.id);
    const copy = mine && copyBeforeRoom(mine, remote, agreedRef.current[remote.id]?.room);
    setProjects(prev => [remote, ...(copy ? [copy] : []), ...prev.filter(p => p.id !== remote.id)]);
    setActiveProjectIdState(remote.id);
    changeRoom({ code, projectId: remote.id, start });
    rememberRoomWork(remote);
    return { keptCopy: copy?.name };
  };

  const leaveRoom = async (choices: string): Promise<boolean> => {
    const isSent = (await syncRef.current?.finish()) ?? true;
    if (!isSent && !confirm(`O que você mudou por último ainda não chegou ao grupo.\n\n${choices}`)) return false;
    changeRoom(null);
    return true;
  };
  const leaveCollaboration = () => leaveRoom('OK: sai assim mesmo. O projeto continua neste navegador.\nCancelar: fica na sala, e o IACASE continua tentando.');

  const activeProject = projects.find(p => p.id === activeProjectId) || null;

  const setDarkMode = (dark: boolean) => {
    setDarkModeState(dark);
  };

  const setActiveProjectId = (id: string | null) => {
    setActiveProjectIdState(id);
  };

  const createProject = (projectData: Partial<Project>): Project => {
    const newProj: Project = {
      id: `proj-${Date.now()}`,
      acronym: projectData.acronym || 'PROJ',
      name: projectData.name || 'Novo Projeto CASE',
      description: projectData.description || '',
      client: projectData.client || '',
      responsible: projectData.responsible || '',
      team: projectData.team || [],
      // A new project starts with no resources: the seeded people belong to the
      // sample project only and must not leak into user-created projects.
      resources: projectData.resources || [],
      startDate: projectData.startDate || new Date().toISOString().slice(0, 10),
      endDate: projectData.endDate || new Date().toISOString().slice(0, 10),
      status: projectData.status || 'Planning',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),

      domainConcepts: projectData.domainConcepts || [],
      requirementsDoc: {
        generalVision: '',
        clientDescription: '',
        userDescription: '',
        functionalCategories: [
          {
            id: `cat-01-${Date.now()}`,
            name: 'Manutenção de Cadastros',
            description: 'Requisitos para cadastramento, alteração, remoção e consulta das entidades do sistema.',
            requirements: []
          },
          {
            id: `cat-02-${Date.now()}`,
            name: 'Processos de Negócio',
            description: 'Requisitos operacionais para execução dos processos de negócio.',
            requirements: []
          },
          {
            id: `cat-03-${Date.now()}`,
            name: 'Relatórios',
            description: 'Requisitos para geração de relatórios gerenciais e estatísticos.',
            requirements: []
          }
        ],
        supplementaryRequirements: []
      },
      useCases: [],
      useCaseDiagram: { nodes: [], edges: [] },
      conceptualModel: EMPTY_CONCEPTUAL_MODEL,
      classDiagram: { nodes: [], edges: [] },
      scheduleTasks: []
    };

    setProjects(prev => [newProj, ...prev]);
    setActiveProjectIdState(newProj.id);
    setCurrentView('system-description');
    return newProj;
  };

  const updateProject = (id: string, projectData: Partial<Project>) => {
    setProjects(prev =>
      prev.map(p => {
        if (p.id !== id) return p;
        const changed = { ...p, ...projectData, updatedAt: new Date().toISOString() };
        return changed.hoursPerWeek !== p.hoursPerWeek || changed.startDate !== p.startDate ? withScheduledDates(changed) : changed;
      })
    );
  };

  const deleteProject = async (id: string): Promise<void> => {
    // The group keeps the project: who deleted it only leaves the room.
    if (id === room?.projectId && !(await leaveRoom('OK: exclui assim mesmo, e essa mudança se perde.\nCancelar: não exclui, e o IACASE continua tentando.'))) return;
    const nextId = projectsRef.current.find(p => p.id !== id)?.id ?? null;
    setProjects(prev => prev.filter(p => p.id !== id));
    setActiveProjectIdState(current => (current === id ? nextId : current));
    if (!nextId) setCurrentView('projects');
  };

  /** The example is a project like the others: what was changed in it only leaves when the person says so. */
  const loadSampleProject = () => {
    const existing = projects.find(p => p.id === sampleProject.id);
    if (!existing) {
      setProjects(prev => [opened(sampleProject), ...prev]);
    } else if (contentOf(opened(existing)) !== contentOf(opened(sampleProject)) && confirm(existing.id === room?.projectId
      ? 'O exemplo da biblioteca é o projeto da sala. Quer voltar ao original?\n\nOK: volta ao original para todo o grupo, e o que vocês mudaram nele se perde.\nCancelar: abre o exemplo como o grupo deixou.'
      : 'Você mudou o exemplo da biblioteca. Quer voltar ao original?\n\nOK: volta ao original, e o que você mudou nele se perde.\nCancelar: abre o exemplo como você deixou.')) {
      setProjects(prev => prev.map(p => (p === existing ? { ...opened(sampleProject), updatedAt: new Date().toISOString() } : p)));
    }
    setActiveProjectIdState(sampleProject.id);
    setCurrentView('system-description');
  };

  const exportProjectJSON = () => {
    if (!activeProject) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(activeProject, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    // Same name every time (BIB-Projeto.json): the student saves it over the previous one in docs/case,
    // and the repository generates the specs from that file.
    const acronym = (activeProject.acronym || 'PROJ').trim().replace(/[^\p{L}\p{N}-]+/gu, '-');
    downloadAnchor.setAttribute('download', `${acronym}-Projeto.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const replaceProject = (id: string, project: Project): Project => {
    // The date is the one of the last change, and not of now, because it tells which copy is newer.
    const kept = opened({ ...project, id, updatedAt: project.updatedAt || new Date().toISOString() });
    setProjects(prev => (prev.some(p => p.id === id) ? prev.map(p => (p.id === id ? kept : p)) : [kept, ...prev]));
    return kept;
  };

  const importProject = (project: Project, replacedId?: string): Project => {
    // The replaced project keeps its id: whoever is in a live session with it stays on the same project.
    // A new one keeps the id of the file, which is the same for the whole group: with it, the room finds the project of each one.
    const isTaken = project.id === sampleProject.id || projects.some(p => p.id === project.id);
    const imported = replaceProject(replacedId ?? (isTaken ? `proj-imp-${Date.now()}` : project.id), project);
    setActiveProjectIdState(imported.id);
    return imported;
  };

  // Helper update actions for active project
  const changeActiveProject = <K extends 'useCaseDiagram' | 'conceptualModel' | 'classDiagram' | 'objectDiagram'>(key: K, change: Change<Project[K]>) => {
    if (!activeProjectId) return;
    if (typeof change !== 'function') {
      updateProject(activeProjectId, { [key]: change });
      return;
    }
    setProjects(prev => {
      const project = prev.find(p => p.id === activeProjectId);
      const changed = project && change(project[key]);
      // The target may have been deleted by a colleague: nothing changed here, so nothing is pushed.
      if (!project || changed === project[key]) return prev;
      return prev.map(p => (p === project ? { ...p, [key]: changed, updatedAt: new Date().toISOString() } : p));
    });
  };

  /**
   * For the parts other parts point to. The links are updated here, and not in the screens, so that no way of
   * changing one of them (editing, deleting, renumbering) leaves the others pointing to the wrong place.
   */
  const changeLinkedPart = <K extends 'domainConcepts' | 'domainModel' | 'requirementsDoc' | 'useCases'>(
    key: K,
    change: Change<Project[K]>,
    follow: (project: Project, changed: Project[K]) => Partial<Project>
  ) => {
    if (!activeProjectId) return;
    setProjects(prev => {
      const project = prev.find(p => p.id === activeProjectId);
      const changed = project && (typeof change === 'function' ? change(project[key]) : change);
      // The target may have been deleted by a colleague: nothing changed here, so nothing is pushed.
      if (!project || !changed || changed === project[key]) return prev;
      const updatedAt = new Date().toISOString();
      return prev.map(p => (p === project ? { ...p, [key]: changed, ...follow(p, changed), updatedAt } : p));
    });
  };

  const changeProject = (change: (current: Project) => Project) =>
    setProjects(prev => {
      const project = prev.find(p => p.id === activeProjectId);
      const changed = project && change(project);
      if (!project || !changed || changed === project) return prev;
      return prev.map(p => (p === project ? { ...changed, updatedAt: new Date().toISOString() } : p));
    });

  const updateSystemDescription = (change: (current: SystemDescription) => SystemDescription) =>
    changeProject(project => {
      const current = project.systemDescription ?? EMPTY_SYSTEM_DESCRIPTION;
      const changed = change(current);
      return changed === current ? project : { ...project, systemDescription: changed };
    });

  const updateDomainConcepts = (change: Change<DomainConcept[] | undefined>) =>
    changeLinkedPart('domainConcepts', change, (project, concepts) => ({
      requirementsDoc: followConceptNames(project.requirementsDoc, project.domainConcepts, concepts),
      domainModel: followConceptTerms(project.domainModel, project.domainConcepts, concepts)
    }));

  const updateDomainModel = (change: (current: DomainModel) => DomainModel) =>
    changeLinkedPart(
      'domainModel',
      current => {
        const changed = change(current ?? EMPTY_DOMAIN_MODEL);
        return changed === EMPTY_DOMAIN_MODEL ? current : changed;
      },
      (project, model) => (model ? followContextNames(project, model) : {})
    );

  const updateRequirementsDoc = (change: Change<RequirementsDocument>) =>
    changeLinkedPart('requirementsDoc', change, (project, doc) => renumberRequirements(project, doc));

  const updateUseCases = (change: Change<UseCase[]>) =>
    changeLinkedPart('useCases', change, (project, useCases) => ({
      scheduleTasks: followUseCases(project.scheduleTasks, project.useCases, useCases),
      ...withLastUseCaseNumber(project.lastUseCaseNumber, project.useCases, useCases)
    }));

  const updateUseCaseDiagram = (change: Change<DiagramData>) => changeActiveProject('useCaseDiagram', change);

  const updateConceptualModel = (change: Change<DiagramData>) => changeActiveProject('conceptualModel', change);

  const updateClassDiagram = (change: Change<DiagramData>) => changeActiveProject('classDiagram', change);

  const updateObjectDiagram = (change: Change<ObjectDiagramData | undefined>) => changeActiveProject('objectDiagram', change);

  const updateScheduleTasks = (change: Change<ScheduleTask[]>) =>
    changeProject(project => {
      const current = project.scheduleTasks || [];
      const changed = typeof change === 'function' ? change(current) : change;
      return changed === current ? project : { ...project, scheduleTasks: renumberScheduleTasks(changed) };
    });

  const updateResources = (resources: ProjectResource[]) => {
    if (!activeProjectId) return;
    updateProject(activeProjectId, { resources });
  };

  return (
    <ProjectContext.Provider
      value={{
        projects,
        activeProjectId,
        activeProject,
        currentView,
        darkMode,
        examplePlace,
        collaborationCode: room?.code ?? null,
        collaborationProject: projectOfRoom(projects, room) ?? null,
        activeUsers,
        roomState,
        groupCopy,
        clearGroupCopy: () => setGroupCopy(null),
        startCollaboration,
        joinCollaboration,
        leaveCollaboration,
        setCurrentView,
        setDarkMode,
        setActiveProjectId,
        createProject,
        updateProject,
        deleteProject,
        loadSampleProject,
        exportProjectJSON,
        importProject,
        replaceProject,
        fileBases,
        rememberFileBase,
        isStorageFull,
        updateSystemDescription,
        updateDomainConcepts,
        updateDomainModel,
        changeProject,
        updateRequirementsDoc,
        updateUseCases,
        updateUseCaseDiagram,
        updateConceptualModel,
        updateClassDiagram,
        updateObjectDiagram,
        updateScheduleTasks,
        updateResources
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export const useProject = () => {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error('useProject must be used within a ProjectProvider');
  }
  return context;
};
