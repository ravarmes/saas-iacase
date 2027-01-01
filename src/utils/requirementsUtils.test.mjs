import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addConceptFields, changeConceptField, placeInConceptGroup, reportTotal, saveRequirement } from './requirementsUtils.ts';

const doc = {
  generalVision: 'Visão',
  functionalCategories: [
    { id: 'c1', name: 'Cadastros', requirements: [], conceptFields: { Obra: [{ id: 'f1', name: 'Título' }, { id: 'f2', name: 'Autor' }], Aluno: [{ id: 'f3', name: 'Nome' }] } },
    { id: 'c2', name: 'Processos', requirements: [] }
  ],
  supplementaryRequirements: []
};

test('changes one field and leaves everything else as it was', () => {
  const changed = changeConceptField(doc, 'c1', 'Obra', 'f2', { name: 'Autores' });
  assert.deepEqual(changed.functionalCategories[0].conceptFields.Obra.map(f => f.name), ['Título', 'Autores']);
  assert.equal(changed.functionalCategories[0].conceptFields.Aluno, doc.functionalCategories[0].conceptFields.Aluno);
  assert.equal(changed.functionalCategories[1], doc.functionalCategories[1]);
});

test('a field, a concept or a category that a colleague deleted does not come back: the document is the same', () => {
  assert.equal(changeConceptField(doc, 'c1', 'Obra', 'f9', { name: 'x' }), doc);
  assert.equal(changeConceptField(doc, 'c1', 'Multa', 'f1', { name: 'x' }), doc);
  assert.equal(changeConceptField(doc, 'c2', 'Obra', 'f1', { name: 'x' }), doc);
  assert.equal(changeConceptField(doc, 'c9', 'Obra', 'f1', { name: 'x' }), doc);
});

test('a new requirement goes to the end of its subsubsection, and one of a new concept to the end of the list', () => {
  const list = [{ id: 'RF01', subConcept: 'Empréstimo' }, { id: 'RF02', subConcept: 'Empréstimo' }, { id: 'RF03', subConcept: 'Reserva' }];
  const ids = (added) => placeInConceptGroup(list, added).map(r => r.id);
  assert.deepEqual(ids({ id: 'novo', subConcept: 'Empréstimo' }), ['RF01', 'RF02', 'novo', 'RF03']);
  assert.deepEqual(ids({ id: 'novo', subConcept: 'Multa' }), ['RF01', 'RF02', 'RF03', 'novo']);
  assert.deepEqual(ids({ id: 'novo', reportKey: 'r1' }), ['RF01', 'RF02', 'RF03', 'novo']);
});

test('saving a requirement lands on the one that was opened, even if a colleague renumbered, changed or deleted it meanwhile', () => {
  const [remove, lend, giveBack] = ['Remover', 'Emprestar', 'Devolver'].map((name, i) => ({ id: `RF0${i + 1}`, name, purpose: `p${i}`, subConcept: 'Empréstimo' }));
  const docWith = requirements => ({ ...doc, functionalCategories: [doc.functionalCategories[0], { id: 'c2', name: 'Processos', requirements }] });
  const saved = (now, opened, edited) => saveRequirement(docWith(now), 'c2', opened, edited)?.functionalCategories[1].requirements;

  assert.deepEqual(saved([remove, lend, giveBack], lend, { ...lend, purpose: 'novo' }), [remove, { ...lend, purpose: 'novo' }, giveBack]);
  // RF01 was deleted: "Emprestar" is RF01 now, and the RF02 of now is another requirement
  const now = [{ ...lend, id: 'RF01', businessRuleIds: ['RN-01', 'RN-02'] }, { ...giveBack, id: 'RF02' }];
  const opened = { ...lend, businessRuleIds: ['RN-01'] };
  const [changed, other] = saved(now, opened, { ...opened, name: 'Emprestar exemplar', businessRuleIds: ['RN-03'] });
  assert.deepEqual(changed, { ...lend, id: 'RF01', name: 'Emprestar exemplar', businessRuleIds: ['RN-02', 'RN-03'] });
  assert.equal(other, now[1]);

  assert.equal(saved([giveBack], lend, { ...lend, purpose: 'novo' }), undefined);
  assert.equal(saveRequirement(doc, 'c9', null, lend), undefined);
  assert.deepEqual(saved([lend], null, { ...remove, id: 'RF02' }).map(r => [r.id, r.name]), [['RF02', 'Emprestar'], ['RF_TEMP', 'Remover']]);
  assert.deepEqual(saved([lend, giveBack], lend, { ...lend, subConcept: 'Outro' }).map(r => r.name), ['Devolver', 'Emprestar']);
});

test('a report column that becomes a filter does not keep the sample values, and keeps what the student wrote', () => {
  const field = (id, options) => ({ id, name: id, type: 'text', required: true, readOnly: false, reportUsage: 'column', options });
  const doc = { functionalCategories: [{ id: 'c3', conceptFields: { r1: [field('f1', '#Item 1, #Item 2, #Item 3'), field('f2', 'Aberta, Encerrada')] }, requirements: [] }] };
  const optionsAfter = (id, reportUsage) => changeConceptField(doc, 'c3', 'r1', id, { reportUsage }).functionalCategories[0].conceptFields.r1.find(f => f.id === id).options;
  assert.equal(optionsAfter('f1', 'filter'), undefined);
  assert.equal(optionsAfter('f1', 'totalization'), 'R$ 1.500,00');
  assert.equal(optionsAfter('f2', 'filter'), 'Aberta, Encerrada');
});

test('a report total shows what the student wrote, and the sample only while it is empty', () => {
  assert.equal(reportTotal({ options: ' 9 ' }), '9');
  assert.equal(reportTotal({ options: '  ' }), 'R$ 1.500,00');
  assert.equal(reportTotal({}), 'R$ 1.500,00');
});

test('one field for each name, after the ones the concept has', () => {
  const changed = addConceptFields(doc, 'c1', 'Obra', ['ISBN', 'Ano']);
  const fields = changed.functionalCategories[0].conceptFields.Obra;
  assert.deepEqual(fields.map(f => f.name), ['Título', 'Autor', 'ISBN', 'Ano']);
  assert.equal(new Set(fields.map(f => f.id)).size, 4);
  assert.equal(fields[2].reportUsage, undefined);
  assert.equal(changed.functionalCategories[1], doc.functionalCategories[1]);
});

test('without a name the field is born numbered, and in a report it is a column', () => {
  assert.equal(addConceptFields(doc, 'c1', 'Obra').functionalCategories[0].conceptFields.Obra[2].name, 'Campo 3');
  const report = { ...doc, functionalCategories: [{ id: 'c3', name: 'Relatórios', requirements: [] }] };
  const [field] = addConceptFields(report, 'c3', 'r1', ['Aluno']).functionalCategories[0].conceptFields.r1;
  assert.deepEqual([field.name, field.reportUsage, field.options], ['Aluno', 'column', '#Item 1, #Item 2, #Item 3']);
  assert.equal(addConceptFields(doc, 'c9', 'Obra', ['ISBN']), doc);
});
