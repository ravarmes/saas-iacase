import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { DomainConcept, DomainConceptCategory } from '../../types/project';
import { CONCEPT_OPERATIONS } from '../../utils/requirementPlan';

interface ConceptPlanDialogProps {
  /** The ones that have no requirement yet. */
  concepts: DomainConcept[];
  onConfirm: (isWanted: (concept: DomainConcept, verb: string) => boolean) => void;
  onClose: () => void;
}

const SECTIONS: { kind: DomainConceptCategory; title: string; hint: string }[] = [
  { kind: 'Cadastro', title: 'Cadastros', hint: 'Quase sempre as quatro. O que vem pronto de outro sistema só se visualiza.' },
  {
    kind: 'Processo',
    title: 'Processos',
    hint: 'O que acontece uma vez e pronto, como uma devolução, costuma ter só o Inserir. Excluir é para o que foi lançado por engano. Depois de criar, acrescente o que só o seu negócio faz, como renovar, e o Cancelar, se o registro continua à vista como cancelado.'
  }
];

/** The operations each concept will have, before the requirements exist: unticking one here is quicker than deleting it there. */
export const ConceptPlanDialog: React.FC<ConceptPlanDialogProps> = ({ concepts, onConfirm, onClose }) => {
  const [unwanted, setUnwanted] = useState<Set<string>>(new Set());
  const keyOf = ({ id }: DomainConcept, verb: string): string => `${id}|${verb}`;
  const isWanted = (concept: DomainConcept, verb: string): boolean => !unwanted.has(keyOf(concept, verb));
  const verbsOf = ({ category }: DomainConcept): string[] => CONCEPT_OPERATIONS[category].map(({ verb }) => verb);
  const choose = (concept: DomainConcept, verbs: string[], isChosen: boolean) =>
    setUnwanted(current => {
      const next = new Set(current);
      verbs.forEach(verb => (isChosen ? next.delete(keyOf(concept, verb)) : next.add(keyOf(concept, verb))));
      return next;
    });
  const total = concepts.reduce((sum, concept) => sum + verbsOf(concept).filter(verb => isWanted(concept, verb)).length, 0);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" role="dialog" aria-label="Gerar requisitos por conceitos" onClick={e => e.stopPropagation()} style={{ maxWidth: '760px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles color="var(--accent-primary)" size={20} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Gerar requisitos por conceitos</h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar">✕</button>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem', overflowY: 'auto' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            Cada operação marcada vira um requisito. Desmarque a que o negócio não tem. Visualizar já lista, filtra e abre um registro.
          </p>
          {SECTIONS.map(({ kind, title, hint }) => {
            const ofKind = concepts.filter(({ category }) => category === kind);
            if (ofKind.length === 0) return null;
            return (
              <section key={kind}>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>{title}</h4>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.15rem 0 0.5rem' }}>{hint}</p>
                {ofKind.map(concept => {
                  const verbs = verbsOf(concept);
                  const isFull = verbs.every(verb => isWanted(concept, verb));
                  return (
                    <fieldset key={concept.id} style={{ border: 'none', borderTop: '1px solid var(--border-color)', padding: '0.5rem 0', margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem 1rem', fontSize: '0.875rem' }}>
                      <legend style={{ float: 'left', width: '190px', padding: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{concept.name}</legend>
                      {verbs.map(verb => (
                        <label key={verb} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={isWanted(concept, verb)} onChange={e => choose(concept, [verb], e.target.checked)} />
                          {verb}
                        </label>
                      ))}
                      <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto', padding: '0.1rem 0.5rem', fontSize: '0.75rem' }} aria-label={`${isFull ? 'Desmarcar' : 'Marcar'} as operações de ${concept.name}`} onClick={() => choose(concept, verbs, !isFull)}>
                        {isFull ? 'Desmarcar' : 'Marcar'} todas
                      </button>
                    </fieldset>
                  );
                })}
              </section>
            );
          })}
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
          <button className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={total === 0} onClick={() => onConfirm(isWanted)}>
            <Sparkles size={16} />
            <span>{total === 0 ? 'Nada escolhido' : `Criar ${total} ${total === 1 ? 'requisito' : 'requisitos'}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
