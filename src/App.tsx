import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ProjectProvider, useProject } from './context/ProjectContext';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ActivityStrip } from './components/ActivityStrip';
import { SampleNotice } from './components/SampleNotice';
import { RepositoryFilesProvider } from './components/repository/RepositoryFilesContext';

// Views
import { ProjectsView } from './components/views/ProjectsView';
import { SystemDescriptionView } from './components/views/SystemDescriptionView';
import { DomainConceptsView } from './components/views/DomainConceptsView';
import { DomainModelView } from './components/views/DomainModelView';
import { RequirementsView } from './components/views/RequirementsView';
import { UseCasesView } from './components/views/UseCasesView';
import { UseCaseDiagramView } from './components/views/UseCaseDiagramView';
import { ClassDiagramView, ConceptualModelView } from './components/views/ClassDiagramView';
import { DatabaseModelView } from './components/views/DatabaseModelView';
import { ScheduleView } from './components/views/ScheduleView';

// Modals
import { ProjectModal } from './components/modals/ProjectModal';
import { ExportModal } from './components/modals/ExportModal';
import type { Project } from './types/project';

const STORAGE_KEY_SIDEBAR = 'iacase_sidebar_v4';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ViewErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('View Error Boundary caught an error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', margin: '2rem auto', maxWidth: '650px' }}>
          <h2 style={{ fontSize: '1.3rem', fontWeight: 700, color: '#ef4444', marginBottom: '0.75rem' }}>
            Ops! Ocorreu um erro ao carregar este módulo.
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
            {this.state.error?.message || 'Um erro inesperado de renderização ocorreu.'}
          </p>
          <button className="btn btn-primary" onClick={this.handleReset}>
            Tentar Novamente
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

const MainContent: React.FC = () => {
  const { currentView, activeProject, examplePlace } = useProject();

  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Hiding the sidebar widens the content area (Gantt chart above all); the choice is remembered.
  const [isSidebarHidden, setIsSidebarHidden] = useState(
    () => localStorage.getItem(STORAGE_KEY_SIDEBAR) === 'hidden'
  );

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_SIDEBAR, isSidebarHidden ? 'hidden' : 'visible');
  }, [isSidebarHidden]);

  // Each screen opens at its top, where the activity is, and not where the last one was scrolled to
  const content = useRef<HTMLElement>(null);
  // A link of the example may ask for a card in the middle of the screen it opens. Only on the first one, and in development every effect runs twice
  const shownView = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shownView.current === currentView) return;
    const card = shownView.current === null && examplePlace?.section ? document.getElementById(examplePlace.section) : null;
    shownView.current = currentView;
    if (card) card.scrollIntoView();
    else content.current?.scrollTo({ top: 0 });
  }, [currentView, examplePlace]);

  const handleOpenNewProjectModal = () => {
    setProjectToEdit(null);
    setIsProjectModalOpen(true);
  };

  const handleEditProject = (project: Project) => {
    setProjectToEdit(project);
    setIsProjectModalOpen(true);
  };

  return (
    <div className="app-container">
      <Header
        onOpenNewProjectModal={handleOpenNewProjectModal}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        isSidebarHidden={isSidebarHidden}
        onToggleSidebar={() => setIsSidebarHidden(prev => !prev)}
      />

      <div className="main-layout">
        {!isSidebarHidden && <Sidebar />}

        <main className="content-area" ref={content}>
          <SampleNotice onNewProject={handleOpenNewProjectModal} />
          {activeProject && <ActivityStrip view={currentView} />}
          <ViewErrorBoundary key={currentView}>
            {currentView === 'projects' && (
              <ProjectsView
                onOpenNewProjectModal={handleOpenNewProjectModal}
                onEditProject={handleEditProject}
              />
            )}
            {currentView === 'system-description' && <SystemDescriptionView />}
            {currentView === 'domain-concepts' && <DomainConceptsView />}
            {currentView === 'conceptual-model' && <ConceptualModelView />}
            {currentView === 'requirements' && <RequirementsView />}
            {currentView === 'domain-model' && <DomainModelView />}
            {currentView === 'usecases' && <UseCasesView />}
            {currentView === 'uc-diagram' && <UseCaseDiagramView />}
            {currentView === 'class-diagram' && <ClassDiagramView />}
            {currentView === 'database-model' && <DatabaseModelView />}
            {currentView === 'schedule' && <ScheduleView />}
          </ViewErrorBoundary>
        </main>
      </div>

      <ProjectModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        projectToEdit={projectToEdit}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
      />
    </div>
  );
};

export function App() {
  return (
    <ProjectProvider>
      <RepositoryFilesProvider>
        <MainContent />
      </RepositoryFilesProvider>
    </ProjectProvider>
  );
}

export default App;
