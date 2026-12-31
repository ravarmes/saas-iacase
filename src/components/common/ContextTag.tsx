import React from 'react';
import { useProject } from '../../context/ProjectContext';
import { colorOfContext } from '../../utils/domainModel';

/** The context of something, only to read. It is empty until the contexts are defined, in the Domain Model. */
export const ContextTag: React.FC<{ name: string | undefined }> = ({ name }) => {
  const { activeProject } = useProject();
  if (!name?.trim()) return null;
  return (
    <span
      title="O contexto se define no Modelo de Domínio"
      style={{ alignSelf: 'flex-start', fontSize: '0.75rem', fontWeight: 600, padding: '0.1rem 0.55rem', borderRadius: 'var(--radius-full)', color: '#0f172a', border: '1px solid #64748b', background: colorOfContext(activeProject?.domainModel, name) ?? '#e2e8f0' }}
    >
      {name}
    </span>
  );
};
