import React, { useState } from 'react';
import { useProject } from '../context/ProjectContext';
import { sampleProject } from '../data/sampleProject';
import { CollaborationModal } from './CollaborationModal';
import { ProjectFileControls } from './repository/ProjectFileControls';
import {
  FolderKanban,
  LogOut,
  Plus,
  Moon,
  Sun,
  Download,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Cloud,
  CloudOff,
  X
} from 'lucide-react';

interface HeaderProps {
  onOpenNewProjectModal: () => void;
  onOpenExportModal: () => void;
  isSidebarHidden: boolean;
  onToggleSidebar: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenNewProjectModal,
  onOpenExportModal,
  isSidebarHidden,
  onToggleSidebar
}) => {
  const {
    projects,
    activeProjectId,
    activeProject,
    setActiveProjectId,
    darkMode,
    setDarkMode,
    loadSampleProject,
    examplePlace,
    collaborationCode,
    collaborationProject,
    activeUsers,
    roomState,
    groupCopy,
    clearGroupCopy
  } = useProject();

  const isUnsaved = !!collaborationCode && (roomState.state === 'offline' || roomState.state === 'refused');
  const isOutsideRoom = !!collaborationProject && collaborationProject.id !== activeProjectId;

  const [isCollabModalOpen, setIsCollabModalOpen] = useState(false);
  return (
    <>
      <header className="glass-panel" style={{
        height: 'var(--header-height)',
        borderRadius: 0,
        borderTop: 'none',
        borderLeft: 'none',
        borderRight: 'none',
        padding: '0 1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        zIndex: 100
      }}>
        {/* Brand & Project Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {/* Sidebar toggle: the only way back once the sidebar is hidden, so it lives in the header. */}
            <button
              className="btn btn-outline btn-sm"
              onClick={onToggleSidebar}
              style={{ padding: '0.4rem 0.5rem' }}
              title={isSidebarHidden ? 'Exibir barra lateral' : 'Ocultar barra lateral (amplia a área de conteúdo)'}
              aria-label={isSidebarHidden ? 'Exibir barra lateral' : 'Ocultar barra lateral'}
              aria-expanded={!isSidebarHidden}
            >
              {isSidebarHidden ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>

            <img
              src="/vargascode_logo.png"
              alt="VargasCode IACASE Logo"
              style={{
                height: '38px',
                maxWidth: '38px',
                objectFit: 'contain',
                borderRadius: '6px'
              }}
            />
            <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
              <h1 style={{ fontSize: '1.1rem', fontWeight: 800, lineHeight: 1.1, color: 'var(--text-primary)', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
                VargasCode IACASE
              </h1>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Engenharia de Software & UML
              </span>
            </div>
          </div>

          <div style={{ height: '24px', width: '1px', background: 'var(--border-color)' }} />

          {/* Project Selector Dropdown & Logos */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
            <FolderKanban size={18} color="var(--accent-primary)" />
            <select
              className="form-select"
              style={{ width: '150px', padding: '0.35rem 0.5rem', fontWeight: 700, textAlign: 'center' }}
              value={activeProjectId || ''}
              onChange={(e) => setActiveProjectId(e.target.value || null)}
              title={activeProject ? `${activeProject.acronym} - ${activeProject.name}` : ''}
            >
              {projects.map(p => (
                <option key={p.id} value={p.id} title={p.name}>
                  {p.id === sampleProject.id ? `${p.acronym} (exemplo)` : p.acronym}
                </option>
              ))}
            </select>

            {activeProject?.companyLogoUrl && (
              <img
                src={activeProject.companyLogoUrl}
                alt="Logo Empresa"
                title={`Logo da Empresa: ${activeProject.name}`}
                style={{ height: '26px', maxWidth: '70px', objectFit: 'contain', borderRadius: '4px', border: '1px solid var(--border-color)' }}
              />
            )}

            {activeProject?.clientLogoUrl && (
              <img
                src={activeProject.clientLogoUrl}
                alt="Logo Cliente"
                title={`Logo do Cliente: ${activeProject.client}`}
                style={{ height: '26px', maxWidth: '70px', objectFit: 'contain', borderRadius: '4px', border: '1px solid var(--border-color)' }}
              />
            )}

            {/* Dark/Light Theme Toggle (Sempre visível próximo ao seletor) */}
            <button
              className="btn btn-outline btn-sm"
              onClick={() => setDarkMode(!darkMode)}
              style={{ padding: '0.35rem 0.5rem', borderRadius: 'var(--radius-sm)' }}
              title={darkMode ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
            >
              {darkMode ? <Sun size={16} color="#fbbf24" /> : <Moon size={16} color="#0284c7" />}
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, overflowX: 'auto' }}>
          {examplePlace ? (
            // What started here would be lost with the tab. The address without the example brings the projects of the person
            <a className="btn btn-primary btn-sm" href={window.location.pathname} title="Abrir o IACASE com os seus projetos" style={{ padding: '0.35rem 0.65rem', whiteSpace: 'nowrap', textDecoration: 'none' }}>
              <LogOut size={15} />
              <span>Sair do exemplo</span>
            </a>
          ) : (
            <>
              {/* Group Collaboration Button */}
              <button
                className="btn btn-sm"
                onClick={() => setIsCollabModalOpen(true)}
                style={{
                  padding: '0.35rem 0.65rem',
                  background: isUnsaved ? '#b45309' : collaborationCode ? 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)' : 'var(--bg-tertiary)',
                  color: collaborationCode ? '#ffffff' : 'var(--text-primary)',
                  border: collaborationCode ? 'none' : '1px solid var(--border-color)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap'
                }}
                title={isUnsaved
                  ? roomState.reason ?? 'O grupo ainda não tem o que você mudou. O IACASE envia quando a internet voltar.'
                  : collaborationCode
                  ? `Sessão ao vivo: ${collaborationCode} (${activeUsers.length} online), do projeto ${collaborationProject?.acronym ?? ''}.${isOutsideRoom ? ' O projeto aberto não está na sala.' : ''}`
                  : 'Trabalho em grupo / Colaborar em tempo real'}
              >
                {collaborationCode ? (
                  <>
                    {isUnsaved ? <CloudOff size={15} /> : <Cloud size={15} className={roomState.state === 'saving' ? 'animate-spin' : ''} />}
                    <span>{isUnsaved ? 'Grupo sem o que você mudou' : collaborationCode}{isOutsideRoom && ` · ${collaborationProject.acronym}`}</span>
                    <span className="px-1.5 py-0.5 text-[10px] bg-white/20 rounded-full font-bold">
                      {activeUsers.length}
                    </span>
                  </>
                ) : (
                  <>
                    <Users size={15} />
                    <span>Colaborar em Grupo</span>
                  </>
                )}
              </button>

              {/* Sample project */}
              <button
                className="btn btn-outline btn-sm"
                onClick={loadSampleProject}
                title="Abrir o projeto de exemplo, da biblioteca universitária"
                style={{ borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)', padding: '0.35rem 0.65rem', whiteSpace: 'nowrap' }}
              >
                <Sparkles size={15} />
                <span>Exemplo</span>
              </button>

              <button
                className="btn btn-primary btn-sm"
                onClick={onOpenNewProjectModal}
                style={{ padding: '0.35rem 0.65rem', whiteSpace: 'nowrap' }}
              >
                <Plus size={15} />
                <span>Novo Projeto</span>
              </button>

              <div style={{ height: '18px', width: '1px', background: 'var(--border-color)', margin: '0 0.15rem', flexShrink: 0 }} />

              <ProjectFileControls />
            </>
          )}

          {/* Formal Export Modal Trigger */}
          <button
            className="btn btn-secondary btn-sm"
            onClick={onOpenExportModal}
            disabled={!activeProject}
            style={{ border: '1px solid var(--accent-purple)', color: 'var(--accent-purple)', background: 'color-mix(in srgb, var(--accent-purple) 12%, transparent)', padding: '0.35rem 0.65rem', whiteSpace: 'nowrap' }}
          >
            <Download size={14} />
            <span>Exportar (PDF)</span>
          </button>
        </div>
      </header>

      <CollaborationModal
        isOpen={isCollabModalOpen}
        onClose={() => setIsCollabModalOpen(false)}
      />

      {groupCopy && (
        <div
          role="status"
          style={{
            position: 'fixed', bottom: '1.25rem', left: '1.25rem', zIndex: 950, maxWidth: '400px', padding: '0.85rem 1rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start',
            background: 'var(--bg-secondary)', border: '1px solid var(--accent-warning)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5
          }}
        >
          <Users size={18} color="var(--accent-warning)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
          <span>
            Um colega e você mudaram o mesmo ponto ao mesmo tempo. Ficou o que você escreveu, e a versão do grupo está na lista de projetos, em <strong>{groupCopy}</strong>. Comparem as duas.
          </span>
          <button className="btn btn-outline btn-sm" style={{ padding: '0.15rem' }} onClick={clearGroupCopy} aria-label="Fechar o aviso"><X size={13} /></button>
        </div>
      )}
    </>
  );
};
