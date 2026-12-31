import type { Project, ScheduleTask, TaskPriority } from '../types/project';
import { requirementIdsOfTask } from './requirementPlan.ts';

export interface DocumentationTask {
  name: string;
  hours: number;
  priority: TaskPriority;
}

/** PDS/VCC, the process of the Systems Analysis course, whose pages the tool serves in /processo. */
const ANALYSIS_TASKS: DocumentationTask[] = [
  { name: 'Modelo Conceitual', hours: 4, priority: 'Alta' },
  { name: 'Documento de Requisitos', hours: 16, priority: 'Alta' },
  { name: 'Cronograma de Projeto', hours: 8, priority: 'Média' },
  { name: 'Descrição dos Casos de Uso', hours: 32, priority: 'Alta' },
  { name: 'Diagrama de Casos de Uso', hours: 4, priority: 'Média' },
  { name: 'Diagrama de Classes', hours: 8, priority: 'Alta' },
  { name: 'Banco de Dados', hours: 8, priority: 'Crítica' }
];

/** PDS/LES, the process of the Software Engineering Laboratory: what comes before the code. */
const LABORATORY_TASKS: DocumentationTask[] = [
  { name: 'Descrição do Sistema', hours: 4, priority: 'Alta' },
  { name: 'Modelo Conceitual', hours: 4, priority: 'Alta' },
  { name: 'Requisitos', hours: 12, priority: 'Alta' },
  { name: 'Regras de Negócio e Requisitos Não Funcionais', hours: 4, priority: 'Alta' },
  { name: 'Contextos Delimitados', hours: 8, priority: 'Alta' },
  { name: 'Cronograma de Projeto', hours: 8, priority: 'Média' },
  { name: 'Descrição dos Casos de Uso', hours: 16, priority: 'Alta' },
  { name: 'Diagrama de Classes', hours: 8, priority: 'Alta' },
  { name: 'Decisões de Arquitetura', hours: 8, priority: 'Alta' },
  { name: 'Modelo do Banco', hours: 8, priority: 'Crítica' }
];

/** Only the PDS/LES has bounded contexts, and they come before the schedule. */
export const documentationTasksOf = ({ domainModel }: Pick<Project, 'domainModel'>): DocumentationTask[] =>
  domainModel?.contexts.length ? LABORATORY_TASKS : ANALYSIS_TASKS;

/**
 * The whole team does the documents, and divides the hours: no slice starts before the last one, so with one person in each
 * document the others would only wait.
 */
export const hoursOfEach = ({ hours }: DocumentationTask, people: number): number => Math.ceil(hours / Math.max(1, people));

/** The last document of the PDS/LES when it had twelve activities. */
const FORMER_LAST_TASK = 'Contratos da API e do Banco';

/**
 * No slice is written before the last document: the tables. Undefined while the schedule has no such task. The documents may
 * have come before the contexts, or when the process had another list, and then the last one has another name.
 */
export const lastDocumentationTask = (project: Pick<Project, 'domainModel' | 'scheduleTasks'>): ScheduleTask | undefined =>
  [documentationTasksOf(project), LABORATORY_TASKS, ANALYSIS_TASKS]
    .map(tasks => tasks.at(-1)!.name)
    .concat(FORMER_LAST_TASK)
    .map(name => (project.scheduleTasks || []).find(task => task.name.trim().toLowerCase() === name.toLowerCase()))
    .find(Boolean);

/**
 * The slices that were there before the documents now wait for the last one. Only the ones as they were created, anchored to the
 * start of the project: a date, a predecessor or a status somebody chose stays.
 */
export const waitForDocuments = (tasks: ScheduleTask[], lastId: string, projectStart: string): ScheduleTask[] => {
  const isAsCreated = ({ predecessors, dependencies, constraintType, constraintDate, schedulingMode, status }: ScheduleTask): boolean =>
    !predecessors?.length &&
    !dependencies.length &&
    status === 'Pendente' &&
    schedulingMode !== 'manual' &&
    constraintType !== 'MSO' &&
    (!constraintDate || constraintDate <= projectStart);
  return tasks.map(task =>
    requirementIdsOfTask(task).length > 0 && isAsCreated(task)
      ? { ...task, predecessors: [{ taskId: lastId, type: 'FS', lagDays: 0 }], dependencies: [lastId], constraintType: 'ASAP', constraintDate: undefined }
      : task
  );
};
