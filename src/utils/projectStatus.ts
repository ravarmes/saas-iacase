import type { ProjectStatus } from '../types/project';

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  Planning: 'Planejamento',
  'In Progress': 'Em Andamento',
  Completed: 'Concluído',
  Paused: 'Pausado'
};
