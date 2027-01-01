import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useProject } from '../../context/ProjectContext';
import type {
  ScheduleTask,
  TaskPriority,
  TaskStatus,
  ProjectResource,
  TaskDependency,
  DependencyType,
  TaskConstraintType,
  RequirementsDocument
} from '../../types/project';
import {
  CONSTRAINT_LABEL,
  DEPENDENCY_HINT,
  DEPENDENCY_LABEL,
  DEPENDENCY_TYPES,
  HOURS_PER_DAY,
  computeSchedule,
  durationDaysFromHours,
  formatHours,
  removeScheduleTask,
  hoursBetween,
  hoursPerDayOf,
  hoursPerWeekOf,
  formatDependencyLabel,
  formatLocalDate,
  normalizeScheduleTasks,
  parseLocalDate,
  rescheduleTasks,
  sameTask,
  snapToWorkingDay,
  todayLocalDate,
  wouldCreateCycle
} from '../../services/scheduleEngine';
import type { ScheduledTask, ScheduleResult } from '../../services/scheduleEngine';
import { listOf } from '../../utils/businessRules';
import { splitNames } from '../../utils/nameList';
import { documentationTasksOf, hoursOfEach, lastDocumentationTask, waitForDocuments } from '../../utils/documentationTasks';
import { addPlannedTasks, linkTaskToRequirement, planTasks, requirementIdsOfTask } from '../../utils/requirementPlan';
import { effortOf, unassignedNote } from '../../utils/taskAssignment';
import { postponeRequirements } from '../../utils/requirementsUtils';
import { BufferedTextInput } from '../common/BufferedTextInput';
import { RequirementPicker } from '../common/RequirementPicker';
import { SlicePlanDialog } from '../common/SlicePlanDialog';
import {
  CalendarDays,
  Plus,
  Trash2,
  Edit2,
  DollarSign,
  Clock,
  Users,
  Sparkles,
  PieChart,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Columns,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Link2,
  Zap,
  Scale,
  X,
  Maximize2,
  Minimize2,
  Table2,
  ChartGantt,
  Columns2
} from 'lucide-react';

/* ------------------------------------------------------------------ *
 * Gantt geometry (table rows and chart rows must stay aligned)
 * ------------------------------------------------------------------ */
const DAY_WIDTH = 32;
const ROW_HEIGHT = 48;
const HEADER_HEIGHT = 42;
const MIN_TIMELINE_DAYS = 30;

// Abbreviates a full name for the compact columns (e.g. "Thiago Mesquita" -> "Thiago M.")
const formatAbbreviatedName = (fullName: string): string => {
  if (!fullName) return '';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  const firstName = parts[0];
  const lastAbbr = parts.slice(1).map(p => p[0].toUpperCase() + '.').join(' ');
  return `${firstName} ${lastAbbr}`;
};

const formatTaskIdNumber = (id: string): string => {
  const digits = id.replace(/\D+/g, '');
  return digits ? String(parseInt(digits, 10)) : id;
};

/** Not a person: the choice of a task that two or more do together. */
const SEVERAL = 'several';

const emptyLink = (taskId: string): TaskDependency => ({ taskId, type: 'FS', lagDays: 0 });

type ColumnKey =
  | 'order'
  | 'taskId'
  | 'taskName'
  | 'iteration'
  | 'resources'
  | 'dependencies'
  | 'startDate'
  | 'endDate'
  | 'hours'
  | 'slack'
  | 'cost'
  | 'actions';

const COLUMN_MENU_WIDTH = 210;
const COLUMN_MENU_MIN_HEIGHT = 160;

// Which half of the split panel is on screen. A single pane takes the full width of the panel.
type GanttPaneMode = 'both' | 'table' | 'chart';

// Height the panel keeps when it is not expanded; below this the page scrolls instead.
const GANTT_PANEL_MIN_HEIGHT = 420;

const COLUMN_DEFS: { key: ColumnKey; label: string }[] = [
  { key: 'order', label: 'Ordem (Arrastar/Mover)' },
  { key: 'taskId', label: 'ID da Tarefa' },
  { key: 'taskName', label: 'Nome da Tarefa' },
  { key: 'iteration', label: 'Iteração' },
  { key: 'resources', label: 'Recurso(s)' },
  { key: 'dependencies', label: 'Predecessoras' },
  { key: 'startDate', label: 'Data Início' },
  { key: 'endDate', label: 'Data Término' },
  { key: 'hours', label: 'Horas' },
  { key: 'slack', label: 'Folga (dias)' },
  { key: 'cost', label: 'Custo Est.' },
  { key: 'actions', label: 'Ações' }
];

export const ScheduleView: React.FC = () => {
  const { activeProject, updateProject, updateRequirementsDoc, updateScheduleTasks, updateResources } = useProject();

  const tasks = useMemo(() => activeProject?.scheduleTasks || [], [activeProject]);
  const resources = useMemo(() => activeProject?.resources || [], [activeProject]);

  const [activeTab, setActiveTab] = useState<'gantt' | 'resources' | 'report' | 'allocation'>('gantt');

  // Resource leveling is a separate step, exactly like MS Project's "Level Resources".
  const [levelResources, setLevelResources] = useState(true);
  const [showCriticalPath, setShowCriticalPath] = useState(true);

  // Columns off by default are still reachable through the "Colunas" menu.
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    order: true,
    taskId: true,
    taskName: true,
    iteration: false,
    resources: true,
    dependencies: false,
    startDate: true,
    endDate: false,
    hours: true,
    slack: false,
    cost: true,
    actions: true
  });
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const columnBtnRef = useRef<HTMLButtonElement>(null);
  const columnMenuRef = useRef<HTMLDivElement>(null);
  const [columnMenuPos, setColumnMenuPos] = useState({ top: 0, left: 0, maxHeight: COLUMN_MENU_MIN_HEIGHT });

  // The menu is portaled to <body> with fixed positioning: anchoring it inside the panel made it
  // unreachable whenever the schedule had few rows, because the panel clips its own overflow.
  const updateColumnMenuPos = useCallback(() => {
    const rect = columnBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const top = rect.bottom + 6;
    const left = Math.max(8, Math.min(rect.right - COLUMN_MENU_WIDTH, window.innerWidth - COLUMN_MENU_WIDTH - 8));
    // Whatever vertical space is left in the viewport becomes the menu's own scroll area.
    const maxHeight = Math.max(COLUMN_MENU_MIN_HEIGHT, window.innerHeight - top - 12);
    setColumnMenuPos({ top, left, maxHeight });
  }, []);

  useEffect(() => {
    if (!showColumnMenu) return;

    updateColumnMenuPos();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (columnMenuRef.current?.contains(target) || columnBtnRef.current?.contains(target)) return;
      setShowColumnMenu(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColumnMenu(false);
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updateColumnMenuPos);
    window.addEventListener('scroll', updateColumnMenuPos, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updateColumnMenuPos);
      window.removeEventListener('scroll', updateColumnMenuPos, true);
    };
  }, [showColumnMenu, updateColumnMenuPos]);

  // Resizable divider between the task table and the Gantt chart
  const [tableWidth, setTableWidth] = useState<number>(780);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  // Panel layout: which pane is on screen, and whether the panel takes over the whole page.
  const [paneMode, setPaneMode] = useState<GanttPaneMode>('both');
  const [isPanelExpanded, setIsPanelExpanded] = useState(false);

  // Both panes scroll vertically on their own, so their scrollTop must be mirrored or a task row
  // would drift away from its own bar. Only the chart pane paints a visible vertical scrollbar.
  const tablePaneRef = useRef<HTMLDivElement>(null);
  const chartPaneRef = useRef<HTMLDivElement>(null);
  const paneScrollTopRef = useRef(0);

  const handlePaneScroll = useCallback((source: 'table' | 'chart') => {
    const from = source === 'table' ? tablePaneRef.current : chartPaneRef.current;
    const target = source === 'table' ? chartPaneRef.current : tablePaneRef.current;
    if (!from) return;
    paneScrollTopRef.current = from.scrollTop;
    if (!target) return;
    // The tolerance stops the echo: the assignment below fires the other pane's onScroll.
    if (Math.abs(target.scrollTop - from.scrollTop) < 1) return;
    target.scrollTop = from.scrollTop;
  }, []);

  // Switching panes remounts the hidden one at the top; put it back where the visible one was.
  React.useLayoutEffect(() => {
    if (tablePaneRef.current) tablePaneRef.current.scrollTop = paneScrollTopRef.current;
    if (chartPaneRef.current) chartPaneRef.current.scrollTop = paneScrollTopRef.current;
  }, [paneMode, isPanelExpanded]);

  // Esc leaves the expanded panel, unless the column menu is using it first.
  useEffect(() => {
    if (!isPanelExpanded || showColumnMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPanelExpanded(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPanelExpanded, showColumnMenu]);

  const [draggedTaskIndex, setDraggedTaskIndex] = useState<number | null>(null);
  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  /** The task as it was when its editor was opened. */
  const openedTaskRef = useRef<ScheduleTask | null>(null);
  const [editingResource, setEditingResource] = useState<ProjectResource | null>(null);

  React.useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const container = document.getElementById('gantt-split-container');
      if (container) {
        const rect = container.getBoundingClientRect();
        setTableWidth(Math.max(120, Math.min(rect.width - 150, e.clientX - rect.left)));
      }
    };
    const handleMouseUp = () => setIsResizing(false);

    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  /* ------------------------------------------------------------------ *
   * Scheduling — every date shown comes from the CPM engine
   * ------------------------------------------------------------------ */

  const hoursPerWeek = hoursPerWeekOf(activeProject || {});
  const hoursPerDay = hoursPerDayOf(activeProject || {});
  const scheduleOptions = useMemo(
    () => ({
      projectStart: activeProject?.startDate || todayLocalDate(),
      hoursPerDay,
      levelResources
    }),
    [activeProject?.startDate, hoursPerDay, levelResources]
  );

  const schedule: ScheduleResult = useMemo(
    () => computeSchedule(tasks, scheduleOptions),
    [tasks, scheduleOptions]
  );

  // Live preview of the task being edited (start/finish update while the user types)
  // A long schedule takes a while to be computed, and the typing does not wait for it.
  const previewedTask = useDeferredValue(editingTask);
  const previewSchedule: ScheduleResult = useMemo(() => {
    if (!previewedTask) return schedule;
    const exists = tasks.some(t => t.id === previewedTask.id);
    const previewTasks = exists
      ? tasks.map(t => (t.id === previewedTask.id ? previewedTask : t))
      : [...tasks, previewedTask];
    return computeSchedule(previewTasks, scheduleOptions);
  }, [previewedTask, tasks, scheduleOptions, schedule]);

  /** Normalizes and re-runs the engine, to persist the computed dates. */
  const withDates = (nextTasks: ScheduleTask[]): ScheduleTask[] => rescheduleTasks(normalizeScheduleTasks(nextTasks), scheduleOptions).tasks;
  const commitTasks = (nextTasks: ScheduleTask[]) => updateScheduleTasks(withDates(nextTasks));

  const handleMoveTask = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= tasks.length || fromIndex === toIndex) return;
    const updated = [...tasks];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    // Ids are renumbered by the provider, which also re-maps every predecessor link.
    commitTasks(updated);
  };

  const openTask = (task: ScheduleTask) => {
    openedTaskRef.current = task;
    setEditingTask(task);
  };

  const handleSaveTask = (task: ScheduleTask) => {
    const opened = openedTaskRef.current;
    const current = tasks.find(t => t.id === task.id);
    // A colleague may have renumbered the requirements since the editor was opened: links nobody touched here
    // are the ones of the schedule, not the ones of the copy being edited.
    const areLinksUntouched = opened?.id === task.id && String(requirementIdsOfTask(opened)) === String(requirementIdsOfTask(task));
    const saved =
      current && areLinksUntouched
        ? { ...task, linkedRequirementIds: current.linkedRequirementIds, linkedRequirementId: current.linkedRequirementId, linkedUseCaseId: current.linkedUseCaseId }
        : task;
    commitTasks(current ? tasks.map(t => (t.id === task.id ? saved : t)) : [...tasks, saved]);
    setEditingTask(null);
  };

  const handleDeleteTask = (id: string, name: string) => {
    if (!activeProject || !confirm(`Excluir a tarefa "${name}" do cronograma?`)) return;
    const task = tasks.find(t => t.id === id);
    const others = removeScheduleTask(tasks, id);
    commitTasks(others);

    // Without the task, the requirement would come back in the next "Gerar Tarefas"
    const kept = new Set(others.flatMap(requirementIdsOfTask));
    const all = (activeProject.requirementsDoc?.functionalCategories || []).flatMap(category => category.requirements);
    const left = all.filter(
      req => !req.postponed && task && requirementIdsOfTask(task).includes(req.id) && !kept.has(req.id)
    );
    if (left.length === 0) return;
    const names = left.map(req => `${req.id} ${req.name}`).join(', ');
    if (confirm(`${names} ${left.length > 1 ? 'ficaram' : 'ficou'} sem tarefa. Marcar como "Fica para depois"?\n\nOK: continua no documento, e esta versão sai sem ele.\nCancelar: ele volta a aparecer em Gerar Tarefas por Requisitos.`)) {
      const ids = left.map(req => req.id);
      updateRequirementsDoc(doc => postponeRequirements(doc, ids));
    }
  };

  const changeTask = (id: string, patch: Partial<ScheduleTask>) => commitTasks(tasks.map(t => (t.id === id ? { ...t, ...patch } : t)));

  /** The task whose hours are being typed, as it was when the field got the focus. */
  const hoursTaskRef = useRef<ScheduleTask | null>(null);
  const handleTaskHours = (shown: ScheduleTask, text: string): boolean => {
    const opened = hoursTaskRef.current ?? shown;
    const hours = Math.round(Number(text));
    if (!(hours > 0)) return false;
    updateScheduleTasks(current => {
      const target = sameTask(current, opened);
      return !target || target.durationHours === hours ? current : withDates(current.map(t => (t === target ? { ...t, durationHours: hours } : t)));
    });
    return sameTask([shown], opened) === shown && hours !== shown.durationHours;
  };

  const handleHoursPerWeek = (text: string): boolean => {
    const hours = Number(text.replace(',', '.'));
    if (!activeProject || !(hours > 0) || hours === hoursPerWeek) return false;
    updateProject(activeProject.id, { hoursPerWeek: hours });
    return true;
  };

  const handleSaveResource = (res: ProjectResource) => {
    const exists = resources.some(r => r.id === res.id);
    // Several people typed at once share the role and the rate
    const names = splitNames(res.name);
    const added = names.length > 1 ? names.map((name, index) => ({ ...res, id: `${res.id}-${index}`, name })) : [res];
    updateResources(exists ? resources.map(r => (r.id === res.id ? res : r)) : [...resources, ...added]);
    setEditingResource(null);
  };

  const handleDeleteResource = (id: string, name: string) => {
    if (confirm(`Excluir o recurso "${name}"?`)) {
      updateResources(resources.filter(r => r.id !== id));
    }
  };

  /* ------------------------------------------------------------------ *
   * Timeline (covers the whole schedule, never a fixed 30-day window)
   * ------------------------------------------------------------------ */

  const timelineStart = schedule.projectStart;
  const timelineDays = useMemo(() => {
    const start = parseLocalDate(timelineStart);
    const finish = parseLocalDate(schedule.projectFinish);
    const span = Math.round((finish.getTime() - start.getTime()) / 86400000) + 3;
    const total = Math.max(MIN_TIMELINE_DAYS, span);
    return Array.from({ length: total }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [timelineStart, schedule.projectFinish]);

  const dayOffset = (dateStr: string): number => {
    const diff = parseLocalDate(dateStr).getTime() - parseLocalDate(timelineStart).getTime();
    return Math.round(diff / 86400000);
  };

  const todayOffset = dayOffset(todayLocalDate());
  const chartWidth = timelineDays.length * DAY_WIDTH;

  /* ------------------------------------------------------------------ *
   * Costs
   * ------------------------------------------------------------------ */

  const calculateTaskCost = (task: ScheduleTask): number => {
    const assignedRes = resources.filter(r => task.assignedResourceIds?.includes(r.id));
    if (assignedRes.length === 0) return 0;
    const combinedRate = assignedRes.reduce((acc, r) => acc + r.hourlyRate, 0);
    return combinedRate * (task.durationHours || HOURS_PER_DAY);
  };

  const totalProjectHours = tasks.reduce((acc, t) => acc + effortOf(t, resources), 0);
  const totalProjectCost = tasks.reduce((acc, t) => acc + calculateTaskCost(t), 0);

  const tasksOf = (resource: ProjectResource): ScheduleTask[] => tasks.filter(t => t.assignedResourceIds?.includes(resource.id));
  const hoursOf = (assigned: ScheduleTask[]): number => assigned.reduce((acc, t) => acc + (t.durationHours || HOURS_PER_DAY), 0);
  const promisedDate = activeProject?.endDate;
  /** What each one has until the promised date, to compare with what each one was given. The order of the tasks does not change it. */
  const availableHours = promisedDate ? hoursBetween({ hoursPerWeek }, schedule.projectStart, promisedDate) : undefined;
  const overbooked = resources.filter(res => availableHours !== undefined && hoursOf(tasksOf(res)) > availableHours);
  const isLate = !!promisedDate && tasks.length > 0 && schedule.projectFinish > promisedDate;
  const hasTooMuch = schedule.overAllocations.length > 0 || overbooked.length > 0 || isLate;
  /** Whose task it is depends on the group. The tool fills it in only when there is nobody else to choose. */
  const defaultResourceIds = resources.length === 1 ? [resources[0].id] : [];

  const withoutOwner = unassignedNote(tasks, resources);
  const withoutOwnerNote = withoutOwner && (
    <p style={{ fontSize: '0.875rem', color: 'var(--accent-warning)', fontWeight: 600 }}>{withoutOwner}</p>
  );

  const resourceNameById = useMemo(() => {
    const map: Record<string, string> = {};
    resources.forEach(r => {
      map[r.id] = r.name;
    });
    return map;
  }, [resources]);

  /* ------------------------------------------------------------------ *
   * Task generators
   * ------------------------------------------------------------------ */

  const [isTaskPlanOpen, setIsTaskPlanOpen] = useState(false);

  const describeUnlinked = (withoutRequirements: string[]): string[] =>
    withoutRequirements.length === 0
      ? []
      : [
          `Casos de uso que ficaram de fora porque não dizem que requisitos atendem: ${withoutRequirements.join(', ')}. ` +
            'Marque em Requisitos Atendidos, no Documento de Casos de Uso.'
        ];

  const handleCreatePlanned = (chosenKeys: string[]) => {
    if (!activeProject) return;
    commitTasks(
      addPlannedTasks(tasks, planTasks(activeProject), chosenKeys, {
        startDate: snapToWorkingDay(activeProject.startDate || todayLocalDate()),
        resourceIds: defaultResourceIds,
        afterId: lastDocumentationTask(activeProject)?.id,
        idPrefix: `task-imp-${Date.now()}`
      })
    );
    setIsTaskPlanOpen(false);
  };

  const renderTaskPlan = () => {
    if (!activeProject) return null;
    const plan = planTasks(activeProject);
    return (
      <SlicePlanDialog
        title="Gerar Tarefas por Requisitos"
        itemsLabel="tarefas"
        plan={plan}
        notes={describeUnlinked(plan.withoutRequirements)}
        onConfirm={handleCreatePlanned}
        onClose={() => setIsTaskPlanOpen(false)}
      />
    );
  };

  const handlePlanTasks = () => {
    if (!activeProject) return;
    const plan = planTasks(activeProject);
    if (plan.create.length > 0 || plan.extend.length > 0) {
      setIsTaskPlanOpen(true);
      return;
    }
    const hasRequirements = activeProject.requirementsDoc?.functionalCategories.some(c => c.requirements.length > 0);
    alert(
      [
        !hasRequirements
          ? 'O Documento de Requisitos ainda não tem requisitos funcionais. Gere-os primeiro: é deles que saem as tarefas.'
          : 'Todo requisito funcional já tem uma tarefa no cronograma.',
        ...describeUnlinked(plan.withoutRequirements)
      ].join('\n\n')
    );
  };

  const handleGenerateDocumentationTasks = () => {
    if (!activeProject) return;
    const baseStartDate = snapToWorkingDay(activeProject.startDate || todayLocalDate());
    const timestamp = Date.now();

    const blueprint = documentationTasksOf(activeProject);

    // Chained FS links: only the first task is anchored to a date, every other
    // one is driven purely by its predecessor (ASAP).
    const docTasks: ScheduleTask[] = blueprint.map((item, idx) => {
      const id = `task_doc_${idx + 1}_${timestamp}`;
      const predecessorId = idx === 0 ? null : `task_doc_${idx}_${timestamp}`;
      return {
        id,
        name: item.name,
        assignedResourceIds: resources.map(({ id }) => id),
        startDate: baseStartDate,
        durationHours: hoursOfEach(item, resources.length),
        iteration: 0,
        priority: item.priority,
        status: 'Pendente',
        dependencies: predecessorId ? [predecessorId] : [],
        predecessors: predecessorId ? [emptyLink(predecessorId)] : [],
        constraintType: predecessorId ? 'ASAP' : 'SNET',
        constraintDate: predecessorId ? undefined : baseStartDate,
        schedulingMode: 'auto'
      };
    });

    commitTasks([...docTasks, ...waitForDocuments(tasks, docTasks[docTasks.length - 1].id, baseStartDate)]);
    alert(`${docTasks.length} tarefas de documentação criadas, uma depois da outra${resources.length > 1 ? ', com a equipe inteira e as horas divididas entre as pessoas' : ''}.`);
  };

  if (!activeProject) return null;

  const scheduledTasks = tasks.map(t => schedule.byId[t.id]).filter(Boolean) as ScheduledTask[];
  const hasIssues = schedule.warnings.length > 0 || schedule.cycles.length > 0;

  // Expanded mode hides everything above the panel, so table + chart own the whole page.
  const isGanttExpanded = activeTab === 'gantt' && isPanelExpanded;

  // Segmented control that picks which pane is on screen.
  const renderPaneModeButton = (mode: GanttPaneMode, icon: React.ReactNode, title: string) => (
    <button
      className={`btn btn-sm ${paneMode === mode ? 'btn-primary' : 'btn-outline'}`}
      style={{ padding: '0.25rem 0.45rem', border: paneMode === mode ? undefined : '1px solid transparent' }}
      onClick={() => setPaneMode(mode)}
      title={title}
      aria-pressed={paneMode === mode}
    >
      {icon}
    </button>
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
        paddingBottom: isGanttExpanded ? 0 : '3rem',
        // On the Gantt tab the view claims the leftover viewport height so the chart panel can own
        // its own scrollbars instead of stretching the whole page.
        ...(activeTab === 'gantt' ? { flex: 1, minHeight: 0 } : {})
      }}
    >
      {/* Header Banner */}
      {!isGanttExpanded && (
      <div
        className="banner-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          borderLeftColor: 'var(--accent-warning)'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
            <CalendarDays size={22} color="var(--accent-warning)" />
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Cronograma & Gestão de Custos</h2>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Diga quem faz cada tarefa e em quantas horas, e ponha as linhas na ordem do trabalho. As datas, o caminho crítico e o custo
            saem daqui.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            className="btn btn-generator"
            onClick={() => {
              commitTasks(tasks);
              alert(
                `Cronograma recalculado (CPM).\n\nInício: ${schedule.projectStart}\nTérmino: ${schedule.projectFinish}\n` +
                  `Duração: ${schedule.totalWorkingDays} dias úteis\nTarefas críticas: ${schedule.criticalPathIds.length}`
              );
            }}
            title="Recalcula o cronograma a partir das precedências, restrições e calendário de dias úteis"
          >
            <RefreshCw size={15} />
            <span>Recalcular Cronograma</span>
          </button>
          <button className="btn btn-generator" onClick={handleGenerateDocumentationTasks}>
            <Sparkles size={16} />
            <span>Gerar Tarefas de Documentação</span>
          </button>
          <button
            className="btn btn-generator"
            onClick={handlePlanTasks}
            title="Uma tarefa por caso de uso, na ordem Processos de Negócio → Cadastros → Relatórios"
          >
            <Sparkles size={16} />
            <span>Gerar Tarefas por Requisitos</span>
          </button>
          <button
            className="btn btn-primary"
            onClick={() =>
              openTask({
                id: `task-${Date.now()}`,
                name: 'Nova Tarefa de Desenvolvimento',
                assignedResourceIds: defaultResourceIds,
                startDate: snapToWorkingDay(activeProject.startDate || todayLocalDate()),
                durationHours: 16, // 2 working days
                priority: 'Média',
                status: 'Pendente',
                dependencies: [],
                predecessors: [],
                constraintType: 'SNET',
                constraintDate: snapToWorkingDay(activeProject.startDate || todayLocalDate()),
                schedulingMode: 'auto'
              })
            }
          >
            <Plus size={18} />
            <span>Nova Tarefa</span>
          </button>
        </div>
      </div>
      )}

      {/* Scheduling summary */}
      {!isGanttExpanded && (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
        {[
          { label: 'Início do Projeto', value: schedule.projectStart, color: 'var(--accent-primary)' },
          {
            label: promisedDate ? `Término (combinado: ${promisedDate})` : 'Término Calculado',
            value: schedule.projectFinish,
            color: isLate ? 'var(--accent-danger)' : 'var(--accent-primary)'
          },
          { label: 'Duração (dias úteis)', value: String(schedule.totalWorkingDays), color: 'var(--accent-warning)' },
          {
            label: 'Tarefas no Caminho Crítico',
            value: `${schedule.criticalPathIds.length} de ${tasks.length}`,
            color: 'var(--accent-danger)'
          }
        ].map(item => (
          <div key={item.label} className="card" style={{ padding: '0.75rem 1rem' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{item.label}</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: item.color }}>{item.value}</div>
          </div>
        ))}
      </div>
      )}

      {activeTab === 'gantt' && !isGanttExpanded && withoutOwnerNote}

      {/* Scheduling issues (circular references / constraint conflicts) */}
      {hasIssues && !isGanttExpanded && (
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--accent-danger)',
            background: 'rgba(239,68,68,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--accent-danger)' }}>
            <AlertTriangle size={16} />
            <span>Avisos de agendamento</span>
          </div>
          {schedule.cycles.map((cycle, idx) => (
            <div key={`cycle-${idx}`} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              • Referência circular:{' '}
              {cycle.map(id => `[${formatTaskIdNumber(id)}] ${schedule.byId[id]?.task.name || id}`).join(' → ')}
            </div>
          ))}
          {schedule.warnings.map(w => (
            <div key={`warn-${w.taskId}`} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              • [{formatTaskIdNumber(w.taskId)}] {schedule.byId[w.taskId]?.task.name}: {w.message}
            </div>
          ))}
        </div>
      )}

      {/* Sub-Tab Navigation Bar */}
      {!isGanttExpanded && (
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '0.5rem',
          flexWrap: 'wrap'
        }}
      >
        <button className={`btn ${activeTab === 'gantt' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('gantt')}>
          <CalendarDays size={16} />
          <span>Cronograma & Gráfico de Gantt</span>
        </button>
        <button className={`btn ${activeTab === 'resources' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('resources')}>
          <Users size={16} />
          <span>Recursos & Custo/Hora ({resources.length})</span>
        </button>
        <button className={`btn ${activeTab === 'report' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('report')}>
          <PieChart size={16} />
          <span>Relatório de Custo & Tempo</span>
        </button>
        <button className={`btn ${activeTab === 'allocation' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('allocation')}>
          {hasTooMuch ? <AlertTriangle size={16} color={activeTab === 'allocation' ? '#ffffff' : 'var(--accent-warning)'} /> : <CheckCircle2 size={16} />}
          <span>Relatório de Alocação de Recursos</span>
        </button>
      </div>
      )}

      {/* TAB 1: Gantt Chart & Task Table */}
      {activeTab === 'gantt' && (
        <div
          className="card"
          style={{
            padding: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            // Expanded, the panel grows into the whole page; otherwise it shrinks (never grows) to
            // what is left of the viewport and the page scrolls once it hits the minimum.
            ...(isGanttExpanded
              ? { flex: '1 1 auto', minHeight: 0 }
              : { flex: '0 1 auto', minHeight: `${GANTT_PANEL_MIN_HEIGHT}px` })
          }}
        >
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-color)',
              background: 'var(--bg-tertiary)',
              padding: '0.75rem 1rem',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
              flexShrink: 0
            }}
          >
            <strong style={{ fontSize: '0.95rem' }}>Visualização de Tarefas (Estimativa em Horas)</strong>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              {/* Pane selector: split view, table only or Gantt only (the survivor takes the width) */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.15rem',
                  padding: '0.15rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-secondary)'
                }}
              >
                {renderPaneModeButton('both', <Columns2 size={14} />, 'Exibir tabela e gráfico de Gantt')}
                {renderPaneModeButton('table', <Table2 size={14} />, 'Exibir somente a tabela de tarefas')}
                {renderPaneModeButton('chart', <ChartGantt size={14} />, 'Exibir somente o gráfico de Gantt')}
              </div>

              <button
                className={`btn btn-sm ${isPanelExpanded ? 'btn-primary' : 'btn-outline'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.775rem' }}
                onClick={() => setIsPanelExpanded(prev => !prev)}
                title={
                  isPanelExpanded
                    ? 'Restaurar o painel e exibir novamente o cabeçalho (Esc)'
                    : 'Ampliar: o painel ocupa toda a página, ocultando o cabeçalho'
                }
                aria-pressed={isPanelExpanded}
              >
                {isPanelExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span>{isPanelExpanded ? 'Restaurar' : 'Ampliar'}</span>
              </button>

              <label
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.775rem', cursor: 'pointer' }}
                title="Atrasa tarefas de menor prioridade para que ninguém faça duas ao mesmo tempo (como o 'Nivelar Recursos' do MS Project)"
              >
                <input type="checkbox" checked={levelResources} onChange={e => setLevelResources(e.target.checked)} />
                <Scale size={13} />
                <span>Nivelar recursos</span>
              </label>

              <label
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.775rem', cursor: 'pointer' }}
                title="Destaca em vermelho as tarefas sem folga (caminho crítico)"
              >
                <input type="checkbox" checked={showCriticalPath} onChange={e => setShowCriticalPath(e.target.checked)} />
                <Zap size={13} />
                <span>Caminho crítico</span>
              </label>

              <div>
                <button
                  ref={columnBtnRef}
                  className="btn btn-outline btn-sm"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.775rem' }}
                  onClick={() => setShowColumnMenu(!showColumnMenu)}
                  title="Ocultar / Exibir Colunas da Tabela"
                  aria-expanded={showColumnMenu}
                >
                  <Columns size={14} />
                  <span>Colunas</span>
                </button>

                {showColumnMenu &&
                  createPortal(
                    <div
                      ref={columnMenuRef}
                      style={{
                        position: 'fixed',
                        top: `${columnMenuPos.top}px`,
                        left: `${columnMenuPos.left}px`,
                        width: `${COLUMN_MENU_WIDTH}px`,
                        maxHeight: `${columnMenuPos.maxHeight}px`,
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--radius-md)',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
                        zIndex: 500,
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                          borderBottom: '1px solid var(--border-color-light)',
                          padding: '0.75rem 0.75rem 0.4rem'
                        }}
                      >
                        Exibir Colunas:
                      </div>
                      {/* Only the list scrolls, so the title stays readable on short viewports. */}
                      <div
                        style={{
                          overflowY: 'auto',
                          padding: '0.6rem 0.75rem 0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem'
                        }}
                      >
                        {COLUMN_DEFS.map(col => (
                          <label
                            key={col.key}
                            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer', userSelect: 'none' }}
                          >
                            <input
                              type="checkbox"
                              checked={visibleCols[col.key]}
                              onChange={e => setVisibleCols({ ...visibleCols, [col.key]: e.target.checked })}
                            />
                            <span>{col.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>,
                    document.body
                  )}
              </div>

              <button className="btn btn-outline btn-sm" style={{ fontSize: '0.775rem' }} onClick={() => setActiveTab('resources')} title="As datas saem daqui: clique para dizer quantas horas por semana cada pessoa tem">
                <Clock size={13} />
                <span>{formatHours(hoursPerWeek)} h por semana de cada pessoa</span>
              </button>
            </div>
          </div>

          <div
            id="gantt-split-container"
            style={{
              display: 'flex',
              overflowX: 'auto',
              position: 'relative',
              userSelect: isResizing ? 'none' : 'auto',
              // Fills the panel so both panes get a bounded height to scroll within.
              flex: 1,
              minHeight: 0
            }}
          >
            {/* Table Portion — in split view it scrolls in lockstep with the chart and lets the
                chart own the visible vertical bar; alone, it takes the width and its own bar. */}
            {paneMode !== 'chart' && (
            <div
              ref={tablePaneRef}
              className={`gantt-pane${paneMode === 'both' ? ' gantt-pane-no-scrollbar' : ''}`}
              onScroll={() => handlePaneScroll('table')}
              style={{
                background: 'var(--bg-secondary)',
                overflowX: 'auto',
                overflowY: 'auto',
                ...(paneMode === 'table' ? { flex: 1, minWidth: 0 } : { width: `${tableWidth}px`, flexShrink: 0 })
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem', tableLayout: 'fixed' }}>
                <thead>
                  <tr
                    style={{
                      height: `${HEADER_HEIGHT}px`,
                      borderBottom: '1px solid var(--border-color)',
                      background: 'var(--bg-primary)',
                      textAlign: 'left',
                      color: 'var(--text-muted)',
                      boxSizing: 'border-box'
                    }}
                  >
                    {visibleCols.order && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.3rem', width: '44px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle' }}>Ordem</th>}
                    {visibleCols.taskId && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.2rem', width: '38px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>ID</th>}
                    {visibleCols.taskName && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.75rem', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Nome da Tarefa</th>}
                    {visibleCols.iteration && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.3rem', width: '60px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Iteração</th>}
                    {visibleCols.resources && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '95px', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Recurso(s)</th>}
                    {/* Abbreviated header so the column is only as wide as the predecessor id badge. */}
                    {visibleCols.dependencies && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.2rem', width: '54px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }} title="Predecessoras">Pred.</th>}
                    {visibleCols.startDate && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '98px', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Data Início</th>}
                    {visibleCols.endDate && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '98px', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Data Término</th>}
                    {visibleCols.hours && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '76px', boxSizing: 'border-box', verticalAlign: 'middle' }}>Horas</th>}
                    {visibleCols.slack && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '60px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle' }}>Folga</th>}
                    {visibleCols.cost && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '105px', textAlign: 'right', boxSizing: 'border-box', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>Custo Est.</th>}
                    {visibleCols.actions && <th style={{ height: `${HEADER_HEIGHT}px`, padding: '0 0.5rem', width: '60px', textAlign: 'center', boxSizing: 'border-box', verticalAlign: 'middle' }}>Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t, tIdx) => {
                    const computed = schedule.byId[t.id];
                    const taskCost = calculateTaskCost(t);
                    const assignedResNames = resources.filter(r => t.assignedResourceIds?.includes(r.id)).map(r => r.name);
                    const critical = showCriticalPath && computed?.isCritical;

                    return (
                      <tr
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggedTaskIndex(tIdx)}
                        onDragOver={e => e.preventDefault()}
                        onDrop={() => {
                          if (draggedTaskIndex !== null) {
                            handleMoveTask(draggedTaskIndex, tIdx);
                            setDraggedTaskIndex(null);
                          }
                        }}
                        style={{
                          height: `${ROW_HEIGHT}px`,
                          borderBottom: '1px solid var(--border-color-light)',
                          background: draggedTaskIndex === tIdx ? 'var(--bg-active-pill)' : undefined,
                          transition: 'all 0.15s ease',
                          boxSizing: 'border-box'
                        }}
                      >
                        {visibleCols.order && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.2rem', textAlign: 'center', verticalAlign: 'middle', boxSizing: 'border-box' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.1rem' }}>
                              <div style={{ color: 'var(--text-muted)', cursor: 'grab', display: 'flex', alignItems: 'center' }} title="Arrastar para reordenar tarefa">
                                <GripVertical size={14} />
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                <button
                                  disabled={tIdx === 0}
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: 0, width: '16px', height: '14px', minHeight: 0, opacity: tIdx === 0 ? 0.3 : 1 }}
                                  onClick={() => handleMoveTask(tIdx, tIdx - 1)}
                                  title="Mover para Cima"
                                >
                                  <ArrowUp size={10} />
                                </button>
                                <button
                                  disabled={tIdx === tasks.length - 1}
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: 0, width: '16px', height: '14px', minHeight: 0, opacity: tIdx === tasks.length - 1 ? 0.3 : 1 }}
                                  onClick={() => handleMoveTask(tIdx, tIdx + 1)}
                                  title="Mover para Baixo"
                                >
                                  <ArrowDown size={10} />
                                </button>
                              </div>
                            </div>
                          </td>
                        )}
                        {visibleCols.taskId && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.2rem', textAlign: 'center', verticalAlign: 'middle', boxSizing: 'border-box' }}>
                            <span
                              className={`badge ${critical ? 'badge-danger' : 'badge-purple'}`}
                              style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', padding: '0.15rem 0.35rem' }}
                              title={critical ? 'Tarefa no caminho crítico (folga zero)' : undefined}
                            >
                              {formatTaskIdNumber(t.id)}
                            </span>
                          </td>
                        )}
                        {visibleCols.taskName && (
                          <td
                            style={{
                              height: `${ROW_HEIGHT}px`,
                              padding: '0 0.75rem',
                              fontWeight: 600,
                              verticalAlign: 'middle',
                              boxSizing: 'border-box',
                              overflow: 'hidden',
                              whiteSpace: 'nowrap',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', overflow: 'hidden' }}>
                              {computed?.warning && (
                                <AlertTriangle size={12} color="var(--accent-danger)" style={{ flexShrink: 0 }} />
                              )}
                              {t.schedulingMode === 'manual' && (
                                <span className="badge badge-outline" style={{ fontSize: '0.6rem', padding: '0.05rem 0.25rem', flexShrink: 0 }} title="Agendamento manual (datas fixadas pelo usuário)">
                                  M
                                </span>
                              )}
                              <span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={computed?.warning ? `${t.name} — ${computed.warning}` : t.name}>
                                {t.name}
                              </span>
                            </span>
                          </td>
                        )}
                        {visibleCols.iteration && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.3rem', textAlign: 'center', verticalAlign: 'middle', boxSizing: 'border-box' }}>
                            <span className="badge badge-outline" style={{ fontSize: '0.75rem', padding: '0.15rem 0.35rem' }}>
                              {t.iteration !== undefined ? t.iteration : '-'}
                            </span>
                          </td>
                        )}
                        {visibleCols.resources && (
                          <td
                            style={{
                              height: `${ROW_HEIGHT}px`,
                              padding: '0 0.5rem',
                              color: 'var(--text-secondary)',
                              verticalAlign: 'middle',
                              boxSizing: 'border-box',
                              overflow: 'hidden',
                              whiteSpace: 'nowrap',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {/* One person is chosen here; a task of two or more opens the dialog, where each one is a click. */}
                            <select
                              className="form-select"
                              aria-label={`Quem faz ${t.name}`}
                              title={assignedResNames.join(', ') || 'Ninguém ainda'}
                              value={assignedResNames.length > 1 ? SEVERAL : resources.find(r => t.assignedResourceIds?.includes(r.id))?.id || ''}
                              onChange={e => {
                                if (e.target.value === SEVERAL) openTask(normalizeScheduleTasks(tasks).find(x => x.id === t.id) || t);
                                else changeTask(t.id, { assignedResourceIds: e.target.value ? [e.target.value] : [] });
                              }}
                              style={{ padding: '0.15rem 0.3rem', fontSize: '0.75rem', width: '100%', color: assignedResNames.length > 0 ? undefined : 'var(--accent-danger)' }}
                            >
                              <option value="">Ninguém</option>
                              {resources.map(r => <option key={r.id} value={r.id}>{formatAbbreviatedName(r.name)}</option>)}
                              <option value={SEVERAL}>{assignedResNames.length < 2 ? 'Mais de uma pessoa…' : assignedResNames.length === resources.length ? 'Equipe' : assignedResNames.map(formatAbbreviatedName).join(', ')}</option>
                            </select>
                          </td>
                        )}
                        {visibleCols.dependencies && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.2rem', textAlign: 'center', color: 'var(--text-secondary)', verticalAlign: 'middle', boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                            {computed && computed.links.length > 0 ? (
                              <div style={{ display: 'flex', gap: '0.15rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                                {computed.links.map(link => {
                                  const pred = schedule.byId[link.taskId];
                                  const driving = computed.drivingPredecessorIds.includes(link.taskId);
                                  return (
                                    <span
                                      key={link.taskId}
                                      className={`badge ${driving ? 'badge-primary' : 'badge-outline'}`}
                                      style={{ fontSize: '0.675rem', padding: '0.1rem 0.35rem', fontFamily: 'var(--font-mono)' }}
                                      title={`${pred ? pred.task.name : link.taskId} — ${DEPENDENCY_LABEL[link.type]}${
                                        link.lagDays ? ` | retardo de ${link.lagDays} dia(s) úteis` : ''
                                      }${driving ? ' (define a data de início)' : ''}`}
                                    >
                                      {formatDependencyLabel(link, formatTaskIdNumber(link.taskId))}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>-</span>
                            )}
                          </td>
                        )}
                        {visibleCols.startDate && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', color: 'var(--text-secondary)', fontSize: '0.775rem', verticalAlign: 'middle', boxSizing: 'border-box', whiteSpace: 'nowrap' }}>
                            {computed?.start || t.startDate || '-'}
                          </td>
                        )}
                        {visibleCols.endDate && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', color: 'var(--text-secondary)', fontSize: '0.775rem', verticalAlign: 'middle', boxSizing: 'border-box', whiteSpace: 'nowrap' }}>
                            {computed?.finish || t.endDate || '-'}
                          </td>
                        )}
                        {visibleCols.hours && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', color: 'var(--text-secondary)', verticalAlign: 'middle', boxSizing: 'border-box' }}>
                            <BufferedTextInput
                              type="number"
                              min={1}
                              className="form-input"
                              aria-label={`Horas de ${t.name}`}
                              title="Horas de cada pessoa na tarefa"
                              value={String(t.durationHours || HOURS_PER_DAY)}
                              onFocus={() => {
                                hoursTaskRef.current = t;
                              }}
                              onCommit={text => handleTaskHours(t, text)}
                              style={{ padding: '0.15rem 0.3rem', fontSize: '0.775rem', width: '100%' }}
                            />
                          </td>
                        )}
                        {visibleCols.slack && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', textAlign: 'center', verticalAlign: 'middle', boxSizing: 'border-box', fontSize: '0.775rem', color: computed && computed.totalSlackDays <= 0 ? 'var(--accent-danger)' : 'var(--text-secondary)', fontWeight: computed && computed.totalSlackDays <= 0 ? 700 : 400 }}>
                            {computed ? `${computed.totalSlackDays}d` : '-'}
                          </td>
                        )}
                        {visibleCols.cost && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', textAlign: 'right', color: 'var(--accent-success)', fontWeight: 600, verticalAlign: 'middle', boxSizing: 'border-box', whiteSpace: 'nowrap' }}>
                            R$ {taskCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </td>
                        )}
                        {visibleCols.actions && (
                          <td style={{ height: `${ROW_HEIGHT}px`, padding: '0 0.5rem', textAlign: 'center', verticalAlign: 'middle', boxSizing: 'border-box' }}>
                            <div style={{ display: 'flex', gap: '0.2rem', justifyContent: 'center' }}>
                              <button className="btn btn-outline btn-sm" style={{ padding: '0.2rem' }} onClick={() => openTask(normalizeScheduleTasks(tasks).find(x => x.id === t.id) || t)}>
                                <Edit2 size={12} />
                              </button>
                              <button className="btn btn-danger btn-sm" style={{ padding: '0.2rem' }} onClick={() => handleDeleteTask(t.id, t.name)}>
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}

            {/* Resizable Divider Handle — only meaningful while both panes share the panel */}
            {paneMode === 'both' && (
            <div
              onMouseDown={e => {
                setIsResizing(true);
                e.preventDefault();
              }}
              style={{
                width: '7px',
                cursor: 'col-resize',
                background: isResizing ? 'var(--accent-primary)' : 'var(--border-color)',
                flexShrink: 0,
                zIndex: 10,
                transition: 'background 0.15s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                userSelect: 'none'
              }}
              title="Clique e arraste para redimensionar a largura da Tabela vs Gantt"
            >
              <div style={{ width: '2px', height: '22px', borderRadius: '1px', background: isResizing ? '#fff' : 'var(--text-muted)', opacity: 0.8 }} />
            </div>
            )}

            {/* Interactive Gantt Timeline Portion — owns the visible vertical scrollbar */}
            {paneMode !== 'table' && (
            <div
              ref={chartPaneRef}
              className="gantt-pane"
              onScroll={() => handlePaneScroll('chart')}
              style={{
                flex: 1,
                // The 650px floor keeps the timeline usable next to the table; alone it may shrink.
                minWidth: paneMode === 'chart' ? 0 : '650px',
                overflowX: 'auto',
                overflowY: 'auto',
                background: 'var(--bg-primary)'
              }}
            >
              <div style={{ width: `${chartWidth}px`, position: 'relative' }}>
                {/* Timeline header — pinned so the days stay readable while the rows scroll */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${timelineDays.length}, ${DAY_WIDTH}px)`,
                    borderBottom: '1px solid var(--border-color)',
                    background: 'var(--bg-primary)',
                    height: `${HEADER_HEIGHT}px`,
                    boxSizing: 'border-box',
                    alignItems: 'center',
                    position: 'sticky',
                    top: 0,
                    // Above the bars (2) and the dependency arrows (3).
                    zIndex: 6
                  }}
                >
                  {timelineDays.map((date, idx) => {
                    const weekend = date.getDay() === 0 || date.getDay() === 6;
                    return (
                      <div
                        key={idx}
                        style={{
                          height: '100%',
                          fontSize: '0.675rem',
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          borderRight: '1px solid var(--border-color-light)',
                          color: weekend ? 'var(--accent-warning)' : 'var(--text-secondary)',
                          background: weekend ? 'rgba(148,163,184,0.10)' : undefined,
                          fontWeight: 600,
                          boxSizing: 'border-box'
                        }}
                        title={formatLocalDate(date)}
                      >
                        <div>{date.getDate()}</div>
                        <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>{['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][date.getDay()]}</div>
                      </div>
                    );
                  })}
                </div>

                {/* Rows + dependency arrows */}
                <div style={{ position: 'relative', height: `${tasks.length * ROW_HEIGHT}px` }}>
                  {tasks.map(t => {
                    const computed = schedule.byId[t.id];
                    if (!computed) return null;

                    const startOffset = Math.max(0, dayOffset(computed.start));
                    const daySpan = Math.max(
                      1,
                      Math.round(
                        (parseLocalDate(computed.finish).getTime() - parseLocalDate(computed.start).getTime()) / 86400000
                      ) + 1
                    );
                    const critical = showCriticalPath && computed.isCritical;

                    const fullResNames = resources.filter(r => t.assignedResourceIds?.includes(r.id)).map(r => r.name).join(', ');
                    const abbrResNames = resources
                      .filter(r => t.assignedResourceIds?.includes(r.id))
                      .map(r => formatAbbreviatedName(r.name))
                      .join(', ');

                    return (
                      <div
                        key={t.id}
                        style={{
                          height: `${ROW_HEIGHT}px`,
                          display: 'grid',
                          gridTemplateColumns: `repeat(${timelineDays.length}, ${DAY_WIDTH}px)`,
                          borderBottom: '1px solid var(--border-color-light)',
                          position: 'relative',
                          alignItems: 'center',
                          boxSizing: 'border-box'
                        }}
                      >
                        {timelineDays.map((date, i) => (
                          <div
                            key={i}
                            style={{
                              height: '100%',
                              borderRight: '1px solid var(--border-color-light)',
                              background: date.getDay() === 0 || date.getDay() === 6 ? 'rgba(148,163,184,0.08)' : undefined,
                              pointerEvents: 'none',
                              boxSizing: 'border-box'
                            }}
                          />
                        ))}

                        <div
                          onClick={() => openTask(normalizeScheduleTasks(tasks).find(x => x.id === t.id) || t)}
                          style={{
                            position: 'absolute',
                            left: `${startOffset * DAY_WIDTH + 2}px`,
                            width: `${daySpan * DAY_WIDTH - 4}px`,
                            height: '26px',
                            cursor: 'pointer',
                            background:
                              t.status === 'Concluída'
                                ? 'linear-gradient(135deg, #10b981, #059669)'
                                : t.status === 'Em Andamento'
                                ? 'linear-gradient(135deg, #6366f1, #4f46e5)'
                                : t.status === 'Atrasada'
                                ? 'linear-gradient(135deg, #ef4444, #dc2626)'
                                : critical
                                ? 'linear-gradient(135deg, #f87171, #dc2626)'
                                : 'linear-gradient(135deg, #f59e0b, #d97706)',
                            border: critical ? '2px solid #b91c1c' : '2px solid transparent',
                            borderRadius: 'var(--radius-sm)',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '0 0.5rem',
                            color: '#fff',
                            fontSize: '0.725rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            zIndex: 2
                          }}
                          title={
                            `${t.name}\n` +
                            `Início: ${computed.start} | Término: ${computed.finish} (${computed.durationDays} dia(s) úteis)\n` +
                            `Folga total: ${computed.totalSlackDays}d | Folga livre: ${computed.freeSlackDays}d${critical ? ' | CAMINHO CRÍTICO' : ''}\n` +
                            (computed.levelingDelayDays > 0 ? `Atraso por nivelamento: ${computed.levelingDelayDays}d\n` : '') +
                            (fullResNames ? `Recursos: ${fullResNames}` : 'Sem recurso alocado')
                          }
                        >
                          {/* Without the table alongside, the bar itself has to name the task. */}
                          {paneMode === 'chart' ? `[${formatTaskIdNumber(t.id)}] ${t.name}` : abbrResNames || t.name}
                        </div>
                      </div>
                    );
                  })}

                  {/* Dependency arrows (drawn above the rows, like MS Project) */}
                  <svg
                    width={chartWidth}
                    height={tasks.length * ROW_HEIGHT}
                    style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', zIndex: 3 }}
                  >
                    <defs>
                      <marker id="gantt-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                        <path d="M0,0 L6,3 L0,6 Z" fill="var(--text-muted)" />
                      </marker>
                      <marker id="gantt-arrow-critical" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                        <path d="M0,0 L6,3 L0,6 Z" fill="#dc2626" />
                      </marker>
                    </defs>
                    {scheduledTasks.flatMap((succ, succRow) =>
                      succ.links.map(link => {
                        const pred = schedule.byId[link.taskId];
                        const predRow = tasks.findIndex(t => t.id === link.taskId);
                        if (!pred || predRow < 0) return null;

                        // FS/FF leave from the predecessor's finish edge; SS/SF from its start edge.
                        const fromFinish = link.type === 'FS' || link.type === 'FF';
                        const x1 = fromFinish
                          ? (dayOffset(pred.finish) + 1) * DAY_WIDTH - 2
                          : dayOffset(pred.start) * DAY_WIDTH + 2;
                        // FS/SS arrive at the successor's start edge; FF/SF at its finish edge.
                        const toStart = link.type === 'FS' || link.type === 'SS';
                        const x2 = toStart
                          ? dayOffset(succ.start) * DAY_WIDTH + 2
                          : (dayOffset(succ.finish) + 1) * DAY_WIDTH - 2;

                        const y1 = predRow * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const y2 = succRow * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const isCriticalLink = showCriticalPath && pred.isCritical && succ.isCritical;

                        // Straight elbow when there is room; otherwise route around the bars.
                        const path =
                          x2 - x1 >= 14
                            ? `M ${x1} ${y1} H ${x2 - 10} V ${y2} H ${x2}`
                            : `M ${x1} ${y1} h 8 V ${y1 + (y2 > y1 ? ROW_HEIGHT / 2 - 4 : -(ROW_HEIGHT / 2 - 4))} H ${x2 - 10} V ${y2} H ${x2}`;

                        return (
                          <path
                            key={`${link.taskId}->${succ.id}`}
                            d={path}
                            fill="none"
                            stroke={isCriticalLink ? '#dc2626' : 'var(--text-muted)'}
                            strokeWidth={isCriticalLink ? 1.6 : 1.2}
                            opacity={0.85}
                            markerEnd={`url(#${isCriticalLink ? 'gantt-arrow-critical' : 'gantt-arrow'})`}
                          />
                        );
                      })
                    )}
                    {/* Today marker */}
                    {todayOffset >= 0 && todayOffset < timelineDays.length && (
                      <line
                        x1={todayOffset * DAY_WIDTH}
                        y1={0}
                        x2={todayOffset * DAY_WIDTH}
                        y2={tasks.length * ROW_HEIGHT}
                        stroke="var(--accent-primary)"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                        opacity={0.7}
                      />
                    )}
                  </svg>
                </div>
              </div>
            </div>
            )}
          </div>

          {/* Legend */}
          <div
            style={{
              display: 'flex',
              gap: '1.25rem',
              flexWrap: 'wrap',
              padding: '0.6rem 1rem',
              borderTop: '1px solid var(--border-color)',
              background: 'var(--bg-tertiary)',
              fontSize: '0.725rem',
              color: 'var(--text-muted)',
              flexShrink: 0
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: '18px', height: '10px', borderRadius: '2px', background: 'linear-gradient(135deg, #f87171, #dc2626)', border: '1px solid #b91c1c' }} />
              Caminho crítico (folga zero)
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: '18px', height: '10px', borderRadius: '2px', background: 'linear-gradient(135deg, #f59e0b, #d97706)' }} />
              Tarefa com folga
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Link2 size={12} /> Setas = precedências (TI/II/TT/IT)
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ width: '18px', borderTop: '2px dashed var(--accent-primary)' }} />
              Hoje ({todayLocalDate()})
            </span>
            {levelResources && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Scale size={12} /> Nivelamento ativo{schedule.levelingUnresolved ? ' (conflitos remanescentes)' : ''}
              </span>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Resources & Rates Management */}
      {activeTab === 'resources' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Cadastro de Pessoas & Valor da Hora (R$)</h3>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setEditingResource({ id: `res-${Date.now()}`, name: '', hourlyRate: 80.0, role: 'Desenvolvedor' })}
            >
              <Plus size={14} />
              <span>Novo Recurso</span>
            </button>
          </div>

          <label className="card" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <Clock size={18} color="var(--accent-primary)" />
            <span style={{ fontWeight: 600 }}>Cada pessoa trabalha no projeto</span>
            <BufferedTextInput
              type="number"
              min={1}
              className="form-input"
              value={String(hoursPerWeek)}
              onCommit={handleHoursPerWeek}
              style={{ width: '80px' }}
            />
            <span style={{ fontWeight: 600 }}>horas por semana.</span>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              As datas do cronograma saem daqui: uma tarefa de 8 horas ocupa um dia de quem tem 40 horas por semana, e uma semana de quem tem 8.
            </span>
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
            {resources.map(res => (
              <div key={res.id} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Users size={18} color="var(--accent-primary)" />
                      <strong style={{ fontSize: '1rem' }}>{res.name}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: '0.2rem' }}>
                      <button className="btn btn-outline btn-sm" style={{ padding: '0.2rem' }} onClick={() => setEditingResource(res)}>
                        <Edit2 size={12} />
                      </button>
                      <button className="btn btn-danger btn-sm" style={{ padding: '0.2rem' }} onClick={() => handleDeleteResource(res.id, res.name)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  <span className="badge badge-purple" style={{ marginBottom: '0.75rem' }}>{res.role || 'Membro da Equipe'}</span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem', color: 'var(--accent-success)', fontWeight: 700, fontSize: '1.1rem' }}>
                    <DollarSign size={18} />
                    <span>R$ {res.hourlyRate.toFixed(2)} / hora</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Project Cost & Time Report */}
      {activeTab === 'report' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
            <div className="card" style={{ background: 'linear-gradient(135deg, rgba(16,185,129,0.15), rgba(6,182,212,0.1))', border: '1px solid rgba(16,185,129,0.4)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <DollarSign size={24} color="var(--accent-success)" />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Custo Total Estimado do Projeto</span>
              </div>
              <h3 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-success)' }}>
                R$ {totalProjectCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </h3>
              {withoutOwnerNote}
            </div>

            <div className="card" style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.15), rgba(139,92,246,0.1))', border: '1px solid rgba(99,102,241,0.4)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <Clock size={24} color="var(--accent-primary)" />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Esforço Total Estimado</span>
              </div>
              <h3 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-primary)' }}>
                {formatHours(totalProjectHours)} horas
              </h3>
              <p style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                De {schedule.projectStart} a {schedule.projectFinish}, com {formatHours(hoursPerWeek)} horas por semana de cada pessoa
              </p>
            </div>
          </div>

          <div className="card">
            <h4 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--accent-primary)' }}>
              Detalhamento de Custo por Recurso (Pessoa)
            </h4>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Nome do Recurso</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Função</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Valor/Hora</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Total Horas Alocadas</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Custo Total</th>
                </tr>
              </thead>
              <tbody>
                {resources.map(res => {
                  const totalResHours = hoursOf(tasksOf(res));
                  const totalResCost = totalResHours * res.hourlyRate;

                  return (
                    <tr key={res.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{res.name}</td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)' }}>{res.role || 'N/A'}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>R$ {res.hourlyRate.toFixed(2)}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>{totalResHours}h</td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--accent-success)', fontWeight: 700 }}>
                        R$ {totalResCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Resource Allocation Report (>8h/day) */}
      {activeTab === 'allocation' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div
            className="card"
            style={{
              background:
                hasTooMuch
                  ? 'linear-gradient(135deg, rgba(239,68,68,0.15), rgba(220,38,38,0.1))'
                  : 'linear-gradient(135deg, rgba(16,185,129,0.15), rgba(5,150,105,0.1))',
              border: `1px solid ${hasTooMuch ? 'rgba(239,68,68,0.4)' : 'rgba(16,185,129,0.4)'}`
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              {hasTooMuch ? (
                <AlertTriangle size={24} color="var(--accent-danger)" />
              ) : (
                <CheckCircle2 size={24} color="var(--accent-success)" />
              )}
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                As horas de cada pessoa
              </span>
            </div>
            <h3
              style={{
                fontSize: '1.8rem',
                fontWeight: 800,
                color: hasTooMuch ? 'var(--accent-danger)' : 'var(--accent-success)'
              }}
            >
              {schedule.overAllocations.length > 0
                ? `${schedule.overAllocations.length} Alertas de Sobrealocação`
                : overbooked.length > 0
                  ? `Não cabe até ${promisedDate}: ${listOf(overbooked.map(({ name }) => name))}`
                  : isLate
                    ? 'As horas cabem, mas o término passa da data combinada'
                    : tasks.length === 0 ? 'Nenhuma tarefa ainda' : 'As tarefas cabem nas horas de cada pessoa'}
            </h3>
            {/* Having no conflict says nothing about the division: one person may have half of the project. */}
            {resources.length > 0 && (
              <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem 1.5rem', margin: '0.5rem 0', padding: 0, listStyle: 'none', fontSize: '0.9rem' }}>
                {resources.map(res => {
                  const assigned = tasksOf(res);
                  const isOver = overbooked.includes(res);
                  return (
                    <li key={res.id} style={{ color: isOver ? 'var(--accent-danger)' : undefined, fontWeight: isOver ? 600 : undefined }}>
                      <strong>{res.name}</strong>: {hoursOf(assigned)} h em {assigned.length} {assigned.length === 1 ? 'tarefa' : 'tarefas'}
                      {isOver && `, ${formatHours(hoursOf(assigned) - (availableHours ?? 0))} h a mais do que tem`}
                    </li>
                  );
                })}
              </ul>
            )}
            {availableHours !== undefined && (
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                Até {promisedDate}, a data combinada, cada pessoa tem {formatHours(availableHours)} h, com {formatHours(hoursPerWeek)} por semana.
                {isLate && overbooked.length === 0 && ` O cronograma vai até ${schedule.projectFinish} porque umas tarefas esperam as outras.`}
              </p>
            )}
            {withoutOwnerNote}
            {schedule.overAllocations.length > 0 && !levelResources && (
              <button className="btn btn-primary btn-sm" style={{ marginTop: '0.75rem' }} onClick={() => setLevelResources(true)}>
                <Scale size={14} />
                <span>Nivelar recursos automaticamente</span>
              </button>
            )}
          </div>

          <div className="card" style={{ borderLeft: schedule.overAllocations.length > 0 ? '4px solid var(--accent-danger)' : '4px solid var(--accent-success)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem', flexWrap: 'wrap' }}>
              <div>
                <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: schedule.overAllocations.length > 0 ? 'var(--accent-danger)' : 'var(--accent-primary)' }}>
                  Relatório de Alocação de Recursos
                </h4>
                <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                  Mostra quem está em mais de uma tarefa ao mesmo tempo, passando das {formatHours(hoursPerDay)} horas por dia que tem ({formatHours(hoursPerWeek)} por semana).
                </p>
              </div>

              {schedule.overAllocations.length > 0 ? (
                <span className="badge badge-danger" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
                  <AlertTriangle size={12} style={{ marginRight: '0.3rem' }} />
                  {schedule.overAllocations.length} dia(s) com sobrealocação
                </span>
              ) : (
                <span className="badge badge-success" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
                  <CheckCircle2 size={12} style={{ marginRight: '0.3rem' }} />
                  Nenhum recurso sobrealocado
                </span>
              )}
            </div>

            {schedule.overAllocations.length > 0 ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '0.75rem 1rem' }}>Recurso / Pessoa</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Data da Ocorrência</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Total Horas no Dia</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Tarefas Concorrentes Alocadas</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.overAllocations.map((item, idx) => (
                    <tr key={`${item.resourceId}_${item.date}_${idx}`} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>{resourceNameById[item.resourceId] || item.resourceId}</td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)', fontWeight: 600 }}>{item.date}</td>
                      <td style={{ padding: '0.75rem 1rem', color: 'var(--accent-danger)', fontWeight: 800 }}>
                        {formatHours(item.hours)}h / {formatHours(hoursPerDay)}h
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {item.tasks.map(t => (
                            <div key={t.taskId} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              • <strong style={{ color: 'var(--text-primary)' }}>{t.taskName}</strong> ({formatHours(t.hours)}h no dia)
                            </div>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                        <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                          Sobrealocado (+{formatHours(item.hours - hoursPerDay)}h)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)', background: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)' }}>
                <CheckCircle2 size={32} color="var(--accent-success)" style={{ marginBottom: '0.5rem' }} />
                <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Ninguém está em duas tarefas ao mesmo tempo.</p>
                <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                  Isso não diz se a divisão está justa: compare o total de cada pessoa, acima.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {isTaskPlanOpen && renderTaskPlan()}

      {/* Modal Edit Task */}
      {editingTask && (
        <TaskEditorModal
          task={editingTask}
          tasks={tasks}
          resources={resources}
          hoursPerDay={hoursPerDay}
          preview={previewSchedule}
          requirementsDoc={activeProject.requirementsDoc}
          onChange={setEditingTask}
          onCancel={() => setEditingTask(null)}
          onSave={handleSaveTask}
        />
      )}

      {/* Modal Edit Resource */}
      {editingResource && (
        <div className="modal-overlay" onClick={() => setEditingResource(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '480px', padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem' }}>Editar Recurso da Equipe</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label">
                  {resources.some(r => r.id === editingResource.id) ? 'Nome Completo' : 'Nome Completo (ou vários, separados por vírgula)'}
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: Carlos Andrade"
                  value={editingResource.name}
                  onChange={e => setEditingResource({ ...editingResource, name: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Função / Cargo</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: Desenvolvedor Senior / DBA"
                  value={editingResource.role || ''}
                  onChange={e => setEditingResource({ ...editingResource, role: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Valor da Hora (R$)</label>
                <input
                  type="number"
                  className="form-input"
                  step="0.5"
                  min={0}
                  value={editingResource.hourlyRate}
                  onChange={e => setEditingResource({ ...editingResource, hourlyRate: Number(e.target.value) })}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button className="btn btn-outline" onClick={() => setEditingResource(null)}>
                  Cancelar
                </button>
                <button className="btn btn-primary" onClick={() => handleSaveResource(editingResource)}>
                  Salvar Recurso
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ *
 * Task editor — predecessors, constraints and scheduling mode
 * ------------------------------------------------------------------ */

interface TaskEditorModalProps {
  task: ScheduleTask;
  tasks: ScheduleTask[];
  resources: ProjectResource[];
  hoursPerDay: number;
  preview: ScheduleResult;
  requirementsDoc: RequirementsDocument | undefined;
  onChange: (task: ScheduleTask) => void;
  onCancel: () => void;
  onSave: (task: ScheduleTask) => void;
}

const TaskEditorModal: React.FC<TaskEditorModalProps> = ({ task, tasks, resources, hoursPerDay, preview, requirementsDoc, onChange, onCancel, onSave }) => {
  const links = task.predecessors || [];
  const computed = preview.byId[task.id];
  const constraintType: TaskConstraintType = task.constraintType || 'ASAP';
  const isManual = task.schedulingMode === 'manual';

  const candidates = tasks.filter(t => t.id !== task.id);
  const availableCandidates = candidates.filter(
    c => !links.some(l => l.taskId === c.id) && !wouldCreateCycle(tasks.some(t => t.id === task.id) ? tasks : [...tasks, task], task.id, c.id)
  );

  const updateLinks = (nextLinks: TaskDependency[]) => {
    onChange({
      ...task,
      predecessors: nextLinks,
      dependencies: nextLinks.map(l => l.taskId),
      // A task driven by predecessors goes back to ASAP unless the user pinned a date.
      constraintType: nextLinks.length > 0 && constraintType === 'SNET' ? 'ASAP' : constraintType,
      constraintDate: nextLinks.length > 0 && constraintType === 'SNET' ? undefined : task.constraintDate
    });
  };

  const addLink = (predecessorId: string) => {
    if (!predecessorId) return;
    const listForCheck = tasks.some(t => t.id === task.id) ? tasks : [...tasks, task];
    if (wouldCreateCycle(listForCheck, task.id, predecessorId)) {
      alert('Não é possível criar esta precedência: ela geraria uma referência circular entre as tarefas.');
      return;
    }
    updateLinks([...links, emptyLink(predecessorId)]);
  };

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '760px', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem' }}>Editar Tarefa do Cronograma</h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label">Nome da Tarefa</label>
            <input
              type="text"
              className="form-input"
              value={task.name}
              onChange={e => onChange({ ...task, name: e.target.value })}
              placeholder="Ex: Circulação · Emprestar exemplar"
            />
          </div>

          <div className="form-group">
            <span className="form-label">Requisitos Atendidos</span>
            <RequirementPicker
              requirementsDoc={requirementsDoc}
              value={requirementIdsOfTask(task)}
              onToggle={(id, isLinked) => onChange(linkTaskToRequirement(task, id, isLinked))}
            />
          </div>

          {/* Resource Picker (Multi-Select) */}
          <div className="form-group">
            <label className="form-label">Associar Recursos / Pessoas (Selecione um ou mais)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', background: 'var(--bg-primary)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
              {resources.map(res => {
                const isChecked = task.assignedResourceIds?.includes(res.id);
                return (
                  <label
                    key={res.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.825rem',
                      background: isChecked ? 'rgba(99,102,241,0.2)' : 'var(--bg-secondary)',
                      border: '1px solid',
                      borderColor: isChecked ? 'var(--accent-primary)' : 'var(--border-color)',
                      padding: '0.3rem 0.6rem',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={e => {
                        const current = task.assignedResourceIds || [];
                        onChange({
                          ...task,
                          assignedResourceIds: e.target.checked ? [...current, res.id] : current.filter(id => id !== res.id)
                        });
                      }}
                    />
                    <span>
                      {res.name} (R${res.hourlyRate}/h)
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Predecessors (MS Project style: task + link type + lag) */}
          <div className="form-group">
            <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Link2 size={14} />
              Tarefas Predecessoras
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'var(--bg-primary)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
              {links.length === 0 && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Nenhuma precedência configurada.</span>
              )}

              {links.map((link, idx) => {
                const pred = tasks.find(t => t.id === link.taskId);
                const predComputed = preview.byId[link.taskId];
                return (
                  <div key={link.taskId} style={{ display: 'grid', gridTemplateColumns: '1fr 190px 92px 34px', gap: '0.4rem', alignItems: 'center' }}>
                    <select
                      className="form-select"
                      value={link.taskId}
                      onChange={e => {
                        const nextId = e.target.value;
                        const listForCheck = tasks.some(t => t.id === task.id) ? tasks : [...tasks, task];
                        if (wouldCreateCycle(listForCheck, task.id, nextId)) {
                          alert('Não é possível usar esta tarefa como predecessora: ela geraria uma referência circular.');
                          return;
                        }
                        updateLinks(links.map((l, i) => (i === idx ? { ...l, taskId: nextId } : l)));
                      }}
                    >
                      {candidates.map(c => (
                        <option key={c.id} value={c.id}>
                          [{formatTaskIdNumber(c.id)}] {c.name}
                          {preview.byId[c.id] ? ` (término ${preview.byId[c.id].finish})` : ''}
                        </option>
                      ))}
                    </select>

                    <select
                      className="form-select"
                      value={link.type}
                      title={DEPENDENCY_HINT[link.type]}
                      onChange={e => updateLinks(links.map((l, i) => (i === idx ? { ...l, type: e.target.value as DependencyType } : l)))}
                    >
                      {DEPENDENCY_TYPES.map(type => (
                        <option key={type} value={type}>
                          {DEPENDENCY_LABEL[type]}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      className="form-input"
                      title="Retardo (lag) em dias úteis. Use valores negativos para antecipação (lead)."
                      value={link.lagDays}
                      onChange={e => updateLinks(links.map((l, i) => (i === idx ? { ...l, lagDays: Math.trunc(Number(e.target.value) || 0) } : l)))}
                    />

                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '0.3rem' }}
                      title={`Remover precedência${pred ? ` de "${pred.name}"` : ''}${predComputed ? ` (término ${predComputed.finish})` : ''}`}
                      onClick={() => updateLinks(links.filter((_, i) => i !== idx))}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}

              <select
                className="form-select"
                value=""
                onChange={e => addLink(e.target.value)}
                disabled={availableCandidates.length === 0}
                style={{ marginTop: '0.25rem' }}
              >
                <option value="">
                  {availableCandidates.length === 0 ? 'Nenhuma tarefa disponível para vincular' : '+ Adicionar tarefa predecessora...'}
                </option>
                {availableCandidates.map(c => (
                  <option key={c.id} value={c.id}>
                    [{formatTaskIdNumber(c.id)}] {c.name}
                    {preview.byId[c.id] ? ` (término ${preview.byId[c.id].finish})` : ''}
                  </option>
                ))}
              </select>

              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>
                Colunas: tarefa · tipo do vínculo · retardo em dias úteis (negativo = antecipação). Tarefas que gerariam
                referência circular não são listadas.
              </span>
            </div>
          </div>

          {/* Scheduling mode + constraint */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Modo de Agendamento</label>
              <select
                className="form-select"
                value={task.schedulingMode || 'auto'}
                onChange={e => {
                  const mode = e.target.value as 'auto' | 'manual';
                  onChange({
                    ...task,
                    schedulingMode: mode,
                    constraintType: mode === 'manual' ? 'MSO' : links.length > 0 ? 'ASAP' : 'SNET',
                    constraintDate: task.constraintDate || task.startDate
                  });
                }}
              >
                <option value="auto">Automático (calculado)</option>
                <option value="manual">Manual (datas fixas)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Restrição de Data</label>
              <select
                className="form-select"
                value={constraintType}
                disabled={isManual}
                onChange={e => {
                  const next = e.target.value as TaskConstraintType;
                  onChange({
                    ...task,
                    constraintType: next,
                    constraintDate: next === 'ASAP' ? undefined : task.constraintDate || computed?.start || task.startDate
                  });
                }}
              >
                {(['ASAP', 'SNET', 'MSO'] as TaskConstraintType[]).map(c => (
                  <option key={c} value={c}>
                    {CONSTRAINT_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Data da Restrição</label>
              <input
                type="date"
                className="form-input"
                disabled={constraintType === 'ASAP' && !isManual}
                value={task.constraintDate || ''}
                onChange={e => onChange({ ...task, constraintDate: e.target.value, startDate: e.target.value })}
              />
            </div>
          </div>

          {/* Computed dates (read-only output of the engine) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Início Calculado</label>
              <input type="date" className="form-input" readOnly disabled style={{ backgroundColor: 'var(--bg-card-hover)', cursor: 'not-allowed', opacity: 0.85 }} value={computed?.start || task.startDate} />
            </div>
            <div className="form-group">
              <label className="form-label">Término Calculado</label>
              <input type="date" className="form-input" readOnly disabled style={{ backgroundColor: 'var(--bg-card-hover)', cursor: 'not-allowed', opacity: 0.85 }} value={computed?.finish || task.endDate || task.startDate} />
            </div>
            <div className="form-group">
              <label className="form-label">Duração (Horas)</label>
              <input
                type="number"
                className="form-input"
                min={1}
                value={task.durationHours || HOURS_PER_DAY}
                onChange={e => onChange({ ...task, durationHours: Math.max(1, Number(e.target.value) || 1) })}
              />
              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                de cada pessoa = {durationDaysFromHours(task.durationHours, hoursPerDay)} dia(s) útil(eis)
              </span>
            </div>
            <div className="form-group">
              <label className="form-label">Iteração</label>
              <input
                type="number"
                className="form-input"
                min={0}
                placeholder="Ex: 1"
                value={task.iteration ?? ''}
                onChange={e => onChange({ ...task, iteration: e.target.value ? Number(e.target.value) : undefined })}
              />
            </div>
          </div>

          {computed && (
            <div
              style={{
                fontSize: '0.775rem',
                color: computed.warning ? 'var(--accent-danger)' : 'var(--text-muted)',
                background: 'var(--bg-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.6rem 0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem'
              }}
            >
              <span>
                Folga total: <strong>{computed.totalSlackDays} dia(s)</strong> · Folga livre:{' '}
                <strong>{computed.freeSlackDays} dia(s)</strong>
                {computed.isCritical ? ' · Tarefa no CAMINHO CRÍTICO' : ''}
                {computed.levelingDelayDays > 0 ? ` · Atraso por nivelamento: ${computed.levelingDelayDays} dia(s)` : ''}
              </span>
              {computed.drivingPredecessorIds.length > 0 && (
                <span>
                  Data de início definida por:{' '}
                  {computed.drivingPredecessorIds
                    .map(id => `[${formatTaskIdNumber(id)}] ${preview.byId[id]?.task.name || id}`)
                    .join(', ')}
                </span>
              )}
              {computed.warning && <span>⚠ {computed.warning}</span>}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Prioridade</label>
              <select
                className="form-select"
                value={task.priority}
                title="Tarefas de menor prioridade são as primeiras a serem atrasadas pelo nivelamento de recursos"
                onChange={e => onChange({ ...task, priority: e.target.value as TaskPriority })}
              >
                <option value="Baixa">Baixa</option>
                <option value="Média">Média</option>
                <option value="Alta">Alta</option>
                <option value="Crítica">Crítica</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-select" value={task.status} onChange={e => onChange({ ...task, status: e.target.value as TaskStatus })}>
                <option value="Pendente">Pendente</option>
                <option value="Em Andamento">Em Andamento</option>
                <option value="Concluída">Concluída</option>
                <option value="Atrasada">Atrasada</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button className="btn btn-outline" onClick={onCancel}>
              Cancelar
            </button>
            <button
              className="btn btn-primary"
              onClick={() =>
                onSave({
                  ...task,
                  startDate: computed?.start || task.startDate,
                  endDate: computed?.finish || task.endDate
                })
              }
            >
              Salvar Tarefa
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
