import type { FlowStep, UseCase } from '../types/project';
import { nextUseCaseNumber, numberOfUseCase } from './acceptanceCriteria.ts';

export interface ComputedFlowStep extends FlowStep {
  displayLabel: string;
}

/**
 * Computes hierarchical step labels (e.g. 1, 2, 5, 5.1, 5.2... 6) for a flow of steps with indentation levels.
 */
export function computeHierarchicalStepLabels(steps: FlowStep[], parentPrefix?: string): ComputedFlowStep[] {
  if (!steps || steps.length === 0) return [];

  const counters: number[] = [];

  return steps.map((step, index) => {
    // Prevent first step from having level > 0
    let level = step.level || 0;
    if (index === 0) {
      level = 0;
    }

    // Clamp level so it doesn't jump more than +1 relative to previous step
    if (index > 0) {
      const prevLevel = steps[index - 1].level || 0;
      if (level > prevLevel + 1) {
        level = prevLevel + 1;
      }
    }

    // Trim counters deeper than current level
    while (counters.length > level + 1) {
      counters.pop();
    }

    // Ensure counters array has elements up to current level
    while (counters.length <= level) {
      counters.push(0);
    }

    // Increment counter at current level
    counters[level] += 1;

    // Reset any deeper levels
    for (let i = level + 1; i < counters.length; i++) {
      counters[i] = 0;
    }

    let displayLabel: string;
    if (parentPrefix) {
      displayLabel = `${parentPrefix}.${counters.join('.')}`;
    } else {
      displayLabel = counters.join('.');
    }

    return {
      ...step,
      level,
      displayLabel
    };
  });
}

/** One use case for each name, numbered in the order of the list, with the flow the student writes over. */
export const newUseCases = (names: string[], useCases: UseCase[], lastNumber?: number): UseCase[] => {
  const first = nextUseCaseNumber(useCases, lastNumber);
  return names.map((name, index) => {
    const idSeq = String(first + index).padStart(2, '0');
    return {
      id: `DCU${idSeq}`,
      code: `UC${idSeq}`,
      name,
      summary: 'Descrição sucinta do objetivo do ator ao utilizar este caso de uso.',
      actors: ['Usuário'],
      preConditions: [],
      postConditions: [],
      mainFlow: [
        { stepNumber: 1, action: 'O ator inicia a funcionalidade.' },
        { stepNumber: 2, action: 'O sistema solicita as informações.' },
        { stepNumber: 3, action: 'O ator fornece os dados e confirma.' },
        { stepNumber: 4, action: 'O sistema valida e salva o registro.' }
      ],
      alternativeFlows: [],
      linkedRequirementIds: []
    };
  });
};

/** Before the number was the highest plus one, a deletion followed by a creation repeated it. */
export const renumberUseCase = (useCases: UseCase[], index: number, lastNumber?: number): UseCase[] => {
  const idSeq = String(nextUseCaseNumber(useCases, lastNumber)).padStart(2, '0');
  return useCases.map((uc, i) => {
    if (i !== index) return uc;
    const old = numberOfUseCase(uc);
    // The criteria still typed in the postconditions follow the new number and keep their own.
    const postConditions = (uc.postConditions || []).map(line =>
      line.replace(/^(\s*\[)(\d+)(\.\d+\])/, (label, open, owner, rest) => (Number(owner) === old ? `${open}${Number(idSeq)}${rest}` : label))
    );
    return { ...uc, id: `DCU${idSeq}`, code: `UC${idSeq}`, postConditions };
  });
};

export const primaryActorOf = ({ primaryActor, actors }: Partial<Pick<UseCase, 'primaryActor' | 'actors'>>): string => primaryActor || actors?.[0] || '';

const actorNames = (text: string): string[] => text.split(/[/,]/).map(actor => actor.trim()).filter(Boolean);

/**
 * Text of the field Ator Secundário: everyone but the primary actor. It is the text as typed, plus whoever is only in the
 * list: before, the field kept the second actor and hid the others.
 */
export const secondaryActorsOf = (useCase: Partial<Pick<UseCase, 'primaryActor' | 'secondaryActor' | 'actors'>>): string => {
  const typed = useCase.secondaryActor || '';
  const shown = [...actorNames(primaryActorOf(useCase)), ...actorNames(typed)];
  const hidden = actorNames((useCase.actors || []).join(',')).filter(actor => !shown.includes(actor));
  return hidden.length === 0 ? typed : [...actorNames(typed), ...hidden].join(', ');
};

/** The two fields and the list that the documents and the diagram read, always in step. */
export const withActors = (useCase: UseCase, primaryActor: string, secondaryActor: string): UseCase => {
  const actors = Array.from(new Set([primaryActor.trim(), ...actorNames(secondaryActor)].filter(Boolean)));
  return { ...useCase, primaryActor, secondaryActor, actors: actors.length > 0 ? actors : useCase.actors };
};

/** For a name that is complete, never on each key: on the way to a longer name, a shorter one would drop somebody. */
export const withPrimaryActor = (useCase: UseCase, primaryActor: string): UseCase => {
  const secondary = secondaryActorsOf(useCase);
  const others = actorNames(secondary).filter(actor => actor !== primaryActor.trim());
  return withActors(useCase, primaryActor, others.length === actorNames(secondary).length ? secondary : others.join(', '));
};

export type ConditionField = 'preConditions' | 'postConditions';

/**
 * One condition per line. Blank lines are dropped here, when the text is saved, and not on each key:
 * dropping them while typing took away the line that Enter had just opened. The same lines change nothing.
 */
export const changeConditions = (useCase: UseCase, field: ConditionField, text: string): UseCase => {
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  return lines.join('\n') === (useCase[field] || []).join('\n') ? useCase : { ...useCase, [field]: lines };
};
