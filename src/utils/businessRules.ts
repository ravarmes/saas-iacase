import type {
  BusinessRule,
  BusinessRuleType,
  FunctionalRequirement,
  Project,
  RequirementsDocument,
  SupplementaryRequirement,
  UseCase
} from '../types/project';
import { criterionLabel } from './acceptanceCriteria.ts';
import { changeById, mergeEdited } from './arrayUtils.ts';
import { findRequirementAgain } from './requirementsUtils.ts';

/**
 * The business rules of the Requirements Document. A rule holds even without the software, so it is not a
 * requirement: it has a list of its own, is stated once, and requirements and acceptance criteria point to it by
 * number. The skeleton of the course copies to each spec the rules its criteria cite (ferramentas/lib/specs.mjs).
 */

export const RULE_TYPES: { value: BusinessRuleType; hint: string }[] = [
  { value: 'Fato', hint: 'diz o que é verdade no negócio: todo empréstimo tem um aluno e um exemplar' },
  { value: 'Restrição', hint: 'limita o que se pode fazer: cada aluno mantém no máximo 3 empréstimos ativos' },
  { value: 'Ativador de ação', hint: 'manda fazer algo quando uma condição vale: se a obra tem fila, o exemplar devolvido fica separado para o primeiro' },
  { value: 'Inferência', hint: 'tira um fato novo de uma condição: empréstimo com o prazo vencido está em atraso' },
  { value: 'Cálculo', hint: 'diz como se chega a um valor: a multa é de R$ 1,00 por dia de atraso' }
];

const ruleId = (digits: string | number): string => `RN-${String(Number(digits)).padStart(2, '0')}`;
const ruleNumber = (id: string): number => Number(/\d+/.exec(id)?.[0] ?? 0);
const byNumber = (a: string, b: string): number => ruleNumber(a) - ruleNumber(b);
const unique = (ids: string[]): string[] => Array.from(new Set(ids));
const CITATION = /\bRN\s*[-–—]?\s*(\d+)/gi;
/** A project may come from a JSON edited by hand: what is not a text cites nothing. */
const citationsIn = (text: unknown): string[] => (typeof text === 'string' ? Array.from(text.matchAll(CITATION), match => ruleId(match[1])) : []);

/** A piece of the "Regra" field: the rules it cites and what was written around them, as "só para professor" in "RN-02 (só para professor)". */
interface CitationPiece {
  separator: string;
  text: string;
  ids: string[];
  note: string;
}

const withoutCitations = (text: string, isCitation: (id: string) => boolean): string =>
  text.replace(CITATION, (citation, digits) => (isCitation(ruleId(digits)) ? '' : citation)).replace(/^[\s:;.—–-]+|\s+$/g, '');

/**
 * "RN-01, 02 e 03" cites three rules; in "RN-05, 14 dias" the second number is not one, nor is it in "RNF-05".
 * The skeleton of the course reads this field in the same way (`regrasCitadas`, in ferramentas/lib/specs.mjs).
 */
const splitCitations = (text: string | undefined): CitationPiece[] => {
  const parts = ['', ...(text || '').trim().split(/(\s*[,;/]\s*|\s+e\s+)/i)];
  const pieces: CitationPiece[] = [];
  let followsRule = true;
  for (let i = 0; i < parts.length; i += 2) {
    const piece = (parts[i + 1] || '').trim();
    if (!piece) continue;
    const isBareNumber: boolean = followsRule && /^\d+$/.test(piece);
    const ids: string[] = isBareNumber ? [ruleId(piece)] : unique(citationsIn(piece));
    const note = isBareNumber ? '' : withoutCitations(piece, () => true);
    pieces.push({ separator: parts[i], text: piece, ids, note: /[\p{L}\p{N}]/u.test(note) ? note : '' });
    followsRule = ids.length > 0;
  }
  return pieces;
};

/** The rules of the "Regra" field of a criterion, as ids. */
export const citedRules = (text: string | undefined): string[] => unique(splitCitations(text).flatMap(piece => piece.ids));

/** Everything that field holds, for the picker: the ids and whatever was written around them. */
export const citationsOf = (text: string | undefined): string[] => [
  ...citedRules(text),
  ...splitCitations(text).map(piece => piece.note).filter(Boolean)
];

/** Only numbers are put in order; with any other text, the pieces stay as they were written. */
const joinCitations = (pieces: CitationPiece[]): string =>
  pieces.some(piece => piece.note)
    ? pieces.map((piece, i) => (i === 0 ? '' : piece.separator || ', ') + (piece.note ? piece.text : piece.ids.join(', '))).join('')
    : unique(pieces.flatMap(piece => piece.ids)).sort(byNumber).join(', ');

/** Marks or unmarks a citation in that field. It stays a text ("RN-01, RN-05") because the JSON is a contract with the skeleton. */
export const toggleRule = (text: string | undefined, citation: string): string => {
  const pieces = splitCitations(text);
  if (!citationsOf(text).includes(citation)) return joinCitations([...pieces, { separator: ', ', text: citation, ids: [citation], note: '' }]);
  return joinCitations(
    pieces
      .map(piece => {
        if (piece.note === citation) return { ...piece, note: '' };
        const ids = piece.ids.filter(id => id !== citation);
        return ids.length === piece.ids.length ? piece : { ...piece, ids, text: withoutCitations(piece.text, id => id === citation) };
      })
      .filter(piece => piece.ids.length > 0 || piece.note)
  );
};

const requirementsOf = (doc: RequirementsDocument | undefined): FunctionalRequirement[] =>
  (doc?.functionalCategories || []).flatMap(category => category.requirements || []);

/** Returns the SAME document when no requirement changes, so that nothing is written over a colleague's work. */
const changeRequirements = (doc: RequirementsDocument, change: (requirement: FunctionalRequirement) => FunctionalRequirement): RequirementsDocument => {
  let hasChanged = false;
  const functionalCategories = (doc.functionalCategories || []).map(category => {
    const requirements = (category.requirements || []).map(change);
    if (requirements.every((requirement, i) => requirement === category.requirements[i])) return category;
    hasChanged = true;
    return { ...category, requirements };
  });
  return hasChanged ? { ...doc, functionalCategories } : doc;
};

/** The steps and titles of the flows, where the course writes "(RN-01)" too. */
const flowTexts = (useCase: UseCase): string[] => [
  ...(useCase.mainFlow || []).map(step => step.action),
  ...(useCase.alternativeFlows || []).flatMap(flow => [flow.title, ...(flow.steps || []).map(step => step.action)])
];

/** The parts of the project, besides the document, whose texts may cite a rule. */
export type RuleReaders = Pick<Project, 'useCases' | 'domainConcepts' | 'domainModel'>;

/**
 * Highest number ever cited plus one: a deleted rule may still be cited by a criterion, a spec or a test. The
 * postconditions count too, because the criteria of old projects are typed there.
 */
export const nextRuleId = (doc: RequirementsDocument | undefined, { useCases, domainConcepts, domainModel }: RuleReaders): string => {
  const ids = [
    ...(doc?.businessRules || []).flatMap(rule => [rule.id, ...citationsIn(rule.statement)]),
    ...requirementsOf(doc).flatMap(requirement => [...(requirement.businessRuleIds || []), ...citationsIn(requirement.nonFunctionalNotes)]),
    ...(domainConcepts || []).flatMap(concept => citationsIn(concept.notes)),
    ...(domainModel?.stateMachines || []).flatMap(machine =>
      machine.transitions.flatMap(transition => [...citedRules(transition.rules), ...citationsIn(transition.condition)])
    ),
    ...(useCases || []).flatMap(useCase => [
      ...(useCase.acceptanceCriteria || []).flatMap(criterion => [
        ...citedRules(criterion.rules),
        ...[criterion.given, criterion.when, criterion.then].flatMap(citationsIn)
      ]),
      ...[useCase.summary, ...(useCase.preConditions || []), ...(useCase.postConditions || []), ...flowTexts(useCase)].flatMap(citationsIn)
    ])
  ];
  return ruleId(Math.max(0, ...ids.map(ruleNumber)) + 1);
};

const withNewRule = (rules: BusinessRule[], rule: BusinessRule): BusinessRule[] => [...rules, rule].sort((a, b) => byNumber(a.id, b.id));

/** An empty list of links is not stored: the documents of before had no such field. */
const withLinks = (requirement: FunctionalRequirement, key: 'businessRuleIds' | 'supplementaryIds', ids: string[]): FunctionalRequirement => {
  const { [key]: _before, ...others } = requirement;
  return ids.length > 0 ? { ...others, [key]: ids } : others;
};

/** The two lists of a requirement that point to numbered items of the document. */
type LinkKey = 'businessRuleIds' | 'supplementaryIds';

const withoutLink = (doc: RequirementsDocument, key: LinkKey, id: string): RequirementsDocument =>
  changeRequirements(doc, requirement =>
    requirement[key]?.includes(id) ? withLinks(requirement, key, requirement[key].filter(other => other !== id)) : requirement
  );

/** A requirement marked or unmarked while a rule or a non-functional requirement was open, as it was then: a colleague may renumber it meanwhile. */
export interface LinkChange {
  requirement: FunctionalRequirement;
  isLinked: boolean;
}

/** The requirements linked to an item, with the changes that were not saved yet. */
export const linkedRequirementIds = (doc: RequirementsDocument, id: string, changes: LinkChange[], key: LinkKey = 'businessRuleIds'): string[] => {
  const pending = new Map(changes.map(change => [findRequirementAgain(doc, change.requirement), change.isLinked]));
  return requirementsOf(doc)
    .filter(requirement => pending.get(requirement) ?? requirement[key]?.includes(id))
    .map(requirement => requirement.id);
};

const withLinkChanges = (doc: RequirementsDocument, key: LinkKey, id: string, changes: LinkChange[]): RequirementsDocument => {
  if (changes.length === 0) return doc;
  const linked = linkedRequirementIds(doc, id, changes, key);
  return changeRequirements(doc, requirement => {
    const before = requirement[key] || [];
    const isLinked = before.includes(id);
    if (isLinked === linked.includes(requirement.id)) return requirement;
    return withLinks(requirement, key, isLinked ? before.filter(other => other !== id) : [...before, id].sort(byNumber));
  });
};

/** The number is given here, and not when the editor opens: a colleague may have taken it while the rule was being written. */
export const addBusinessRule = (doc: RequirementsDocument, project: RuleReaders, rule: Omit<BusinessRule, 'id'>, links: LinkChange[]): RequirementsDocument => {
  const id = nextRuleId(doc, project);
  return { ...withLinkChanges(doc, 'businessRuleIds', id, links), businessRules: withNewRule(doc.businessRules || [], { ...rule, id }) };
};

/** Saves only what was edited. A rule that a colleague deleted meanwhile does not return: the SAME document comes back. */
export const changeBusinessRule = (doc: RequirementsDocument, opened: BusinessRule, edited: BusinessRule, links: LinkChange[]): RequirementsDocument => {
  const rules = doc.businessRules || [];
  if (!rules.some(rule => rule.id === opened.id)) return doc;
  return { ...withLinkChanges(doc, 'businessRuleIds', opened.id, links), businessRules: changeById(rules, opened.id, current => mergeEdited(opened, edited, current)) };
};

/** The criteria keep citing it: `missingRuleIssues` points them out, and the student decides what to do with each one. */
export const removeBusinessRule = (doc: RequirementsDocument, id: string): RequirementsDocument => ({
  ...withoutLink(doc, 'businessRuleIds', id),
  businessRules: (doc.businessRules || []).filter(rule => rule.id !== id)
});

export const removeSupplementary = (doc: RequirementsDocument, id: string): RequirementsDocument => ({
  ...withoutLink(doc, 'supplementaryIds', id),
  supplementaryRequirements: doc.supplementaryRequirements.filter(rnf => rnf.id !== id)
});

/**
 * Highest number plus one: counting the list repeated a number after a deletion, and saving overwrote the other one.
 * The links count too, because a requirement that was open during a deletion may still point to the number.
 */
export const nextSupplementaryId = (doc: RequirementsDocument): string => {
  const ids = [...(doc.supplementaryRequirements || []).map(rnf => rnf.id), ...requirementsOf(doc).flatMap(requirement => requirement.supplementaryIds || [])];
  return `RNF${String(Math.max(0, ...ids.map(ruleNumber)) + 1).padStart(2, '0')}`;
};

/**
 * Adds a non-functional requirement when none was opened; otherwise saves only what was edited (see `changeBusinessRule`).
 * One that holds for the whole system loses its links, which would only repeat part of it.
 */
export const saveSupplementary = (
  doc: RequirementsDocument,
  opened: SupplementaryRequirement | null,
  edited: SupplementaryRequirement,
  links: LinkChange[] = []
): RequirementsDocument => {
  const list = doc.supplementaryRequirements || [];
  if (opened && !list.some(rnf => rnf.id === opened.id)) return doc;
  const id = opened?.id ?? nextSupplementaryId(doc);
  const saved = opened ? changeById(list, id, current => mergeEdited(opened, edited, current)) : [...list, { ...edited, id }];
  // The merged one decides: a colleague may have said that it holds for the whole system while this form was open
  const holdsForAll = saved.find(rnf => rnf.id === id)?.appliesToAll;
  const linked = holdsForAll ? withoutLink(doc, 'supplementaryIds', id) : withLinkChanges(doc, 'supplementaryIds', id, links);
  return saved === list && linked === doc ? doc : { ...linked, supplementaryRequirements: saved };
};

/** The requirements that point to a non-functional one. */
export const requirementsWith = (doc: RequirementsDocument, supplementaryId: string): string[] => linkedRequirementIds(doc, supplementaryId, [], 'supplementaryIds');

/** "RF05 e RF09", "todo o sistema", or nothing when nobody said. */
export const scopeOfSupplementary = (doc: RequirementsDocument, { id, appliesToAll }: SupplementaryRequirement): string =>
  appliesToAll ? 'todo o sistema' : listOf(requirementsWith(doc, id)) || '';

/**
 * A non-functional requirement that nobody points to is written and never checked. Silent in documents from before the
 * list of rules and the links, which have no way to say it.
 */
export const findSupplementaryIssues = (doc: RequirementsDocument): string[] => {
  const list = doc.supplementaryRequirements || [];
  const isInUse = (doc.businessRules || []).length > 0 || list.some(rnf => scopeOfSupplementary(doc, rnf) !== '');
  if (!isInUse) return [];
  const issues: string[] = [];
  const loose = list.filter(rnf => scopeOfSupplementary(doc, rnf) === '').map(rnf => rnf.id);
  if (loose.length > 0) {
    issues.push(`Diga a que requisitos funcionais ${listOf(loose)} ${loose.length > 1 ? 'se aplicam' : 'se aplica'}, ou marque "Vale para o sistema todo".`);
  }
  const both = list.filter(rnf => rnf.appliesToAll && requirementsWith(doc, rnf.id).length > 0).map(rnf => rnf.id);
  if (both.length > 0) {
    issues.push(`${listOf(both)} ${both.length > 1 ? 'valem' : 'vale'} para o sistema todo e também ${both.length > 1 ? 'estão ligados' : 'está ligado'} a requisitos: fique com um dos dois.`);
  }
  return issues;
};

export interface RuleUsage {
  requirements: string[];
  criteria: string[];
}

/** Where each rule of the list is used: the requirements linked to it and the criteria that cite it. */
export const ruleUsage = (doc: RequirementsDocument, useCases: UseCase[]): Map<string, RuleUsage> => {
  const usage = new Map<string, RuleUsage>((doc.businessRules || []).map(rule => [rule.id, { requirements: [], criteria: [] }]));
  requirementsOf(doc).forEach(requirement => (requirement.businessRuleIds || []).forEach(id => usage.get(id)?.requirements.push(requirement.id)));
  useCases.forEach(useCase =>
    (useCase.acceptanceCriteria || []).forEach(criterion =>
      citedRules(criterion.rules).forEach(id => usage.get(id)?.criteria.push(criterionLabel(useCase, criterion)))
    )
  );
  return usage;
};

/** "RF01, RF02 e RF03" */
export const listOf = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}` : items[0]);

/** What is still loose in the list of rules, in the words the student reads. It warns and never blocks. */
export const findRuleIssues = (doc: RequirementsDocument, useCases: UseCase[]): string[] => {
  const rules = doc.businessRules || [];
  const usage = ruleUsage(doc, useCases);
  const idsWhere = (isLoose: (rule: BusinessRule, used: RuleUsage) => boolean): string[] =>
    rules.filter(rule => isLoose(rule, usage.get(rule.id)!)).map(rule => rule.id);
  const issues: string[] = [];

  const typed = requirementsOf(doc).filter(requirement => citationsIn(requirement.nonFunctionalNotes).length > 0).map(requirement => requirement.id);
  if (typed.length > 0) {
    issues.push(`${listOf(typed)} ainda ${typed.length > 1 ? 'têm' : 'tem'} regra no campo antigo: edite o requisito e decida o que fica na lista.`);
  }
  const untyped = idsWhere(rule => !rule.type);
  if (untyped.length > 0) issues.push(`Diga o tipo de ${listOf(untyped)}.`);
  const unlinked = idsWhere((_, used) => used.requirements.length === 0);
  if (unlinked.length > 0) issues.push(`${listOf(unlinked)} não ${unlinked.length > 1 ? 'estão ligadas' : 'está ligada'} a nenhum requisito.`);
  // The criteria come in a later activity: before the first one, every rule would be missing.
  if (useCases.some(useCase => (useCase.acceptanceCriteria || []).length > 0)) {
    const unchecked = idsWhere((_, used) => used.criteria.length === 0);
    if (unchecked.length > 0) issues.push(`${listOf(unchecked)} ainda não ${unchecked.length > 1 ? 'aparecem' : 'aparece'} em nenhum critério de aceite.`);
  }
  return issues;
};

/** The rules a use case cites that are not in the document: a typing mistake, or a rule nobody wrote. */
export const missingRuleIssues = (useCase: UseCase, doc: RequirementsDocument | undefined): string[] => {
  const known = new Set((doc?.businessRules || []).map(rule => rule.id));
  const missingIn = (ids: string[]): string[] => unique(ids.filter(id => !known.has(id))).sort(byNumber);
  const describe = (subject: string, isPlural: boolean, missing: string[]): string =>
    `${subject} ${isPlural ? 'citam' : 'cita'} ${listOf(missing)}, que não ${missing.length > 1 ? 'estão' : 'está'} nas Regras de Negócio do Documento de Requisitos.`;

  const issues = (useCase.acceptanceCriteria || []).flatMap(criterion => {
    const missing = missingIn(citedRules(criterion.rules));
    return missing.length > 0 ? [describe(criterionLabel(useCase, criterion), false, missing)] : [];
  });
  const missingInFlows = missingIn(flowTexts(useCase).flatMap(citationsIn));
  return missingInFlows.length > 0 ? [...issues, describe('Os fluxos', true, missingInFlows)] : issues;
};

/** "RN-01 — enunciado", with any dash, colon or period between them. */
const TYPED_RULE = /^[\s•*·-]*RN\s*[-–—]?\s*(\d+)\s*[—–:.-]\s*(\S.*)$/i;
/** "RN-01", "RN-01 e RN-02 (enunciados em Incluir Empréstimo)", "RN-01 (idem)": points to a rule written elsewhere and says nothing else. */
const POINTER =
  /^[\s•*·-]*(RN\s*[-–—]?\s*\d+(?:(?:\s*,\s*|\s+e\s+)(?:RN\s*[-–—]?\s*)?\d+)*)[\s—–:.-]*(?:\(?\s*(?:enunciad[oa]s?\s+(?:em|no|na|nos|nas)\s+[^:;,.()]+|(?:ver|veja)\s+(?:o\s+)?RF\s*-?\s*\d+|idem|mesma regra)\s*\)?[\s.]*)?$/i;
/** "RN-01: mesma regra, exceto para obra rara" depends on another line, so it cannot be the statement of the rule. */
const DEPENDS_ON_ANOTHER = /^\(?\s*(?:enunciad[oa]s?|ver|veja|idem|mesma regra)(?!\p{L})/iu;

/** The field had one line on the screen, so two rules may share it: "RN-01 — a. RN-02 — b." */
const typedLines = (notes: unknown): string[] =>
  (typeof notes === 'string' ? notes : '').split(/\r?\n|(?<=[.;])\s+(?=RN\s*[-–—]?\s*\d+\s*[—–:]\s)/i).map(line => line.trim()).filter(Boolean);
const plain = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.;]+$/, '');

/**
 * Brings to the list the rules typed with a number in the old field ("RN-01 — …"), and links the requirements that
 * cite them. It runs whenever a project is opened, without asking, so a line is either converted whole or left exactly
 * where it was: another statement with the same number, a remark about the rule, a citation of a rule nobody wrote and
 * any text without a number wait for the student (`findRuleIssues` points them out). Returns the SAME document when
 * there is nothing to convert, so a project without numbered rules renders exactly as before.
 */
export const convertTypedRules = <T extends RequirementsDocument | undefined>(doc: T): T => {
  if (!doc || !requirementsOf(doc).some(requirement => citationsIn(requirement.nonFunctionalNotes).length > 0)) return doc;

  let rules = doc.businessRules || [];
  const statementOf = (id: string): string | undefined => rules.find(rule => rule.id === id)?.statement;
  requirementsOf(doc)
    .flatMap(requirement => typedLines(requirement.nonFunctionalNotes))
    .filter(line => !POINTER.test(line))
    .forEach(line => {
      const [, digits, statement] = TYPED_RULE.exec(line) || [];
      if (!digits || DEPENDS_ON_ANOTHER.test(statement) || statementOf(ruleId(digits))) return;
      rules = withNewRule(rules.filter(rule => rule.id !== ruleId(digits)), { id: ruleId(digits), statement: statement.trim() });
    });

  /** The rules a line leaves linked when it is converted. Empty when it has to stay. */
  const convertedIds = (line: string): string[] => {
    const pointer = POINTER.exec(line);
    if (pointer) {
      const cited = citedRules(pointer[1]);
      return cited.every(statementOf) ? cited : [];
    }
    const [, digits, statement] = TYPED_RULE.exec(line) || [];
    return digits && plain(statement) === plain(statementOf(ruleId(digits)) || '') ? [ruleId(digits)] : [];
  };
  const converted = changeRequirements(doc, requirement => {
    const lines = typedLines(requirement.nonFunctionalNotes);
    const kept = lines.filter(line => convertedIds(line).length === 0);
    if (kept.length === lines.length) return requirement;
    const businessRuleIds = unique([...(requirement.businessRuleIds || []), ...lines.flatMap(convertedIds)]).sort(byNumber);
    const { nonFunctionalNotes: _typed, ...others } = withLinks(requirement, 'businessRuleIds', businessRuleIds);
    return kept.length > 0 ? { ...others, nonFunctionalNotes: kept.join('\n') } : others;
  });
  return converted === doc ? doc : ({ ...converted, businessRules: rules } as T);
};

/** Turns each line that stayed in the old field of a requirement into a rule linked to it. Only when the student asks. */
export const notesToRules = (doc: RequirementsDocument, opened: FunctionalRequirement, project: RuleReaders): RequirementsDocument => {
  const requirement = findRequirementAgain(doc, opened);
  const lines = typedLines(requirement?.nonFunctionalNotes);
  if (!requirement || lines.length === 0) return doc;
  // The text goes away only at the end: the numbers it cites are not free for the new rules.
  const withRules = lines.reduce((current, line) => {
    const statement = (TYPED_RULE.exec(line)?.[2] ?? line).replace(/^\s*(?:\d+\s*[.)-]|[•*·-])\s*/, '').trim();
    return addBusinessRule(current, project, { statement }, [{ requirement, isLinked: true }]);
  }, doc);
  return changeRequirements(withRules, other => {
    if (other.id !== requirement.id) return other;
    const { nonFunctionalNotes: _typed, ...others } = other;
    return others;
  });
};
