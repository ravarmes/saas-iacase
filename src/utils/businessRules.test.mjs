import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addBusinessRule,
  changeBusinessRule,
  citationsOf,
  citedRules,
  convertTypedRules,
  findRuleIssues,
  findSupplementaryIssues,
  linkedRequirementIds,
  missingRuleIssues,
  nextRuleId,
  nextSupplementaryId,
  notesToRules,
  removeBusinessRule,
  removeSupplementary,
  ruleUsage,
  saveSupplementary,
  scopeOfSupplementary,
  toggleRule
} from './businessRules.ts';

const requirement = (id, extra = {}) => ({ id, name: `Requisito ${id}`, actor: 'Bibliotecária', purpose: 'p', ...extra });
const docOf = (requirements, extra = {}) => ({
  generalVision: '',
  clientDescription: '',
  userDescription: '',
  functionalCategories: [{ id: 'c1', name: 'Processos', description: '', requirements }],
  supplementaryRequirements: [],
  ...extra
});
const useCaseOf = (criteria, extra = {}) => ({
  id: 'DCU01', code: 'UC01', name: 'Emprestar', summary: '', actors: [], preConditions: [], postConditions: [], mainFlow: [], alternativeFlows: [],
  linkedRequirementIds: [], acceptanceCriteria: criteria.map((rules, i) => ({ number: i + 1, given: 'a', when: 'b', then: 'c', rules })), ...extra
});
const requirementsOf = doc => doc.functionalCategories[0].requirements;
const projectOf = (useCases = [], domainConcepts = []) => ({ useCases, domainConcepts });

test('reads the rules the way a person writes them', () => {
  assert.deepEqual(citedRules('RN-01, 02 e 03'), ['RN-01', 'RN-02', 'RN-03']);
  assert.deepEqual(citedRules('RN 1; rn–02'), ['RN-01', 'RN-02']);
  assert.deepEqual(citedRules('RN-05, 14 dias letivos'), ['RN-05']);
  assert.deepEqual(citedRules('RNF-05, 06'), []);
  assert.deepEqual(citedRules('1, 2'), ['RN-01', 'RN-02']);
  assert.deepEqual(citedRules(undefined), []);
});

test('choosing a rule in the list keeps the order of the numbers and the text that is not a rule', () => {
  assert.equal(toggleRule('RN-05', 'RN-01'), 'RN-01, RN-05');
  assert.equal(toggleRule('RN-01, RN-05', 'RN-01'), 'RN-05');
  assert.equal(toggleRule('RN 1 e 5', 'RN-02'), 'RN-01, RN-02, RN-05');
  assert.equal(toggleRule('RN-05', 'RN-05'), '');
  assert.equal(toggleRule('limite de 3', 'RN-02'), 'limite de 3, RN-02');
});

test('what the student wrote next to the number stays, shows up in the list and leaves only when it is unmarked', () => {
  const typed = 'RN-02 (só para aluno e professor)';
  assert.deepEqual(citationsOf('RN-01: aluno com multa não retira, RN-05'), ['RN-01', 'RN-05', 'aluno com multa não retira']);
  assert.equal(toggleRule('RN-01: aluno com multa não retira exemplar', 'RN-05'), 'RN-01: aluno com multa não retira exemplar, RN-05');
  assert.equal(toggleRule(typed, 'RN-05'), 'RN-02 (só para aluno e professor), RN-05');
  assert.equal(toggleRule(toggleRule(typed, 'RN-05'), 'RN-05'), typed);
  assert.equal(toggleRule('RN-02 (só para professor), RN-05', 'RN-02'), '(só para professor), RN-05');
  assert.equal(toggleRule('RN-02: só para professor, RN-05', 'só para professor'), 'RN-02, RN-05');
  assert.equal(toggleRule('3, RN-05', 'RN-01'), 'RN-01, RN-03, RN-05');
});

test('a number is given once: the highest one ever cited plus one, even if the rule was deleted', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-02'] })], { businessRules: [{ id: 'RN-01', statement: 'a' }] });
  assert.equal(nextRuleId(docOf([]), projectOf()), 'RN-01');
  assert.equal(nextRuleId(doc, projectOf()), 'RN-03');
  assert.equal(nextRuleId(doc, projectOf([useCaseOf(['RN-07'])])), 'RN-08');
  assert.equal(nextRuleId(doc, projectOf([useCaseOf([], { postConditions: ['[1.1] Dado um aluno, quando tenta, então é recusado (RN-07).'] })])), 'RN-08');
  assert.equal(nextRuleId(doc, projectOf([], [{ id: 'dc1', name: 'Multa', notes: 'RN-06 — a multa é diária.' }])), 'RN-07');
  assert.equal(nextRuleId(docOf([requirement('RF01', { nonFunctionalNotes: 'ver RN-04' })]), projectOf()), 'RN-05');
  assert.equal(nextRuleId(docOf([], { businessRules: [{ id: 'RN-01', statement: 'vale sempre, salvo o caso da RN-02' }] }), projectOf()), 'RN-03');
});

test('saving a rule links it to the chosen requirements and only to them', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-01', 'RN-03'] }), requirement('RF02'), requirement('RF03')], {
    businessRules: [{ id: 'RN-01', statement: 'antes' }, { id: 'RN-03', statement: 'c' }]
  });
  const [first, second, third] = requirementsOf(doc);
  const links = [{ requirement: second, isLinked: true }, { requirement: first, isLinked: false }, { requirement: third, isLinked: true }, { requirement: third, isLinked: false }];
  const [opened] = doc.businessRules;
  const saved = changeBusinessRule(doc, opened, { ...opened, statement: 'depois', type: 'Restrição' }, links);
  assert.deepEqual(saved.businessRules, [{ id: 'RN-01', statement: 'depois', type: 'Restrição' }, { id: 'RN-03', statement: 'c' }]);
  assert.deepEqual(requirementsOf(saved).map(r => r.businessRuleIds), [['RN-03'], ['RN-01'], undefined]);
  assert.equal(requirementsOf(saved)[2], third);
  const added = addBusinessRule(doc, projectOf(), { statement: 'b' }, [{ requirement: second, isLinked: true }]);
  assert.deepEqual(added.businessRules.map(r => r.id), ['RN-01', 'RN-03', 'RN-04']);
  assert.deepEqual(requirementsOf(added)[1].businessRuleIds, ['RN-04']);
});

test('what a colleague did while the rule was open stays: numbers, links, type and deletion', () => {
  const [remove, lend, giveBack] = [requirement('RF01', { name: 'Remover' }), requirement('RF02', { name: 'Emprestar', businessRuleIds: ['RN-01'] }), requirement('RF03', { name: 'Devolver' })];
  const opened = { id: 'RN-01', statement: 'antes' };
  const renumbered = docOf([{ ...lend, id: 'RF01' }, { ...giveBack, id: 'RF02' }], { businessRules: [{ ...opened, type: 'Fato' }] });
  const edited = { ...opened, statement: 'depois' };

  const saved = changeBusinessRule(renumbered, opened, edited, []);
  assert.deepEqual(saved.businessRules, [{ id: 'RN-01', statement: 'depois', type: 'Fato' }]);
  assert.deepEqual(requirementsOf(saved).map(r => r.businessRuleIds), [['RN-01'], undefined]);

  const links = [{ requirement: giveBack, isLinked: true }, { requirement: remove, isLinked: true }];
  assert.deepEqual(linkedRequirementIds(renumbered, 'RN-01', links), ['RF01', 'RF02']);
  assert.deepEqual(requirementsOf(changeBusinessRule(renumbered, opened, edited, links)).map(r => r.businessRuleIds), [['RN-01'], ['RN-01']]);

  const deleted = docOf([lend]);
  assert.equal(changeBusinessRule(deleted, opened, edited, links), deleted);
});

test('deleting a rule or a non-functional requirement removes the links of the requirements', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-01', 'RN-02'], supplementaryIds: ['RNF01', 'RNF02'] })], {
    businessRules: [{ id: 'RN-01', statement: 'a' }, { id: 'RN-02', statement: 'b' }],
    supplementaryRequirements: [{ id: 'RNF01', category: 'Desempenho', name: 'n', description: 'd' }, { id: 'RNF02', category: 'Segurança', name: 'n', description: 'd' }]
  });
  const withoutRule = removeBusinessRule(doc, 'RN-01');
  assert.deepEqual(withoutRule.businessRules.map(r => r.id), ['RN-02']);
  assert.deepEqual(requirementsOf(withoutRule)[0].businessRuleIds, ['RN-02']);
  const withoutRnf = removeSupplementary(doc, 'RNF01');
  assert.deepEqual(withoutRnf.supplementaryRequirements.map(r => r.id), ['RNF02']);
  assert.deepEqual(requirementsOf(withoutRnf)[0].supplementaryIds, ['RNF02']);
});

test('the number of a new non-functional requirement never repeats an existing one', () => {
  assert.equal(nextSupplementaryId(docOf([])), 'RNF01');
  assert.equal(nextSupplementaryId(docOf([], { supplementaryRequirements: [{ id: 'RNF02' }] })), 'RNF03');
  assert.equal(nextSupplementaryId(docOf([requirement('RF01', { supplementaryIds: ['RNF04'] })], { supplementaryRequirements: [{ id: 'RNF02' }] })), 'RNF05');
});

test('two people who add a non-functional requirement at the same time do not overwrite each other', () => {
  const [mine, theirs] = ['minha', 'dele'].map(name => ({ id: 'RNF01', category: 'Desempenho', name, description: 'd' }));
  const both = saveSupplementary(saveSupplementary(docOf([]), null, theirs), null, mine);
  assert.deepEqual(both.supplementaryRequirements.map(r => [r.id, r.name]), [['RNF01', 'dele'], ['RNF02', 'minha']]);
  const measured = { ...both, supplementaryRequirements: both.supplementaryRequirements.map(r => ({ ...r, measure: 'em 1 segundo' })) };
  const changed = saveSupplementary(measured, both.supplementaryRequirements[0], { ...both.supplementaryRequirements[0], name: 'Busca' });
  assert.deepEqual(changed.supplementaryRequirements[0], { ...theirs, name: 'Busca', measure: 'em 1 segundo' });
  const deleted = docOf([]);
  assert.equal(saveSupplementary(deleted, theirs, mine), deleted);
});

test('one that a colleague said to hold for the whole system stays without links', () => {
  const opened = { id: 'RNF01', name: 'Busca', category: 'Desempenho', description: 'd' };
  const doc = docOf([requirement('RF01', { supplementaryIds: ['RNF01'] })], { supplementaryRequirements: [{ ...opened, appliesToAll: true }] });
  const saved = saveSupplementary(doc, opened, { ...opened, name: 'Busca rápida' }, [{ requirementId: 'RF01', isLinked: true }]);
  assert.deepEqual(saved.supplementaryRequirements, [{ ...opened, name: 'Busca rápida', appliesToAll: true }]);
  assert.deepEqual(requirementsOf(saved)[0].supplementaryIds || [], []);
});

test('the usage lists the requirements and the criteria of each rule', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-01'] }), requirement('RF02', { businessRuleIds: ['RN-01'] })], {
    businessRules: [{ id: 'RN-01', statement: 'a' }, { id: 'RN-02', statement: 'b' }]
  });
  const usage = ruleUsage(doc, [useCaseOf(['RN-01', 'RN-01, RN-02'])]);
  assert.deepEqual(usage.get('RN-01'), { requirements: ['RF01', 'RF02'], criteria: ['[1.1]', '[1.2]'] });
  assert.deepEqual(usage.get('RN-02'), { requirements: [], criteria: ['[1.2]'] });
});

test('warns about loose ends, and about criteria only after the first one is written', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-01'] })], {
    businessRules: [{ id: 'RN-01', statement: 'a', type: 'Fato' }, { id: 'RN-02', statement: 'b' }, { id: 'RN-03', statement: 'c', type: 'Cálculo' }]
  });
  assert.deepEqual(findRuleIssues(doc, []), ['Diga o tipo de RN-02.', 'RN-02 e RN-03 não estão ligadas a nenhum requisito.']);
  assert.deepEqual(findRuleIssues(doc, [useCaseOf(['RN-01, RN-09'])]), [
    'Diga o tipo de RN-02.',
    'RN-02 e RN-03 não estão ligadas a nenhum requisito.',
    'RN-02 e RN-03 ainda não aparecem em nenhum critério de aceite.'
  ]);
  assert.deepEqual(findRuleIssues(docOf([]), []), []);
});

test('says which criterion or flow cites a rule that is not in the list', () => {
  const doc = docOf([], { businessRules: [{ id: 'RN-01', statement: 'a' }] });
  const useCase = useCaseOf(['RN-01', 'RN-09'], {
    mainFlow: [{ stepNumber: 1, action: 'O sistema verifica a multa (RN-01, RN-08).' }],
    alternativeFlows: [{ id: 'f', code: '1a', refStepNumber: 1, title: 'Com multa (RN-01)', steps: [{ stepNumber: 1, action: 'Recusa (RN-07).' }] }]
  });
  assert.deepEqual(missingRuleIssues(useCase, doc), [
    '[1.2] cita RN-09, que não está nas Regras de Negócio do Documento de Requisitos.',
    'Os fluxos citam RN-07 e RN-08, que não estão nas Regras de Negócio do Documento de Requisitos.'
  ]);
  assert.deepEqual(missingRuleIssues(useCaseOf(['RN-01', '']), doc), []);
});

test('converts the rules typed in the old field, once per rule, and links every requirement that cites it', () => {
  const doc = docOf([
    requirement('RF01', { nonFunctionalNotes: 'RN-01 (enunciado em Incluir Empréstimo)' }),
    requirement('RF02', { nonFunctionalNotes: 'RN-01 — aluno com multa não retira exemplar.\nRN-02: no máximo 3 empréstimos.\nA senha expira no primeiro acesso.' }),
    requirement('RF03', { nonFunctionalNotes: 'RN-01 e RN-02 (enunciados em Incluir Empréstimo)' }),
    requirement('RF04', { nonFunctionalNotes: '• RN 3 — a busca aceita acento. RN-04 — o ISBN é opcional; quando informado, é conferido.' }),
    requirement('RF05', { nonFunctionalNotes: '1. Todo cliente pode reservar.' })
  ]);
  const converted = convertTypedRules(doc);
  assert.deepEqual(converted.businessRules, [
    { id: 'RN-01', statement: 'aluno com multa não retira exemplar.' },
    { id: 'RN-02', statement: 'no máximo 3 empréstimos.' },
    { id: 'RN-03', statement: 'a busca aceita acento.' },
    { id: 'RN-04', statement: 'o ISBN é opcional; quando informado, é conferido.' }
  ]);
  assert.deepEqual(requirementsOf(converted).map(r => [r.businessRuleIds, r.nonFunctionalNotes]), [
    [['RN-01'], undefined],
    [['RN-01', 'RN-02'], 'A senha expira no primeiro acesso.'],
    [['RN-01', 'RN-02'], undefined],
    [['RN-03', 'RN-04'], undefined],
    [undefined, '1. Todo cliente pode reservar.']
  ]);
  assert.equal(convertTypedRules(converted), converted);
});

test('a line is converted whole or left as it was: another statement, a remark and a rule nobody wrote wait for the student', () => {
  const doc = docOf([
    requirement('RF01', { nonFunctionalNotes: 'RN-01 — no máximo 3 empréstimos.' }),
    requirement('RF02', { nonFunctionalNotes: 'RN-01 — no máximo 5 empréstimos.' }),
    requirement('RF03', { nonFunctionalNotes: 'RN-09 (enunciado em outro lugar)' }),
    requirement('RF04', { nonFunctionalNotes: 'RN-01 (só para professor)' }),
    requirement('RF05', { nonFunctionalNotes: 'RN-01 — No máximo 3  empréstimos' })
  ]);
  const converted = convertTypedRules(doc);
  assert.deepEqual(converted.businessRules, [{ id: 'RN-01', statement: 'no máximo 3 empréstimos.' }]);
  assert.deepEqual(requirementsOf(converted).map(r => [r.businessRuleIds, r.nonFunctionalNotes]), [
    [['RN-01'], undefined],
    [undefined, 'RN-01 — no máximo 5 empréstimos.'],
    [undefined, 'RN-09 (enunciado em outro lugar)'],
    [undefined, 'RN-01 (só para professor)'],
    [['RN-01'], undefined]
  ]);
  assert.equal(convertTypedRules(converted), converted);
  assert.match(findRuleIssues(converted, [])[0], /^RF02, RF03 e RF04 ainda têm regra no campo antigo/);
});

test('a reference with something else in the line is never thrown away nor taken as the statement', () => {
  const remarks = [
    'RN-01 — Ver também o professor: limite de 5 exemplares.',
    'RN-01 (idem, mas para professor o prazo é de 30 dias)',
    'RN-01: mesma regra, exceto para obra rara, que não sai da biblioteca',
    'RN-01 (enunciado em Incluir Empréstimo, só que para 5 exemplares)',
    'RN-01 e RN-09 (enunciados em Incluir Empréstimo)'
  ];
  const pointers = ['RN-01', 'RN-01 (idem)', 'RN-01: mesma regra.', 'RN-01 (ver RF06)'];
  const doc = docOf([...remarks, ...pointers, 'RN-01 — Aluno com multa não retira exemplar.'].map((nonFunctionalNotes, i) => requirement(`RF0${i + 1}`, { nonFunctionalNotes })));
  const converted = convertTypedRules(doc);
  assert.deepEqual(converted.businessRules, [{ id: 'RN-01', statement: 'Aluno com multa não retira exemplar.' }]);
  assert.deepEqual(requirementsOf(converted).map(r => r.nonFunctionalNotes), [...remarks, undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual(requirementsOf(converted).map(r => r.businessRuleIds?.length ?? 0), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  assert.equal(convertTypedRules(converted), converted);
});

test('a field that is not a text, in a JSON edited by hand, does not stop the project from opening', () => {
  const doc = docOf([requirement('RF01', { nonFunctionalNotes: ['RN-01 — a'] }), requirement('RF02', { nonFunctionalNotes: 7 }), requirement('RF03', { nonFunctionalNotes: 'RN-02 — b.' })]);
  const converted = convertTypedRules(doc);
  assert.deepEqual(converted.businessRules, [{ id: 'RN-02', statement: 'b.' }]);
  assert.equal(requirementsOf(converted)[0], requirementsOf(doc)[0]);
});

test('a project without numbered rules is the same object: its documents render exactly as before', () => {
  const doc = docOf([requirement('RF01', { nonFunctionalNotes: '1. O débito começa em zero.' }), requirement('RF02')]);
  assert.equal(convertTypedRules(doc), doc);
  assert.equal(convertTypedRules(undefined), undefined);
});

test('the rules an old tab types in the old field join the list that already exists', () => {
  const doc = docOf([requirement('RF01', { businessRuleIds: ['RN-01'], nonFunctionalNotes: 'RN-02 — nova.' })], { businessRules: [{ id: 'RN-01', statement: 'a', type: 'Fato' }] });
  const converted = convertTypedRules(doc);
  assert.deepEqual(converted.businessRules, [{ id: 'RN-01', statement: 'a', type: 'Fato' }, { id: 'RN-02', statement: 'nova.' }]);
  assert.deepEqual(requirementsOf(converted)[0].businessRuleIds, ['RN-01', 'RN-02']);
});

test('the text without a number becomes rules when the student asks, one per line', () => {
  const doc = docOf([requirement('RF01', { nonFunctionalNotes: '1. O débito começa em zero.\n2) Todo cliente pode reservar.\n' })], { businessRules: [{ id: 'RN-01', statement: 'a' }] });
  const changed = notesToRules(doc, requirementsOf(doc)[0], projectOf());
  assert.deepEqual(changed.businessRules.map(r => [r.id, r.statement]), [['RN-01', 'a'], ['RN-02', 'O débito começa em zero.'], ['RN-03', 'Todo cliente pode reservar.']]);
  assert.deepEqual(requirementsOf(changed)[0], requirement('RF01', { businessRuleIds: ['RN-02', 'RN-03'] }));
  const remark = docOf([requirement('RF01', { nonFunctionalNotes: 'RN-03 (só para professor)\nRN-01 — outro enunciado.' })], { businessRules: [{ id: 'RN-01', statement: 'a' }] });
  assert.deepEqual(notesToRules(remark, requirementsOf(remark)[0], projectOf()).businessRules.map(r => [r.id, r.statement]), [
    ['RN-01', 'a'], ['RN-04', 'RN-03 (só para professor)'], ['RN-05', 'outro enunciado.']
  ]);
});

test('a non-functional requirement points to requirements, or holds for the whole system', () => {
  const rnf = (id, extra = {}) => ({ id, category: 'Desempenho', name: id, description: 'd', ...extra });
  const doc = docOf([requirement('RF01', { supplementaryIds: ['RNF01'] }), requirement('RF02')], { supplementaryRequirements: [rnf('RNF01'), rnf('RNF02')] });
  assert.deepEqual(findSupplementaryIssues(doc), [
    'Diga a que requisitos funcionais RNF02 se aplica, ou marque "Vale para o sistema todo".'
  ]);
  assert.equal(scopeOfSupplementary(doc, doc.supplementaryRequirements[0]), 'RF01');

  const linked = saveSupplementary(doc, rnf('RNF02'), rnf('RNF02'), [{ requirement: requirementsOf(doc)[1], isLinked: true }]);
  assert.deepEqual(requirementsOf(linked)[1].supplementaryIds, ['RNF02']);
  assert.deepEqual(findSupplementaryIssues(linked), []);

  const everywhere = saveSupplementary(linked, rnf('RNF02'), rnf('RNF02', { appliesToAll: true }), []);
  assert.equal(requirementsOf(everywhere)[1].supplementaryIds, undefined);
  assert.equal(scopeOfSupplementary(everywhere, everywhere.supplementaryRequirements[1]), 'todo o sistema');

  const added = saveSupplementary(doc, null, rnf(''), [{ requirement: requirementsOf(doc)[1], isLinked: true }]);
  assert.deepEqual(requirementsOf(added)[1].supplementaryIds, ['RNF03']);
  assert.equal(saveSupplementary(doc, rnf('RNF09'), rnf('RNF09', { name: 'x' })), doc);
});

test('a document from before the links has nothing to warn about its non-functional requirements', () => {
  const doc = docOf([requirement('RF01')], { supplementaryRequirements: [{ id: 'RNF01', category: 'Legal', name: 'n', description: 'd' }] });
  assert.deepEqual(findSupplementaryIssues(doc), []);
  assert.equal(scopeOfSupplementary(doc, doc.supplementaryRequirements[0]), '');
});
