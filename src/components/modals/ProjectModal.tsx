import React, { useState, useEffect } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { Project, ProjectStatus } from '../../types/project';
import { X, FolderKanban, Trash2 } from 'lucide-react';

interface ProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectToEdit?: Project | null;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  onClose,
  projectToEdit
}) => {
  const { createProject, updateProject, deleteProject } = useProject();

  const [acronym, setAcronym] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [client, setClient] = useState('');
  const [responsible, setResponsible] = useState('');
  const [teamInput, setTeamInput] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Planning');

  const [companyLogoUrl, setCompanyLogoUrl] = useState('');
  const [clientLogoUrl, setClientLogoUrl] = useState('');

  useEffect(() => {
    if (projectToEdit) {
      setAcronym(projectToEdit.acronym || '');
      setName(projectToEdit.name);
      setDescription(projectToEdit.description);
      setClient(projectToEdit.client);
      setResponsible(projectToEdit.responsible);
      setTeamInput(projectToEdit.team.join(', '));
      setStartDate(projectToEdit.startDate);
      setEndDate(projectToEdit.endDate);
      setStatus(projectToEdit.status);
      setCompanyLogoUrl(projectToEdit.companyLogoUrl || '');
      setClientLogoUrl(projectToEdit.clientLogoUrl || '');
    } else {
      setAcronym('');
      setName('');
      setDescription('');
      setClient('');
      setResponsible('');
      setTeamInput('');
      setStartDate(new Date().toISOString().slice(0, 10));
      setEndDate(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
      setStatus('Planning');
      setCompanyLogoUrl('');
      setClientLogoUrl('');
    }
  }, [projectToEdit, isOpen]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: (url: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setter(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !acronym.trim()) return;

    const team = teamInput.split(',').map(s => s.trim()).filter(Boolean);

    if (projectToEdit) {
      updateProject(projectToEdit.id, {
        acronym: acronym.trim().toUpperCase(),
        name,
        description,
        client,
        responsible,
        team,
        startDate,
        endDate,
        status,
        companyLogoUrl: companyLogoUrl || undefined,
        clientLogoUrl: clientLogoUrl || undefined
      });
    } else {
      createProject({
        acronym: acronym.trim().toUpperCase(),
        name,
        description,
        client,
        responsible,
        team,
        startDate,
        endDate,
        status,
        companyLogoUrl: companyLogoUrl || undefined,
        clientLogoUrl: clientLogoUrl || undefined
      });
    }
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '580px', padding: '1rem 1.25rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FolderKanban size={18} color="var(--accent-primary)" />
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {projectToEdit ? 'Editar Projeto' : 'Novo Projeto de Software'}
            </h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} style={{ padding: '0.2rem' }}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: '0.65rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Sigla *</label>
              <input
                type="text"
                className="form-input"
                required
                maxLength={5}
                placeholder="Ex.: BIB"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
                value={acronym}
                onChange={e => setAcronym(e.target.value.toUpperCase())}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Nome do Projeto *</label>
              <input
                type="text"
                className="form-input"
                required
                placeholder="Ex.: Sistema da Biblioteca Universitária"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Descrição Resumida</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="Objetivos e escopo do projeto..."
              style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Cliente / Organização</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ex: Escola ABC Ltda."
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
                value={client}
                onChange={e => setClient(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Responsável / Gerente</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ex: Thiago Mesquita"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
                value={responsible}
                onChange={e => setResponsible(e.target.value)}
              />
            </div>
          </div>

          {/* Logos Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Logo da Empresa</label>
              <input
                type="file"
                accept="image/*"
                className="form-input"
                style={{ padding: '0.25rem 0.4rem', fontSize: '0.775rem' }}
                onChange={e => handleImageUpload(e, setCompanyLogoUrl)}
              />
              {companyLogoUrl && (
                <div style={{ marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <img src={companyLogoUrl} alt="Logo Empresa" style={{ height: '24px', maxWidth: '90px', objectFit: 'contain', borderRadius: '3px', border: '1px solid var(--border-color)' }} />
                  <button type="button" className="btn btn-danger btn-sm" style={{ padding: '0.1rem 0.3rem', fontSize: '0.65rem' }} onClick={() => setCompanyLogoUrl('')}>Remover</button>
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Logo do Cliente</label>
              <input
                type="file"
                accept="image/*"
                className="form-input"
                style={{ padding: '0.25rem 0.4rem', fontSize: '0.775rem' }}
                onChange={e => handleImageUpload(e, setClientLogoUrl)}
              />
              {clientLogoUrl && (
                <div style={{ marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <img src={clientLogoUrl} alt="Logo Cliente" style={{ height: '24px', maxWidth: '90px', objectFit: 'contain', borderRadius: '3px', border: '1px solid var(--border-color)' }} />
                  <button type="button" className="btn btn-danger btn-sm" style={{ padding: '0.1rem 0.3rem', fontSize: '0.65rem' }} onClick={() => setClientLogoUrl('')}>Remover</button>
                </div>
              )}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Usuários do Sistema (separados por vírgula)</label>
            <input
              type="text"
              className="form-input"
              placeholder="Ex.: Bibliotecária, Aluno"
              style={{ padding: '0.35rem 0.5rem', fontSize: '0.825rem' }}
              value={teamInput}
              onChange={e => setTeamInput(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.65rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Data Início</label>
              <input
                type="date"
                className="form-input"
                style={{ padding: '0.3rem 0.4rem', fontSize: '0.8rem' }}
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Data Término</label>
              <input
                type="date"
                className="form-input"
                style={{ padding: '0.3rem 0.4rem', fontSize: '0.8rem' }}
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ marginBottom: '0.15rem', fontSize: '0.775rem' }}>Status</label>
              <select
                className="form-select"
                style={{ padding: '0.3rem 0.4rem', fontSize: '0.8rem' }}
                value={status}
                onChange={e => setStatus(e.target.value as ProjectStatus)}
              >
                <option value="Planning">Planejamento</option>
                <option value="In Progress">Em Andamento</option>
                <option value="Completed">Concluído</option>
                <option value="Paused">Pausado</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem' }}>
            {projectToEdit ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                style={{ padding: '0.35rem 0.75rem', gap: '0.35rem' }}
                onClick={() => {
                  deleteProject(projectToEdit.id);
                  onClose();
                }}
              >
                <Trash2 size={14} />
                <span>Excluir Projeto</span>
              </button>
            ) : <div />}

            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={onClose} style={{ padding: '0.35rem 0.75rem' }}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0.35rem 0.85rem' }}>
                {projectToEdit ? 'Salvar Alterações' : 'Criar Projeto'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
