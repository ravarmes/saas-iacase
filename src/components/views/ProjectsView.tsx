import React, { useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { Project } from '../../types/project';
import { PROJECT_STATUS_LABELS } from '../../utils/projectStatus';
import {
  FolderKanban,
  Plus,
  Sparkles,
  Search,
  User,
  Calendar,
  Building,
  ArrowRight,
  Trash2,
  Edit,
  Clock,
  Layers,
  FileText
} from 'lucide-react';

interface ProjectsViewProps {
  onOpenNewProjectModal: () => void;
  onEditProject: (project: Project) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  onOpenNewProjectModal,
  onEditProject
}) => {
  const { projects, activeProjectId, setActiveProjectId, setCurrentView, deleteProject, loadSampleProject } = useProject();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [projectToDelete, setProjectToDelete] = useState<{ id: string; name: string } | null>(null);

  const filteredProjects = projects.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.client.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.description.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = filterStatus === 'ALL' || p.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleSelectProject = (id: string) => {
    setActiveProjectId(id);
    setCurrentView('system-description');
  };

  const handleDeleteClick = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setProjectToDelete({ id, name });
  };

  const handleConfirmDelete = () => {
    if (projectToDelete) {
      deleteProject(projectToDelete.id);
      setProjectToDelete(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header Banner */}
      <div className="banner-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, marginBottom: '0.35rem' }}>
            Gerenciador de Projetos de Software
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem' }}>
            Selecione ou crie um projeto para editar requisitos, casos de uso, diagramas UML e cronogramas.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            className="btn btn-outline"
            onClick={loadSampleProject}
            style={{ color: 'var(--accent-primary)', borderColor: 'var(--accent-primary)', background: '#ffffff' }}
          >
            <Sparkles size={18} />
            <span>Abrir o exemplo da biblioteca</span>
          </button>
          <button className="btn btn-primary" onClick={onOpenNewProjectModal}>
            <Plus size={18} />
            <span>Novo Projeto</span>
          </button>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '280px' }}>
          <div style={{ position: 'relative', width: '100%' }}>
            <Search
              size={18}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)'
              }}
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.5rem' }}
              placeholder="Buscar por nome, cliente ou descrição..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            Status:
          </span>
          <select
            className="form-select"
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            style={{ width: '160px' }}
          >
            <option value="ALL">Todos ({projects.length})</option>
            <option value="Planning">Planejamento</option>
            <option value="In Progress">Em Andamento</option>
            <option value="Completed">Concluídos</option>
            <option value="Paused">Pausados</option>
          </select>
        </div>
      </div>

      {/* Projects Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
          gap: '1.5rem'
        }}
      >
        {filteredProjects.map(project => {
          const isActive = project.id === activeProjectId;
          const reqTotal = project.requirementsDoc
            ? project.requirementsDoc.functionalCategories.reduce((acc, c) => acc + c.requirements.length, 0) +
              project.requirementsDoc.supplementaryRequirements.length
            : 0;
          const useCaseTotal = project.useCases?.length || 0;
          const taskTotal = project.scheduleTasks?.length || 0;

          return (
            <div
              key={project.id}
              className="card"
              onClick={() => handleSelectProject(project.id)}
              style={{
                padding: '0.85rem 1rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                position: 'relative',
                border: isActive ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                boxShadow: isActive ? 'var(--shadow-glow)' : 'var(--shadow-md)'
              }}
            >
              <div>
                {/* Header Card */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <FolderKanban size={18} color={isActive ? 'var(--accent-primary)' : 'var(--text-secondary)'} />
                    <span
                      className={`badge ${
                        project.status === 'Completed'
                          ? 'badge-success'
                          : project.status === 'In Progress'
                          ? 'badge-primary'
                          : project.status === 'Paused'
                          ? 'badge-warning'
                          : 'badge-purple'
                      }`}
                      style={{ fontSize: '0.7rem', padding: '0.15rem 0.45rem' }}
                    >
                      {PROJECT_STATUS_LABELS[project.status]}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '0.2rem' }}>
                    <button
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.2rem' }}
                      onClick={e => {
                        e.stopPropagation();
                        onEditProject(project);
                      }}
                      title="Editar projeto"
                    >
                      <Edit size={13} />
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '0.2rem' }}
                      onClick={e => handleDeleteClick(e, project.id, project.name)}
                      title="Excluir projeto"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Logos Preview if present */}
                {(project.companyLogoUrl || project.clientLogoUrl) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
                    {project.companyLogoUrl && (
                      <img src={project.companyLogoUrl} alt="Logo Empresa" title="Logo da Empresa" style={{ height: '24px', maxWidth: '90px', objectFit: 'contain', borderRadius: '3px', border: '1px solid var(--border-color)', padding: '1px', background: '#fff' }} />
                    )}
                    {project.clientLogoUrl && (
                      <img src={project.clientLogoUrl} alt="Logo Cliente" title="Logo do Cliente" style={{ height: '24px', maxWidth: '90px', objectFit: 'contain', borderRadius: '3px', border: '1px solid var(--border-color)', padding: '1px', background: '#fff' }} />
                    )}
                  </div>
                )}

                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.25rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ background: 'var(--accent-primary)', color: '#fff', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 800, letterSpacing: '0.5px' }}>
                    {project.acronym}
                  </span>
                  <span>{project.name}</span>
                </h3>
                <p
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.45rem',
                    lineHeight: 1.35,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}
                >
                  {project.description || 'Sem descrição fornecida.'}
                </p>

                {/* Metadata Items */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', fontSize: '0.775rem', color: 'var(--text-muted)', marginBottom: '0.55rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Building size={13} />
                    <span>Cliente: <strong style={{ color: 'var(--text-primary)' }}>{project.client || 'N/A'}</strong></span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <User size={13} />
                    <span>Responsável: <strong style={{ color: 'var(--text-primary)' }}>{project.responsible || 'N/A'}</strong></span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Calendar size={13} />
                    <span>Período: <strong>{project.startDate}</strong> até <strong>{project.endDate}</strong></span>
                  </div>
                </div>
              </div>

              {/* Footer Stats & Open CTA */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.4rem 0.65rem',
                    background: 'var(--bg-primary)',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-color)',
                    marginBottom: '0.45rem',
                    fontSize: '0.75rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }} title="Requisitos">
                    <FileText size={13} color="var(--accent-primary)" />
                    <span><strong>{reqTotal}</strong> Reqs</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }} title="Casos de Uso">
                    <Layers size={13} color="var(--accent-secondary)" />
                    <span><strong>{useCaseTotal}</strong> UCs</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }} title="Tarefas Cronograma">
                    <Clock size={13} color="var(--accent-warning)" />
                    <span><strong>{taskTotal}</strong> Tarefas</span>
                  </div>
                </div>

                <button
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'space-between', padding: '0.35rem 0.65rem', fontSize: '0.85rem' }}
                  onClick={() => handleSelectProject(project.id)}
                >
                  <span>{isActive ? 'Workspace Ativo' : 'Abrir Projeto'}</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredProjects.length === 0 && (
        <div
          className="glass-panel"
          style={{
            padding: '3rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem'
          }}
        >
          <FolderKanban size={48} color="var(--text-muted)" />
          <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Nenhum projeto encontrado</h3>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '400px' }}>
            Tente mudar os termos da busca ou crie um novo projeto para começar a documentação.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              className="btn btn-outline"
              onClick={loadSampleProject}
              style={{ color: 'var(--accent-primary)', borderColor: 'var(--accent-primary)', background: '#ffffff' }}
            >
              <Sparkles size={18} />
              <span>Abrir o exemplo da biblioteca</span>
            </button>
            <button className="btn btn-primary" onClick={onOpenNewProjectModal}>
              <Plus size={18} />
              <span>Criar Novo Projeto</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão */}
      {projectToDelete && (
        <div className="modal-overlay" onClick={() => setProjectToDelete(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '440px', padding: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem', color: '#ef4444' }}>
              <Trash2 size={24} />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Excluir Projeto
              </h3>
            </div>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: 1.4 }}>
              Tem certeza que deseja excluir o projeto <strong style={{ color: 'var(--text-primary)' }}>"{projectToDelete.name}"</strong>? Todos os requisitos, casos de uso e diagramas vinculados serão permanentemente removidos.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button className="btn btn-outline" onClick={() => setProjectToDelete(null)}>
                Cancelar
              </button>
              <button className="btn btn-danger" onClick={handleConfirmDelete}>
                Excluir Projeto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
