import React, { useState } from 'react';
import { ArrowRight, BookOpen, Check, Map as MapIcon, Workflow } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { DomainModel } from '../../types/project';
import { stepsDone } from '../../utils/contextSteps';
import { EMPTY_DOMAIN_MODEL } from '../../utils/domainModel';
import { CompareStep } from './CompareStep';
import { ContextMapTab } from './ContextMapTab';
import { GlossaryTab } from './GlossaryTab';
import { GroupStep } from './GroupStep';
import { NameStep } from './NameStep';
import { StateMachinesTab } from './StateMachinesTab';

type StepId = 'group' | 'compare' | 'name' | 'map';
type TabId = StepId | 'glossary' | 'states';

const STEPS: { id: StepId; label: string }[] = [
  { id: 'group', label: 'Agrupar' },
  { id: 'compare', label: 'Comparar' },
  { id: 'name', label: 'Dar nome' },
  { id: 'map', label: 'Ligar' }
];

const TABS: { id: TabId; label: string; icon: React.ReactNode; countOf: (model: DomainModel) => number }[] = [
  { id: 'glossary', label: 'Linguagem ubíqua', icon: <BookOpen size={15} />, countOf: ({ glossary }) => glossary.length },
  { id: 'states', label: 'Estados', icon: <Workflow size={15} />, countOf: ({ stateMachines }) => stateMachines.length }
];

export const DomainModelView: React.FC = () => {
  const { activeProject, examplePlace } = useProject();
  // Opens where the work stopped, and stays there while the student answers
  const [current, setCurrent] = useState<TabId>(() => examplePlace?.tab ?? STEPS[activeProject ? stepsDone(activeProject).indexOf(false) : 0]?.id ?? 'map');
  if (!activeProject) return null;

  const model = activeProject.domainModel || EMPTY_DOMAIN_MODEL;
  const done = stepsDone(activeProject);
  const stepIndex = STEPS.findIndex(({ id }) => id === current);
  const nextStep = stepIndex >= 0 ? STEPS[stepIndex + 1] : undefined;
  const open = (id: TabId) => {
    setCurrent(id);
    document.querySelector('.content-area')?.scrollTo({ top: 0 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingBottom: '2rem' }}>
      <div className="glass-panel" style={{ padding: '1.25rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.5rem', borderRadius: 'var(--radius-sm)', color: 'var(--accent-primary)' }}>
          <MapIcon size={22} />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Modelo de Domínio</h2>
            <span className="badge badge-purple" style={{ fontSize: '0.75rem' }}>{activeProject.acronym}</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            Os contextos delimitados saem dos conceitos em quatro passos. Depois, as palavras de cada contexto e os estados das entidades.
          </p>
        </div>
      </div>

      <div role="tablist" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        {STEPS.map(({ id, label }, i) => (
          <React.Fragment key={id}>
            {i > 0 && <ArrowRight size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />}
            <button role="tab" aria-selected={current === id} className={`btn btn-sm ${current === id ? 'btn-primary' : 'btn-outline'}`} onClick={() => open(id)}>
              <span>{i + 1}</span>
              <span>{label}</span>
              {done[i] && <Check size={14} aria-label="feito" />}
            </button>
          </React.Fragment>
        ))}
        <span aria-hidden="true" style={{ width: '1px', height: '24px', background: 'var(--border-color)', margin: '0 0.35rem' }} />
        {TABS.map(({ id, label, icon, countOf }) => (
          <button key={id} role="tab" aria-selected={current === id} className={`btn btn-sm ${current === id ? 'btn-primary' : 'btn-outline'}`} onClick={() => open(id)}>
            {icon}
            <span>{label}</span>
            {countOf(model) > 0 && <span style={{ opacity: 0.8 }}>{countOf(model)}</span>}
          </button>
        ))}
      </div>

      {current === 'group' && <GroupStep project={activeProject} />}
      {current === 'compare' && <CompareStep project={activeProject} />}
      {current === 'name' && <NameStep project={activeProject} />}
      {current === 'map' && <ContextMapTab project={activeProject} />}
      {current === 'glossary' && <GlossaryTab project={activeProject} />}
      {current === 'states' && <StateMachinesTab project={activeProject} />}

      {nextStep && (
        <button className="btn btn-outline" style={{ alignSelf: 'flex-end' }} onClick={() => open(nextStep.id)}>
          <span>Passo {stepIndex + 2}: {nextStep.label.toLowerCase()}</span>
          <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
};
