import React from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { sampleProject } from '../data/sampleProject';

/**
 * The library example is the first thing a newcomer sees, and it opens in the place of their own project. Both teams that tried the
 * process stopped here: nothing said that what they wrote would go to the example, nor how to go back.
 */
export const SampleNotice: React.FC<{ onNewProject: () => void }> = ({ onNewProject }) => {
  const { projects, activeProject, setActiveProjectId, collaborationProject, examplePlace } = useProject();
  if (examplePlace) {
    return (
      <section aria-label="Projeto de exemplo" className="sample-notice">
        <span>
          <strong>Este é o exemplo, a biblioteca.</strong> Pode mexer à vontade: o que você mudar aqui não é guardado, e o seu projeto continua como está.
        </span>
      </section>
    );
  }
  // A group may work on the example on purpose: then it is their project
  if (activeProject?.id !== sampleProject.id || collaborationProject?.id === sampleProject.id) return null;
  const mine = projects.filter(({ id }) => id !== sampleProject.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  return (
    <section aria-label="Projeto de exemplo" className="sample-notice">
      <span>
        <strong>Este é o exemplo, a biblioteca.</strong> O que você escrever aqui não vai para o seu projeto.
      </span>
      {mine ? (
        <button className="btn btn-outline btn-sm" onClick={() => setActiveProjectId(mine.id)}>
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Voltar para {mine.acronym}</span>
        </button>
      ) : (
        <button className="btn btn-outline btn-sm" onClick={onNewProject}>
          <Plus size={14} aria-hidden="true" />
          <span>Criar o meu projeto</span>
        </button>
      )}
    </section>
  );
};
