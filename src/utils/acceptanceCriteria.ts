import type { AcceptanceCriterion, AlternativeFlow, Project, UseCase } from '../types/project';

/**
 * Acceptance criteria of a use case: the bridge between the description of the use case and the
 * automated tests. The spec of the student's repository is generated from them, and each test cites
 * its criterion as [3.2], the second criterion of UC03. That is why a number is never recalculated, nor given
 * again after a deletion: the old test would pass for a criterion it does not check.
 */

const MAIN_FLOW = 'main';
const RULE = 'rule';
/** What the tool writes in a new use case for the student to replace: never good enough for a criterion. */
export const DEFAULT_POSTCONDITION = 'Ação concluída com sucesso e dados registrados.';
export const DEFAULT_FLOW_TITLE = 'Fluxo Alternativo / Desvio';
export const DEFAULT_FLOW_STEP = 'Desvio no passo do fluxo principal.';
const PLACEHOLDERS = [DEFAULT_POSTCONDITION, DEFAULT_FLOW_TITLE, DEFAULT_FLOW_STEP];

const LEGACY_LINE = /^\s*\[(\d+)\.(\d+)\]\s*(.*)$/;

/** UC03 is 3. Falls back to the id (DCU03) for projects saved without a code. */
export const numberOfUseCase = (useCase: Pick<UseCase, 'code' | 'id'>): number =>
  Number(/\d+/.exec(useCase.code || '')?.[0] ?? /\d+/.exec(useCase.id || '')?.[0] ?? 0);

/** Highest number ever used plus one. `lastNumber` is the project's `lastUseCaseNumber`. */
export const nextUseCaseNumber = (useCases: UseCase[], lastNumber = 0): number =>
  Math.max(0, lastNumber, ...useCases.map(numberOfUseCase)) + 1;

/** What the project has to remember when the use case with the highest number is deleted. */
export const withLastUseCaseNumber = (
  lastNumber: number | undefined,
  before: UseCase[],
  after: UseCase[]
): Pick<Project, 'lastUseCaseNumber'> => {
  const highest = nextUseCaseNumber(before, lastNumber) - 1;
  return highest > (lastNumber ?? 0) && highest >= nextUseCaseNumber(after) ? { lastUseCaseNumber: highest } : {};
};

export const criterionLabel = (useCase: UseCase, criterion: AcceptanceCriterion): string =>
  `[${numberOfUseCase(useCase)}.${criterion.number}]`;

const hasLegacyCriteria = (useCase: UseCase): boolean => (useCase.postConditions || []).some(line => LEGACY_LINE.test(line));

const highestCriterion = (useCase: UseCase): number =>
  Math.max(0, useCase.lastCriterionNumber ?? 0, ...(useCase.acceptanceCriteria || []).map(c => c.number));

/** Highest number ever used plus one, counting the criteria still typed in the postconditions: they keep theirs when moved. */
const nextCriterionNumber = (useCase: UseCase): number => {
  const legacy = (useCase.postConditions || [])
    .map(line => LEGACY_LINE.exec(line))
    .filter(match => match !== null)
    .filter(([, owner]) => Number(owner) === numberOfUseCase(useCase))
    .map(([, , number]) => Number(number));
  return Math.max(highestCriterion(useCase), ...legacy) + 1;
};

/** Changes the criteria and remembers the highest number, if the criterion that had it is gone. */
export const withCriteria = (useCase: UseCase, acceptanceCriteria: AcceptanceCriterion[]): UseCase => {
  const highest = highestCriterion(useCase);
  const isGone = highest > (useCase.lastCriterionNumber ?? 0) && acceptanceCriteria.every(c => c.number < highest);
  return { ...useCase, acceptanceCriteria, ...(isGone && { lastCriterionNumber: highest }) };
};

export const newCriterion = (useCase: UseCase): AcceptanceCriterion => ({
  number: nextCriterionNumber(useCase),
  given: '',
  when: '',
  then: '',
  rules: ''
});

const trimEnds = (text: string): string => (text || '').trim().replace(/[\s.,;:]+$/, '');

/**
 * The keyword is printed by the document, so it is dropped when the student types it too ("Dado um aluno").
 * "Dados" may be a noun ("dados inválidos"): there it only goes when a number or an article follows.
 * The skeleton of the course repeats this rule and the next ones in ferramentas/lib/specs.mjs.
 */
export const cleanGiven = (text: string): string =>
  trimEnds(text).replace(/^(dad[oa]\s+|dadas\s+|dados\s+(?=(os|dois|tr[êe]s|v[áa]rios|alguns|\d)\b))/i, '');
export const cleanWhen = (text: string): string => trimEnds(text).replace(/^quando\s+/i, '');
export const cleanThen = (text: string): string => trimEnds(text).replace(/^ent[ãa]o\s*,?\s+/i, '');

/** "Dado um aluno", "Dada uma obra", "Dados dois alunos": agrees with the word that opens the sentence. */
export const givenKeyword = (given: string): string => {
  const first = /^\S+/.exec(cleanGiven(given))?.[0].toLowerCase() ?? '';
  if (['uma', 'a', 'nenhuma'].includes(first)) return 'Dada';
  if (['duas', 'as', 'várias', 'algumas'].includes(first)) return 'Dadas';
  if (['dois', 'os', 'três', 'vários', 'alguns'].includes(first)) return 'Dados';
  return 'Dado';
};

export const criterionSentence = (criterion: AcceptanceCriterion): string => {
  const rules = trimEnds(criterion.rules || '');
  return (
    `${givenKeyword(criterion.given)} ${cleanGiven(criterion.given)}, quando ${cleanWhen(criterion.when)}, ` +
    `então ${cleanThen(criterion.then)}${rules ? ` (${rules})` : ''}.`
  );
};

const flowName = (flow: AlternativeFlow): string => `${flow.code || `${flow.refStepNumber || 1}a`}`;

/** What the criterion checks, by name. Null when nothing was chosen or the flow no longer exists. */
export const describeOrigin = (useCase: UseCase, origin: string | undefined): string | null => {
  if (origin === MAIN_FLOW) return 'Fluxo principal';
  if (origin === RULE) return 'Regra ou limite';
  const flow = (useCase.alternativeFlows || []).find(f => f.id === origin);
  return flow ? `Fluxo ${flowName(flow)}: ${flow.title}` : null;
};

/** The choices of the "Verifica" field, in reading order. */
export const originOptions = (useCase: UseCase): { value: string; label: string }[] =>
  [MAIN_FLOW, ...(useCase.alternativeFlows || []).map(f => f.id), RULE].map(value => ({
    value,
    label: describeOrigin(useCase, value) as string
  }));

const lowerFirst = (text: string): string => (/^[A-ZÀ-Ý][a-zà-ÿ\s]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

/** Splits "O sistema recusa (RN-01)." into the sentence and the rules it cites. */
const splitRules = (text: string): { text: string; rules: string } => {
  const rules = Array.from(new Set(text.match(/RN-?\d+/g) || [])).join(', ');
  return { text: trimEnds(text.replace(/\s*\((?=[^()]*RN-?\d)[^()]*\)/g, '')), rules };
};

const joinSentences = (sentences: string[]): string =>
  sentences.filter(s => !PLACEHOLDERS.includes(s)).map(s => lowerFirst(trimEnds(s))).filter(Boolean).join(' e ');

/** "O aluno deve estar cadastrado" is a demand; as the starting point of a test it reads "o aluno está cadastrado". */
const asFact = (text: string): string =>
  text.replace(/\bdevem estar\b/g, 'estão').replace(/\bdeve estar\b/g, 'está').replace(/\bdeve ser\b/g, 'é').replace(/\bdeve possuir\b/g, 'possui');

/** Criteria brought from the postconditions, or whose flow was deleted, do not say yet what they check. */
const hasUnassigned = (useCase: UseCase): boolean =>
  (useCase.acceptanceCriteria || []).some(c => !describeOrigin(useCase, c.origin));

/**
 * One criterion for each flow that has none, filled with what the flow already says. "Quando" stays
 * empty on purpose: which action triggers the test is the part the student has to think about.
 */
export const suggestCriteria = (useCase: UseCase): AcceptanceCriterion[] => {
  // The flow that seems uncovered may be the one an unassigned or still unmoved criterion checks: suggesting would duplicate it.
  if (hasUnassigned(useCase) || hasLegacyCriteria(useCase)) return [];
  const existing = useCase.acceptanceCriteria || [];
  const covered = new Set(existing.map(c => c.origin));
  const drafts: Omit<AcceptanceCriterion, 'number'>[] = [];

  if (!covered.has(MAIN_FLOW)) {
    const outcome = splitRules(joinSentences(useCase.postConditions || []));
    const context = splitRules(joinSentences(useCase.preConditions || []));
    const given = context.text ? `que ${asFact(context.text)}` : '';
    drafts.push({ origin: MAIN_FLOW, given, when: '', then: outcome.text, rules: outcome.rules || context.rules });
  }
  (useCase.alternativeFlows || []).forEach(flow => {
    if (covered.has(flow.id)) return;
    const title = splitRules(joinSentences([flow.title]));
    const reaction = splitRules(joinSentences([flow.steps?.[0]?.action || '']));
    drafts.push({
      origin: flow.id,
      given: title.text,
      when: '',
      then: reaction.text,
      rules: reaction.rules || title.rules
    });
  });

  const first = nextCriterionNumber(useCase);
  return drafts.map((draft, index) => ({ number: first + index, ...draft }));
};

/** What is still missing, in the words the student reads. It warns and never blocks. */
export const findCriteriaIssues = (useCase: UseCase): string[] => {
  const criteria = useCase.acceptanceCriteria || [];
  const covered = new Set(criteria.map(c => c.origin));
  const issues: string[] = [];

  if (!(useCase.context || '').trim()) issues.push('Diga a que contexto este caso de uso pertence.');
  if (!(useCase.mainFlow || []).some(step => (step.action || '').trim())) issues.push('O fluxo principal ainda não tem passos.');
  if (!hasUnassigned(useCase)) {
    if (!covered.has(MAIN_FLOW)) issues.push('O fluxo principal ainda não tem critério.');
    (useCase.alternativeFlows || []).forEach(flow => {
      if (!covered.has(flow.id)) issues.push(`O fluxo ${flowName(flow)} (${flow.title}) ainda não tem critério.`);
    });
  }
  criteria.forEach(criterion => {
    const missing = [
      !cleanGiven(criterion.given) && '"dado"',
      !cleanWhen(criterion.when) && '"quando"',
      !cleanThen(criterion.then) && '"então"'
    ].filter(Boolean);
    if (missing.length > 0) issues.push(`${criterionLabel(useCase, criterion)} está incompleto: falta ${missing.join(' e ')}.`);
    if (!describeOrigin(useCase, criterion.origin)) issues.push(`Diga o que ${criterionLabel(useCase, criterion)} verifica.`);
  });
  return issues;
};

/** Criteria typed in the postconditions, from before this field existed. */
export const countLegacyCriteria = (useCases: UseCase[]): number =>
  useCases.reduce((total, uc) => total + (uc.postConditions || []).filter(line => LEGACY_LINE.test(line)).length, 0);

const parseSentence = (sentence: string): Omit<AcceptanceCriterion, 'number'> => {
  const rulesAtEnd = /\s*\(([^()]*RN-?\d[^()]*)\)[\s.]*$/.exec(sentence);
  const body = rulesAtEnd ? sentence.slice(0, rulesAtEnd.index) : sentence;
  const rules = rulesAtEnd ? rulesAtEnd[1].trim() : '';
  const parts = /^\s*(dad[oa]s?\s+.+?),?\s+quando\s+(.+?),?\s+ent[ãa]o,?\s+(.+)$/is.exec(body);
  if (!parts) return { given: '', when: '', then: trimEnds(body), rules };
  // "Dados inválidos" keeps its first word, which is not the keyword there.
  return { given: cleanGiven(parts[1]).replace(/^Dados\b/, 'dados'), when: trimEnds(parts[2]), then: trimEnds(parts[3]), rules };
};

/** A criterion typed in several lines ("Dado…", "quando…", "então…") becomes one line again. */
const joinBrokenLines = (lines: string[]): string[] =>
  lines.reduce<string[]>((joined, line) => {
    const previous = joined[joined.length - 1] ?? '';
    // A criterion that already has its "quando" is complete: what follows is a real postcondition.
    const continues =
      LEGACY_LINE.test(previous) &&
      ((/^\s*quando\b/i.test(line) && !/\bquando\b/i.test(previous)) || (/^\s*ent[ãa]o\b/i.test(line) && !/\bent[ãa]o\b/i.test(previous)));
    return continues ? [...joined.slice(0, -1), `${previous.trimEnd()} ${line.trim()}`] : [...joined, line];
  }, []);

/**
 * Moves the "[1.2] Dado…" lines out of the postconditions. The number is kept when it belongs to this
 * use case and is free, because tests may already cite it. The origin is left for the student to choose.
 */
export const moveLegacyCriteria = (useCase: UseCase): UseCase => {
  if (!hasLegacyCriteria(useCase)) return useCase;
  const lines = joinBrokenLines(useCase.postConditions);
  const legacy = lines.map(line => LEGACY_LINE.exec(line)).filter(match => match !== null);

  const existing = useCase.acceptanceCriteria || [];
  const taken = new Set(existing.map(c => c.number));
  const moved = legacy.map(([, owner, number, sentence]) => {
    const keeps = Number(owner) === numberOfUseCase(useCase) && !taken.has(Number(number));
    if (keeps) taken.add(Number(number));
    return { number: keeps ? Number(number) : 0, ...parseSentence(sentence) };
  });
  let next = Math.max(useCase.lastCriterionNumber ?? 0, ...taken) + 1;
  const numbered = moved.map(criterion => (criterion.number > 0 ? criterion : { ...criterion, number: next++ }));

  return {
    ...useCase,
    postConditions: lines.filter(line => !LEGACY_LINE.test(line)),
    acceptanceCriteria: [...existing, ...numbered].sort((a, b) => a.number - b.number)
  };
};
