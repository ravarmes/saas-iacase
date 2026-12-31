import React from 'react';
import { Upload } from 'lucide-react';
import type { Project } from '../../types/project';
import { isOlderThan } from '../../utils/projectImport';

interface ImportProjectModalProps {
  /** The project read from the file. */
  incoming: Project;
  /** The one that is already here and looks like the same project. */
  existing: Project;
  /** In a live session, replacing the open project changes it for the whole group. */
  isShared: boolean;
  onReplace: () => void;
  onAddAnother: () => void;
  onCancel: () => void;
}

/** The date of the last change of a project, as the student reads it. */
export const whenOf = ({ updatedAt }: Project): string => {
  const date = new Date(updatedAt);
  return Number.isNaN(date.getTime()) ? 'sem data' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

export const ImportProjectModal: React.FC<ImportProjectModalProps> = ({ incoming, existing, isShared, onReplace, onAddAnother, onCancel }) => (
  <div className="modal-overlay" onClick={onCancel}>
    <div
      className="modal-content"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-project-title"
      onClick={e => e.stopPropagation()}
      style={{ maxWidth: '520px', padding: '1.5rem' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem', color: 'var(--accent-primary)' }}>
        <Upload size={24} />
        <h3 id="import-project-title" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
          Este projeto já existe aqui
        </h3>
      </div>
      <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '0.75rem', lineHeight: 1.5 }}>
        Substituir <strong style={{ color: 'var(--text-primary)' }}>{existing.acronym} {existing.name}</strong> pelo do arquivo? O que só
        está no projeto daqui se perde.
      </p>
      <ul style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0 0 1rem', paddingLeft: '1.25rem', lineHeight: 1.6 }}>
        <li>Do arquivo: mudado em {whenOf(incoming)}</li>
        <li>O daqui: mudado em {whenOf(existing)}</li>
      </ul>
      {isOlderThan(incoming, existing) && (
        <p style={{ fontSize: '0.875rem', color: 'var(--accent-warning)', fontWeight: 600, marginBottom: '1rem' }}>
          O do arquivo é mais antigo que o daqui.
        </p>
      )}
      {isShared && (
        <p style={{ fontSize: '0.875rem', color: 'var(--accent-warning)', fontWeight: 600, marginBottom: '1rem' }}>
          Há uma sessão ao vivo aberta: a troca vale para o grupo todo.
        </p>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
        <button className="btn btn-outline" onClick={onCancel}>Cancelar</button>
        <button className="btn btn-outline" onClick={onAddAnother}>Importar como outro</button>
        <button className="btn btn-primary" onClick={onReplace}>Substituir</button>
      </div>
    </div>
  </div>
);
