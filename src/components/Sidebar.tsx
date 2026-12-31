import React from 'react';
import { useProject, type ActiveView } from '../context/ProjectContext';
import {
  FolderKanban,
  Boxes,
  Database,
  FileText,
  FileSpreadsheet,
  GitFork,
  Lightbulb,
  Map as MapIcon,
  Network,
  NotebookPen,
  CalendarDays,
  ChevronRight
} from 'lucide-react';
import { ACTIVITIES_OF_VIEW, activityNumbers } from '../utils/activities';
import { PROJECT_STATUS_LABELS } from '../utils/projectStatus';
import { openQuestions } from '../utils/systemDescription';

export const Sidebar: React.FC = () => {
  const { currentView, setCurrentView, activeProject, projects, setActiveProjectId, examplePlace } = useProject();

  const handleItemClick = (viewId: ActiveView) => {
    if (!activeProject && projects.length > 0) {
      setActiveProjectId(projects[0].id);
    }
    setCurrentView(viewId);
  };

  // Counts for badges
  const conceptCount = activeProject?.domainConcepts?.length || 0;

  const contextCount = activeProject?.domainModel?.contexts.length || 0;

  const reqCount = activeProject?.requirementsDoc
    ? activeProject.requirementsDoc.functionalCategories.reduce((acc, cat) => acc + cat.requirements.length, 0) +
    activeProject.requirementsDoc.supplementaryRequirements.length
    : 0;

  const useCaseCount = activeProject?.useCases?.length || 0;
  const ucNodeCount = activeProject?.useCaseDiagram?.nodes?.filter(n => n.type !== 'system_boundary').length || 0;
  const conceptualCount = activeProject?.conceptualModel?.nodes?.filter(n => n.type === 'uml_class').length || 0;
  const classCount = activeProject?.classDiagram?.nodes?.filter(n => n.type === 'uml_class').length || 0;
  const taskCount = activeProject?.scheduleTasks?.length || 0;
  const tableCount = activeProject?.databaseModel?.tables.length || 0;
  const questionCount = activeProject?.systemDescription ? openQuestions(activeProject.systemDescription) : 0;

  // In the order of the work: each one starts from what the ones above it say
  const menuItems: { id: ActiveView; label: string; icon: React.ReactNode; badge?: number | string }[] = [
    // From a link of the example, the projects of the person are not here
    ...(examplePlace ? [] : [{
      id: 'projects' as const,
      label: 'Gerenciador de Projetos',
      icon: <FolderKanban size={18} />
    }]),
    {
      id: 'system-description',
      label: 'Descrição do Sistema',
      icon: <NotebookPen size={18} />,
      badge: questionCount > 0 ? `${questionCount}?` : undefined
    },
    {
      id: 'domain-concepts',
      label: 'Conceitos de Domínio',
      icon: <Boxes size={18} />,
      badge: conceptCount > 0 ? conceptCount : undefined
    },
    {
      id: 'conceptual-model',
      label: 'Modelo Conceitual',
      icon: <Lightbulb size={18} />,
      badge: conceptualCount > 0 ? conceptualCount : undefined
    },
    {
      id: 'requirements',
      label: 'Documento de Requisitos',
      icon: <FileText size={18} />,
      badge: reqCount > 0 ? reqCount : undefined
    },
    {
      id: 'domain-model',
      label: 'Modelo de Domínio',
      icon: <MapIcon size={18} />,
      badge: contextCount > 0 ? contextCount : undefined
    },
    {
      id: 'schedule',
      label: 'Cronograma & Gantt',
      icon: <CalendarDays size={18} />,
      badge: taskCount > 0 ? taskCount : undefined
    },
    {
      id: 'usecases',
      label: 'Documento de Casos de Uso',
      icon: <FileSpreadsheet size={18} />,
      badge: useCaseCount > 0 ? useCaseCount : undefined
    },
    {
      id: 'uc-diagram',
      label: 'Diagrama de Casos de Uso',
      icon: <GitFork size={18} />,
      badge: ucNodeCount > 0 ? ucNodeCount : undefined
    },
    {
      id: 'class-diagram',
      label: 'Diagrama de Classes UML',
      icon: <Network size={18} />,
      badge: classCount > 0 ? classCount : undefined
    },
    {
      id: 'database-model',
      label: 'Modelo do Banco',
      icon: <Database size={18} />,
      badge: tableCount > 0 ? tableCount : undefined
    }
  ];

  return (
    <aside
      className="glass-panel"
      style={{
        width: 'var(--sidebar-width)',
        borderRadius: 0,
        borderTop: 'none',
        borderLeft: 'none',
        borderBottom: 'none',
        padding: '1.25rem 0.75rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem',
        // In a low window the menu is taller than the screen, and the page itself does not scroll
        overflowY: 'auto',
        flexShrink: 0,
        zIndex: 90
      }}
    >
      <div style={{ padding: '0 0.5rem 0.75rem 0.5rem' }}>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            color: 'var(--text-muted)'
          }}
        >
          Navegação & Módulos
        </span>
      </div>

      {menuItems.map(item => {
        const isActive = currentView === item.id;

        return (
          <button
            key={item.id}
            onClick={() => handleItemClick(item.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '0.65rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid',
              borderColor: isActive ? 'var(--accent-primary)' : 'transparent',
              background: isActive
                ? 'var(--bg-active-pill)'
                : 'transparent',
              color: isActive
                ? 'var(--accent-primary)'
                : 'var(--text-primary)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              textAlign: 'left'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <span style={{ color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)' }}>
                {item.icon}
              </span>
              <span style={{ fontSize: '0.875rem', fontWeight: isActive ? 600 : 500 }}>
                {item.label}
              </span>
              {ACTIVITIES_OF_VIEW[item.id] && (
                // After the label for who hears the page, before it for who sees
                <span
                  aria-label={`, atividade ${activityNumbers(item.id)}`}
                  title={`Atividade ${activityNumbers(item.id)} do processo`}
                  style={{ order: -1, minWidth: '1.35rem', fontSize: '0.7rem', lineHeight: 1.15, fontWeight: 700, textAlign: 'center', color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)' }}
                >
                  {ACTIVITIES_OF_VIEW[item.id]!.map(({ number }) => <span key={number} style={{ display: 'block' }}>{number}</span>)}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {item.badge !== undefined && (
                <span
                  className="badge"
                  style={{
                    fontSize: '0.7rem',
                    padding: '0.1rem 0.4rem',
                    background: isActive ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
                    color: isActive ? '#fff' : 'var(--text-secondary)'
                  }}
                >
                  {item.badge}
                </span>
              )}
              {isActive && <ChevronRight size={14} color="var(--accent-primary)" />}
            </div>
          </button>
        );
      })}

      {activeProject && (
        <div
          style={{
            marginTop: 'auto',
            padding: '0.85rem',
            background: 'var(--bg-secondary)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem'
          }}
        >
          <span style={{ fontSize: '0.725rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            PROJETO ATIVO:
          </span>
          <span
            style={{
              fontSize: '1rem',
              fontWeight: 800,
              color: 'var(--accent-primary)',
              letterSpacing: '0.04em'
            }}
            title={activeProject.name}
          >
            {activeProject.acronym || activeProject.name}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.2rem' }}>
            <span style={{ fontSize: '0.725rem', color: 'var(--text-secondary)' }}>
              Resp: {activeProject.responsible || 'N/A'}
            </span>
            <span
              className={`badge ${activeProject.status === 'Completed'
                  ? 'badge-success'
                  : activeProject.status === 'In Progress'
                    ? 'badge-primary'
                    : activeProject.status === 'Paused'
                      ? 'badge-warning'
                      : 'badge-purple'
                }`}
              style={{ fontSize: '0.65rem' }}
            >
              {PROJECT_STATUS_LABELS[activeProject.status]}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
};
