import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { DiagramData, Project } from '../../types/project';
import { applyClassPlan, planClasses, planLines } from '../../utils/classModel';
import { listOf } from '../../utils/businessRules';

interface ClassPlanDialogProps {
  project: Project;
  /** The conceptual model gets the names only. */
  part?: 'conceptualModel' | 'classDiagram';
  /** Only the class of this concept, when it is opened from the fields of a prototype. */
  concept?: string;
  onClose: () => void;
}

const row: React.CSSProperties = { display: 'flex', alignItems: 'baseline', gap: '0.6rem', cursor: 'pointer', fontSize: '0.85rem' };
const hintStyle: React.CSSProperties = { color: 'var(--text-muted)', fontSize: '0.78rem' };
const mono: React.CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: '0.8rem', whiteSpace: 'nowrap' };

/**
 * Shows the classes, attributes and lines that the conceptual model, the concepts and the prototype fields suggest, before
 * anything is created. A field is what the person sees, and an attribute is what the class keeps: the student decides.
 */
export const ClassPlanDialog: React.FC<ClassPlanDialogProps> = ({ project, part = 'classDiagram', concept, onClose }) => {
  const { updateConceptualModel, updateClassDiagram } = useProject();
  // Only the lines the person touched: the suggestion of the others may change while the dialog is open
  const [choices, setChoices] = useState<Map<string, boolean>>(new Map());
  const isConceptual = part === 'conceptualModel';
  const inputWith = (classDiagram: DiagramData) => ({ ...project, classDiagram, conceptualModel: isConceptual ? undefined : project.conceptualModel });
  const input = inputWith(project[part]);
  const isSameConcept = (name: string): boolean => name.trim().toLowerCase() === concept?.trim().toLowerCase();
  const plan = planClasses(input).filter(planned => concept === undefined || isSameConcept(planned.concept));

  const isChosen = ({ key, isSuggested }: { key: string; isSuggested: boolean }): boolean => choices.get(key) ?? isSuggested;
  const choose = (key: string, isWanted: boolean) => setChoices(current => new Map(current).set(key, isWanted));

  const chosenClasses = plan.filter(isChosen);
  const willBeThere = ({ key, existingId }: { key: string; existingId?: string }): boolean => !!existingId || chosenClasses.some(planned => planned.key === key);
  // Opened from one concept, only the lines that already have the other class to reach
  const lines = planLines(input).filter(({ ends }) => ends.every(end => !!end.existingId || plan.some(({ key }) => key === end.key)));
  const added = chosenClasses.filter(planned => !planned.existingId).length;
  const attributes = chosenClasses.flatMap(planned => planned.attributes.filter(isChosen)).length;
  const newLines = lines.filter(line => isChosen(line) && line.ends.every(willBeThere)).length;
  const summary = listOf(
    [
      added > 0 && `${added} ${added > 1 ? 'classes' : 'classe'}`,
      attributes > 0 && `${attributes} ${attributes > 1 ? 'atributos' : 'atributo'}`,
      newLines > 0 && `${newLines} ${newLines > 1 ? 'linhas' : 'linha'}`
    ].filter((text): text is string => !!text)
  );

  const handleConfirm = () => {
    const chosenKeys = new Set([...plan.flatMap(planned => [planned, ...planned.attributes]), ...lines].filter(isChosen).map(({ key }) => key));
    const update = isConceptual ? updateConceptualModel : updateClassDiagram;
    update(current => applyClassPlan(inputWith(current), plan, chosenKeys, lines));
    onClose();
  };

  const title = isConceptual ? 'Trazer os conceitos' : 'Gerar as classes';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" role="dialog" aria-label={title} onClick={e => e.stopPropagation()} style={{ maxWidth: '760px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles color="var(--accent-primary)" size={20} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>{title}</h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', overflowY: 'auto' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            {isConceptual
              ? 'Uma classe para cada conceito, só com o nome. As linhas entre elas são com você, e os atributos vêm depois, no Diagrama de Classes.'
              : 'As classes e as linhas vêm do modelo conceitual, e os atributos vêm dos campos dos protótipos. Na dúvida, aceite o que veio marcado: tudo se corrige depois no desenho, e a IA completa os métodos e os agregados.'}
          </p>
          {plan.map(planned => (
            <div key={planned.key} style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.6rem 0.8rem' }}>
              <label style={row}>
                <input type="checkbox" checked={isChosen(planned)} onChange={e => choose(planned.key, e.target.checked)} />
                <strong>{planned.name}</strong>
                <span style={hintStyle}>{[planned.context, planned.existingId ? 'já está no diagrama' : 'classe nova', planned.hint].filter(Boolean).join(' · ')}</span>
              </label>
              {planned.attributes.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', margin: '0.45rem 0 0 1.6rem', opacity: isChosen(planned) ? 1 : 0.5 }}>
                  {planned.attributes.map(attribute => (
                    <label key={attribute.key} style={row}>
                      <input type="checkbox" disabled={!isChosen(planned)} checked={isChosen(attribute)} onChange={e => choose(attribute.key, e.target.checked)} />
                      <span style={mono}>{attribute.name}: {attribute.type}</span>
                      <span style={hintStyle}>{[attribute.field && `campo "${attribute.field}"`, attribute.hint].filter(Boolean).join(' · ')}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
          {lines.length > 0 && (
            <div style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.6rem 0.8rem' }}>
              <strong style={{ fontSize: '0.85rem' }}>Linhas do modelo conceitual</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginTop: '0.45rem' }}>
                {lines.map(line => {
                  const canDraw = line.ends.every(willBeThere);
                  return (
                    <label key={line.key} style={{ ...row, opacity: canDraw ? 1 : 0.5 }}>
                      <input type="checkbox" disabled={!canDraw} checked={canDraw && isChosen(line)} onChange={e => choose(line.key, e.target.checked)} />
                      <span style={mono}>{line.text}</span>
                      {line.hint && <span style={hintStyle}>{line.hint}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {plan.length === 0 && lines.length === 0 && (
            <p style={{ fontSize: '0.875rem' }}>
              {(project.domainConcepts || []).length === 0
                ? 'O projeto ainda não tem conceitos de domínio.'
                : isConceptual
                  ? 'O modelo conceitual já tem uma classe para cada conceito.'
                  : 'O diagrama já tem tudo o que o modelo conceitual e os campos dos protótipos sugerem.'}
            </p>
          )}
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
          <button className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={!summary} onClick={handleConfirm}>
            <Sparkles size={16} />
            <span>{summary ? `Criar ${summary}` : 'Nada escolhido'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
