import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  countLegacyCriteria,
  criterionLabel,
  criterionSentence,
  describeOrigin,
  findCriteriaIssues,
  moveLegacyCriteria,
  nextUseCaseNumber,
  newCriterion,
  originOptions,
  suggestCriteria,
  numberOfUseCase,
  withCriteria,
  withLastUseCaseNumber
} from './acceptanceCriteria.ts';

const lend = (extra = {}) => ({
  id: 'DCU03',
  code: 'UC03',
  name: 'Inserir Empréstimo',
  summary: '',
  actors: ['Bibliotecária'],
  context: 'Circulação',
  preConditions: ['A bibliotecária entrou no sistema.', 'O aluno tem matrícula ativa.'],
  postConditions: ['O empréstimo é registrado.'],
  mainFlow: [
    { stepNumber: 1, action: 'A bibliotecária informa o aluno.' },
    { stepNumber: 2, action: 'O sistema registra o empréstimo.' }
  ],
  alternativeFlows: [
    {
      id: 'FA1',
      code: '1a',
      refStepNumber: 1,
      title: 'Aluno com multa pendente',
      steps: [
        { stepNumber: 1, action: 'O sistema recusa o empréstimo e informa o valor devido (RN-01).' },
        { stepNumber: 2, action: 'A bibliotecária encerra o atendimento.' }
      ]
    }
  ],
  linkedRequirementIds: [],
  ...extra
});
const full = { given: 'um aluno', when: 'ela empresta', then: 'grava' };

test('the first number is the use case, and the second survives the removal of another criterion', () => {
  const uc = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full }, { number: 3, origin: 'FA1', ...full }] });
  assert.equal(numberOfUseCase(uc), 3);
  assert.equal(criterionLabel(uc, uc.acceptanceCriteria[1]), '[3.3]');
  assert.equal(newCriterion(uc).number, 4);
  assert.equal(newCriterion(lend()).number, 1);
});

test('a new use case never repeats the number of an existing one', () => {
  assert.equal(nextUseCaseNumber([]), 1);
  assert.equal(nextUseCaseNumber([lend({ code: 'UC01', id: 'DCU01' }), lend()]), 4);
  assert.equal(nextUseCaseNumber([lend({ code: '', id: 'DCU07' })]), 8);
});

test('the number of a deleted criterion is not given to another one: a test may still cite it', () => {
  const uc = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full }, { number: 2, origin: 'FA1', ...full }] });
  const without = withCriteria(uc, uc.acceptanceCriteria.slice(0, 1));
  assert.equal(newCriterion(without).number, 3);
  assert.equal(suggestCriteria(without)[0].number, 3);
  const again = withCriteria(without, [...without.acceptanceCriteria, newCriterion(without)]);
  assert.equal(newCriterion(withCriteria(again, [])).number, 4);
  assert.equal(newCriterion(withCriteria(withCriteria(again, []), [])).number, 4);
  const moved = moveLegacyCriteria({ ...without, acceptanceCriteria: [], postConditions: ['[9.1] Dado um aluno, quando ela empresta, então grava.'] });
  assert.equal(moved.acceptanceCriteria[0].number, 3);
});

test('a use case that lost no number is saved as it always was', () => {
  const uc = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full }, { number: 2, origin: 'FA1', ...full }] });
  assert.equal('lastCriterionNumber' in withCriteria(uc, uc.acceptanceCriteria.slice(1)), false);
  assert.deepEqual(withLastUseCaseNumber(undefined, [lend({ code: 'UC01' }), lend()], [lend()]), {});
});

test('the number of a deleted use case is not given to another one', () => {
  const both = [lend({ code: 'UC01', id: 'DCU01' }), lend()];
  const { lastUseCaseNumber } = withLastUseCaseNumber(undefined, both, both.slice(0, 1));
  assert.equal(lastUseCaseNumber, 3);
  assert.equal(nextUseCaseNumber(both.slice(0, 1), lastUseCaseNumber), 4);
  assert.deepEqual(withLastUseCaseNumber(3, both.slice(0, 1), []), {}, 'the highest one is already saved');
});

test('the sentence is always "Dado, quando, então", whatever the student typed in each field', () => {
  const clean = 'Dado um aluno com multa, quando a bibliotecária empresta, então o empréstimo é recusado (RN-01).';
  assert.equal(
    criterionSentence({ number: 1, given: 'um aluno com multa', when: 'a bibliotecária empresta', then: 'o empréstimo é recusado', rules: 'RN-01' }),
    clean
  );
  assert.equal(
    criterionSentence({ number: 1, given: ' Dado um aluno com multa, ', when: 'Quando a bibliotecária empresta,', then: 'Então, o empréstimo é recusado.', rules: ' RN-01 ' }),
    clean
  );
  assert.equal(criterionSentence({ number: 1, given: 'dados inválidos', when: 'ela envia', then: 'recusa' }), 'Dado dados inválidos, quando ela envia, então recusa.');
});

test('"Dado" agrees with what comes next', () => {
  const start = given => criterionSentence({ number: 1, given, when: 'b', then: 'c' }).split(',')[0];
  assert.deepEqual(['um aluno', 'uma obra', 'Dada a obra', 'dois alunos', 'duas bibliotecárias', 'que chove'].map(start), [
    'Dado um aluno', 'Dada uma obra', 'Dada a obra', 'Dados dois alunos', 'Dadas duas bibliotecárias', 'Dado que chove'
  ]);
});

test('the origin is shown by name, and a deleted flow has none', () => {
  const uc = lend();
  assert.equal(describeOrigin(uc, 'main'), 'Fluxo principal');
  assert.equal(describeOrigin(uc, 'FA1'), 'Fluxo 1a: Aluno com multa pendente');
  assert.equal(describeOrigin(uc, 'rule'), 'Regra ou limite');
  assert.equal(describeOrigin(uc, 'FA9'), null);
  assert.equal(describeOrigin(uc, undefined), null);
});

test('one criterion per flow is suggested, with what the flow already says, and only for the flows that lack one', () => {
  const suggested = suggestCriteria(lend());
  assert.deepEqual(suggested, [
    { number: 1, origin: 'main', given: 'que a bibliotecária entrou no sistema e o aluno tem matrícula ativa', when: '', then: 'o empréstimo é registrado', rules: '' },
    { number: 2, origin: 'FA1', given: 'aluno com multa pendente', when: '', then: 'o sistema recusa o empréstimo e informa o valor devido', rules: 'RN-01' }
  ]);
  const uc = lend({ acceptanceCriteria: [{ number: 5, origin: 'main', ...full }] });
  assert.deepEqual(suggestCriteria(uc).map(c => [c.number, c.origin]), [[6, 'FA1']]);
});

test('the texts the tool writes for the student to replace never become a criterion', () => {
  const fresh = lend({
    preConditions: ['O usuário deve estar autenticado no sistema.'],
    postConditions: ['Ação concluída com sucesso e dados registrados.'],
    alternativeFlows: [{ id: 'FA1', code: '1a', refStepNumber: 1, title: 'Fluxo Alternativo / Desvio', steps: [{ stepNumber: 1, action: 'Desvio no passo do fluxo principal.' }] }]
  });
  assert.deepEqual(suggestCriteria(fresh).map(c => [c.given, c.then]), [['que o usuário está autenticado no sistema', ''], ['', '']]);
});

test('while a criterion does not say what it checks, no flow is reported or suggested as uncovered', () => {
  const uc = lend({ acceptanceCriteria: [{ number: 1, ...full }] });
  assert.deepEqual(suggestCriteria(uc), []);
  assert.deepEqual(findCriteriaIssues(uc), ['Diga o que [3.1] verifica.']);
});

test('says what is missing, and nothing when every flow has a complete criterion', () => {
  const done = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full }, { number: 2, origin: 'FA1', ...full }] });
  assert.deepEqual(findCriteriaIssues(done), []);
  assert.deepEqual(findCriteriaIssues({ ...done, mainFlow: [] }), ['O fluxo principal ainda não tem passos.']);
  assert.deepEqual(findCriteriaIssues(lend({ context: ' ' })), [
    'Diga a que contexto este caso de uso pertence.',
    'O fluxo principal ainda não tem critério.',
    'O fluxo 1a (Aluno com multa pendente) ainda não tem critério.'
  ]);
  const partial = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full, when: ' ' }, { number: 2, origin: 'FA9', ...full }, { number: 3, origin: 'FA1', ...full }] });
  assert.deepEqual(findCriteriaIssues(partial), ['[3.1] está incompleto: falta "quando".', 'Diga o que [3.2] verifica.']);
});

test('criteria typed in the postconditions are moved, keep their number and leave the real postconditions behind', () => {
  const uc = lend({
    postConditions: [
      'O empréstimo é registrado.',
      '[3.1] Dado um aluno sem multa, quando a bibliotecária empresta, então o prazo é de 14 dias (RN-05).',
      '[3.4] Dado um aluno com multa, quando ela tenta, então o empréstimo é recusado, e o valor aparece (RN-01, RN-02).',
      '[3.5] o sistema trata a multa'
    ]
  });
  assert.equal(countLegacyCriteria([uc, lend()]), 3);
  const moved = moveLegacyCriteria(uc);
  assert.deepEqual(moved.postConditions, ['O empréstimo é registrado.']);
  assert.deepEqual(moved.acceptanceCriteria, [
    { number: 1, given: 'um aluno sem multa', when: 'a bibliotecária empresta', then: 'o prazo é de 14 dias', rules: 'RN-05' },
    { number: 4, given: 'um aluno com multa', when: 'ela tenta', then: 'o empréstimo é recusado, e o valor aparece', rules: 'RN-01, RN-02' },
    { number: 5, given: '', when: '', then: 'o sistema trata a multa', rules: '' }
  ]);
  assert.equal(countLegacyCriteria([moved]), 0);
  assert.equal(moveLegacyCriteria(lend()).acceptanceCriteria, undefined);
});

test('a moved number that is already taken, or that belongs to another use case, gets the next free one', () => {
  const line = n => `[${n}] Dado a, quando b, então c.`;
  const uc = lend({ acceptanceCriteria: [{ number: 1, origin: 'main', ...full }], postConditions: [line('3.1'), line('1.2'), line('2.2')] });
  assert.deepEqual(moveLegacyCriteria(uc).acceptanceCriteria.map(c => c.number), [1, 2, 3, 4]);
});

test('a new criterion never takes the number of one still typed in the postconditions', () => {
  const uc = lend({ postConditions: ['[3.1] Dado a, quando b, então c.', '[3.2] Dado d, quando e, então f.', '[1.9] Dado g, quando h, então i.'] });
  assert.equal(newCriterion(uc).number, 3);
  assert.deepEqual(suggestCriteria(uc), []);
  const moved = moveLegacyCriteria({ ...uc, acceptanceCriteria: [newCriterion(uc)] });
  assert.deepEqual(moved.acceptanceCriteria.map(c => [c.number, c.given]), [[1, 'a'], [2, 'd'], [3, ''], [4, 'g']]);
});

test('"Dados" at the start of a moved criterion is only dropped when it is the keyword', () => {
  const given = sentence => moveLegacyCriteria(lend({ postConditions: [`[3.1] ${sentence}, quando ela envia, então recusa.`] })).acceptanceCriteria[0].given;
  assert.deepEqual(['Dados inválidos', 'Dados do aluno incompletos', 'Dado dados inválidos', 'Dados dois alunos', 'Dadas as notas', 'Dadas várias obras', 'Dada uma obra'].map(given), [
    'dados inválidos', 'dados do aluno incompletos', 'dados inválidos', 'dois alunos', 'as notas', 'várias obras', 'uma obra'
  ]);
});

test('a criterion broken into lines is moved whole', () => {
  const uc = lend({ postConditions: ['O empréstimo é registrado.', '[3.1] Dado um aluno com multa,', 'quando ela empresta,', 'Então o sistema recusa (RN-01).', 'O exemplar sai.'] });
  const moved = moveLegacyCriteria(uc);
  assert.deepEqual(moved.postConditions, ['O empréstimo é registrado.', 'O exemplar sai.']);
  assert.deepEqual(moved.acceptanceCriteria, [{ number: 1, given: 'um aluno com multa', when: 'ela empresta', then: 'o sistema recusa', rules: 'RN-01' }]);
  const complete = moveLegacyCriteria(lend({ postConditions: ['[3.1] Dado a, quando b, então c.', 'Quando houver multa, o valor fica registrado.'] }));
  assert.deepEqual([complete.postConditions, complete.acceptanceCriteria[0].then], [['Quando houver multa, o valor fica registrado.'], 'c']);
});

test('a use case without lists, from a file edited by hand, does not break the screen', () => {
  const bare = lend({ postConditions: undefined, preConditions: undefined, alternativeFlows: undefined });
  assert.equal(countLegacyCriteria([bare]), 0);
  assert.equal(moveLegacyCriteria(bare), bare);
  assert.equal(originOptions(bare).length, 2);
  assert.deepEqual(findCriteriaIssues(bare), ['O fluxo principal ainda não tem critério.']);
  assert.equal(suggestCriteria(bare).length, 1);
});
