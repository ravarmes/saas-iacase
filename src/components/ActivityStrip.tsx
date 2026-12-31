import React, { useState } from 'react';
import { AlertTriangle, BookOpen, Check, CheckCircle2, ChevronDown, ChevronUp, Copy, MessageSquare } from 'lucide-react';
import { useProject, type ActiveView } from '../context/ProjectContext';
import { sampleProject } from '../data/sampleProject';
import { canOpenFolder } from '../services/repositoryFolder';
import { ACTIVITIES_OF_VIEW, type Activity } from '../utils/activities';
import { projectFileLine } from '../utils/projectFileLine';
import { useProjectFiles } from './repository/RepositoryFilesContext';

const STORAGE_KEY = 'iacase_activity_strip_v4';

const Phrase: React.FC<{ activity: Activity }> = ({ activity: { phrase, brings } }) => {
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phrase);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      prompt('Copie a frase:', phrase);
    }
  };
  return (
    <button className="btn btn-outline btn-sm" onClick={copy} title={`Copiar a frase para o chat do agente: ${brings}`} style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
      <MessageSquare size={14} aria-hidden="true" />
      <span>{phrase}</span>
      {isCopied ? <Check size={14} aria-label="copiada" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
};

const TONES = { ok: 'var(--accent-success)', attention: 'var(--accent-warning)', problem: 'var(--accent-danger)' };

/** The AI works on the file of the repository. Said here, beside the phrase, because this is where the person leaves for the chat. */
const FileLine: React.FC<{ isShort: boolean }> = ({ isShort }) => {
  const { activeProjectId, collaborationProject } = useProject();
  const { views, reconnect, setStep } = useProjectFiles();
  // The example has its own notice, and it does not go to a repository, unless it is what the group works on
  if (!activeProjectId || (activeProjectId === sampleProject.id && collaborationProject?.id !== sampleProject.id)) return null;
  const { tone, text, action } = projectFileLine(views[activeProjectId], canOpenFolder());
  if (isShort && tone === 'ok') return null;
  const act = () => {
    if (action?.does === 'reconnect') void reconnect(activeProjectId);
    else setStep({ name: action?.does === 'details' ? 'linked' : 'open' });
  };
  return (
    <div className="activity-file" role="status">
      {tone === 'ok' ? <CheckCircle2 size={14} color={TONES.ok} aria-hidden="true" /> : <AlertTriangle size={14} color={TONES[tone]} aria-hidden="true" />}
      <span style={{ flex: '0 1 auto', fontWeight: tone === 'ok' ? 400 : 600 }}>{text}</span>
      {action && (
        <button className="btn btn-outline btn-sm" onClick={act} style={{ whiteSpace: 'nowrap', color: TONES[tone], borderColor: TONES[tone] }}>
          {action.label}
        </button>
      )}
    </div>
  );
};

/** On top of every screen of the process: which activity this is, what is done here and what is asked in the chat. */
export const ActivityStrip: React.FC<{ view: ActiveView }> = ({ view }) => {
  const [isShort, setIsShort] = useState(() => localStorage.getItem(STORAGE_KEY) === 'short');
  const activities = ACTIVITIES_OF_VIEW[view];
  if (!activities) return null;
  const toggle = () => {
    localStorage.setItem(STORAGE_KEY, isShort ? 'long' : 'short');
    setIsShort(!isShort);
  };

  return (
    <section aria-label="Atividade do processo" className="activity-strip">
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: isShort ? '0.15rem' : '0.7rem' }}>
        {activities.map(activity => (
          <div key={activity.number} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem 1rem', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 380px', minWidth: 0 }}>
              <strong style={{ fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--accent-primary)' }}>Atividade {activity.number}</span> · {activity.name}
              </strong>
              {!isShort && <div style={{ fontSize: '0.825rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{activity.here}</div>}
            </div>
            {!isShort && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>No chat da IA:</span>
                <Phrase activity={activity} />
                <a className="btn btn-outline btn-sm" href={activity.guide} target="_blank" rel="noreferrer" title={`Abrir o guia da atividade ${activity.number} em outra aba`}>
                  <BookOpen size={14} aria-hidden="true" />
                  <span>Guia</span>
                </a>
              </div>
            )}
          </div>
        ))}
        <FileLine isShort={isShort} />
      </div>
      <button className="btn btn-outline btn-sm" onClick={toggle} aria-expanded={!isShort} aria-label={isShort ? 'Mostrar o que fazer nesta atividade' : 'Recolher'} title={isShort ? 'Mostrar o que fazer nesta atividade' : 'Recolher'} style={{ padding: '0.25rem 0.4rem', alignSelf: 'flex-start' }}>
        {isShort ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
    </section>
  );
};
