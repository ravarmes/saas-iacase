import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFieldTable, FIELD_TYPES, missingFields, planFieldTable, readFieldTable, typeOf, writeFieldTable } from './fieldTable.ts';
import { fieldTablePrompt } from './fieldTablePrompt.ts';

const field = (name, extra = {}) => ({ id: `f-${name}`, name, type: 'text', required: true, readOnly: false, ...extra });
const read = (text, isReport = false) => readFieldTable(text, isReport);
const statusOf = plan => plan.map(({ field, status }) => `${field.name}: ${status}`);

const ANSWER = `Claro! Aqui estão os campos:

| Campo | Tipo | Uso | Observação |
|:------|:----:|-----|---|
| **Cliente** | combobox | obrigatório | Vem do cadastro de Cliente. |
| Data e hora | \`datetime-local\` | obrigatório | — |
| Situação | select | obrigatório, só leitura | Opções: marcado, confirmado, cancelado. Muda pelo sistema. |
| Observações | textarea | opcional | |

Perguntas:
1. O cliente pode remarcar | cancelar?
`;

test('the whole answer of an AI is pasted, and only the table is read', () => {
  const { fields, problem, otherTables, repeated } = read(ANSWER);
  assert.equal(problem, undefined);
  assert.deepEqual([otherTables, repeated], [0, []]);
  assert.deepEqual(fields, [
    { name: 'Cliente', type: 'select-filter', required: true, readOnly: false, description: 'Vem do cadastro de Cliente.' },
    { name: 'Data e hora', type: 'datetime', required: true, readOnly: false },
    { name: 'Situação', type: 'select', required: true, readOnly: true, options: 'marcado, confirmado, cancelado', description: 'Muda pelo sistema.' },
    { name: 'Observações', type: 'textarea', required: false, readOnly: false }
  ]);
});

test('every type of the tool is read by its standard name, by the name on the screen and by its code', () => {
  assert.equal(FIELD_TYPES.length, 12);
  FIELD_TYPES.forEach(({ type, standard, label }) => assert.deepEqual([standard, label, type].map(typeOf), [type, type, type], type));
});

test('the words of requisitos.md, of databases and of HTML are also types', () => {
  const words = {
    text: ['texto', 'string', 'varchar(100)', '<input type="text">', 'tel', 'dinheiro', 'decimal (moeda)', 'time', 'URL'],
    number: ['número', 'inteiro', 'int', 'decimal(10,2)', 'numeric'],
    date: ['data', 'Date'],
    datetime: ['data e hora', 'Data/hora', 'timestamp', 'date-time', '<input type="datetime-local">'],
    select: ['lista, uma opção', 'enum', 'radio', '<select>'],
    'select-filter': ['lista com busca, uma opção', 'autocomplete', 'chave estrangeira'],
    'multi-select': ['lista, várias opções', '<select multiple>', 'multiselect'],
    'multi-select-detail': ['lista, várias opções com um texto em cada'],
    boolean: ['sim ou não', 'booleano', 'bool'],
    textarea: ['texto longo', '<textarea>'],
    email: ['e-mail', '<input type="email">'],
    image: ['imagem', '<input type="file" accept="image/*">']
  };
  Object.entries(words).forEach(([type, names]) => names.forEach(name => assert.equal(typeOf(name), type, name)));
  assert.equal(typeOf('geolocalização'), undefined);
});

test('a type nobody knows is said, and the field is born as a text', () => {
  const { fields } = read('| Campo | Tipo |\n|---|---|\n| Lugar | geolocalização |');
  assert.equal(fields[0].unknownType, 'geolocalização');
  const [planned] = planFieldTable([], fields, false, true);
  assert.deepEqual([planned.field.type, planned.unknownType, planned.status], ['text', 'geolocalização', 'new']);
});

test('cells of a spreadsheet come with tabs, and the columns may be the ones of the screen', () => {
  const { fields } = read('Nome do Campo\tTipo de Dado\tObrigatório?\tSomente Leitura?\tOpções (Dropdown)\r\nPlaca\ttexto\tSim\tNão\t\r\nCor\tlista\tx\t\t"Azul,\nPreto"\r\nAno\tnúmero\tnão\tsim\t-');
  assert.deepEqual(fields, [
    { name: 'Placa', type: 'text', required: true, readOnly: false },
    { name: 'Cor', type: 'select', required: true, readOnly: false, options: 'Azul, Preto' },
    { name: 'Ano', type: 'number', required: false, readOnly: true }
  ]);
});

test('without titles, the cells are read in the usual order when the second one is a type', () => {
  assert.deepEqual(read('Placa\ttexto\tobrigatório\nAno\tnúmero\topcional').fields.map(f => [f.name, f.type, f.required]), [['Placa', 'text', true], ['Ano', 'number', false]]);
  assert.match(read('Placa\tJoão\nAno\tMaria').problem, /Não achei uma tabela/);
  // A field called Nome, with its use, is not the line of titles
  assert.deepEqual(read('Nome\ttexto\tobrigatório\nAno\tnúmero\topcional').fields.map(f => f.name), ['Nome', 'Ano']);
  assert.deepEqual(read('| Campos do Veículo | |\n|---|---|\n| Campo | Tipo |\n| Placa | text |').fields.map(f => f.name), ['Placa']);
});

test('a text without a table says what is missing, and a table of something else is not of fields', () => {
  assert.match(read('Cliente, data e hora').problem, /Campo e Tipo/);
  assert.match(read('| Requisito | Ator |\n|---|---|\n| RF01 | Aluno |').problem, /Não achei/);
  assert.match(read('| Campo | Tipo |\n|---|---|').problem, /nenhum campo/);
});

test('a name that comes twice counts once, and only the first table is read', () => {
  const reading = read('| Campo | Tipo |\n|---|---|\n| Placa | text |\n| placa | number |\n\nOutra:\n\n| Campo | Tipo |\n|---|---|\n| Cor | text |');
  assert.deepEqual([reading.fields.length, reading.repeated, reading.otherTables], [1, ['placa'], 1]);
});

const DICTIONARY = [
  field('Título'),
  field('Autores', { type: 'multi-select', options: 'Robert C. Martin' }),
  field('Obra', { type: 'select-filter', options: 'Engenharia de Software Moderna; Arquitetura Limpa' }),
  field('Plano', { type: 'select', options: 'Plano A, Plano B', description: 'Muda por ano.' }),
  field('Itens', { type: 'multi-select-detail', options: 'Livro, 2\nRevista, 1' }),
  field('Código | barras', { required: false, readOnly: true, options: 'sobra de quando era lista' }),
  field('Foto', { type: 'image' })
];
const REPORT = [
  field('Obra', { reportUsage: 'filter', required: false }),
  field('Obra', { id: 'f-Obra2', reportUsage: 'column', options: '#Item 1, #Item 2, #Item 3' }),
  field('Quando', { type: 'date', reportUsage: 'column', options: '10/03/2027 09:12, 11/03/2027 08:05' }),
  field('Total', { type: 'number', reportUsage: 'totalization', options: 'R$ 1.500,50' })
];

test('the table of today, pasted back, changes nothing: each field comes back as the same object', () => {
  [[DICTIONARY, false], [REPORT, true]].forEach(([fields, isReport]) => {
    const plan = planFieldTable(fields, read(writeFieldTable(fields, isReport), isReport).fields, isReport, false);
    assert.deepEqual(plan.map(({ status }) => status), fields.map(() => 'same'));
    plan.forEach(({ field }, index) => assert.equal(field, fields[index]));
  });
});

test('a changed field keeps its id and what the table does not say', () => {
  const fields = [field('Situação', { type: 'select', options: 'aberta, fechada', readOnly: true })];
  const [planned] = planFieldTable(fields, read('| Campo | Tipo | Uso |\n|---|---|---|\n| situacao | select | opcional, só leitura |').fields, false, true);
  assert.equal(planned.status, 'changed');
  assert.deepEqual(planned.field, { ...fields[0], name: 'situacao', required: false });
  assert.deepEqual(planned.changes, ['o nome era Situação', 'era obrigatório, só leitura']);
});

test('what is not in the table stays when the student wants it, and a field nobody named does not count', () => {
  const fields = [field('Campo 1'), field('Placa')];
  const { fields: incoming } = read('| Campo | Tipo |\n|---|---|\n| Cor | text |\n| Placa | text |');
  assert.deepEqual(statusOf(planFieldTable(fields, incoming, false, true)), ['Campo 1: kept', 'Placa: same', 'Cor: new']);
  assert.deepEqual(statusOf(planFieldTable(fields, incoming, false, false)), ['Cor: new', 'Placa: same', 'Campo 1: leaving']);
  assert.equal(missingFields(fields, incoming, false).worthKeeping, false);
  assert.equal(missingFields([...fields, field('Ano')], incoming, false).worthKeeping, true);
});

test('in a report the use tells two fields of one name apart, and a new column is born with the sample', () => {
  const { fields } = read('| Campo | Tipo | Uso |\n|---|---|---|\n| Obra | text | coluna |\n| Obra | text | filtro |\n| Aluno | text | coluna |', true);
  assert.deepEqual(planFieldTable(REPORT.slice(0, 2), fields, true, false).map(({ field, status }) => [field.id.slice(0, 7), status]).slice(0, 2), [['f-Obra2', 'same'], ['f-Obra', 'same']]);
  assert.deepEqual(planFieldTable([], fields, true, false).map(({ field }) => [field.reportUsage, field.options]), [['column', '#Item 1, #Item 2, #Item 3'], ['filter', undefined], ['column', '#Item 1, #Item 2, #Item 3']]);
  const moved = planFieldTable([REPORT[1]], read('| Campo | Tipo | Uso |\n|---|---|---|\n| Obra | text | total |', true).fields, true, false)[0].field;
  assert.deepEqual([moved.id, moved.reportUsage, moved.options], ['f-Obra2', 'totalization', 'R$ 1.500,00']);
});

const doc = { functionalCategories: [{ id: 'c1', name: 'Cadastros', requirements: [], conceptFields: { Obra: DICTIONARY, Aluno: [field('Nome')] } }, { id: 'c2', name: 'Relatórios', requirements: [] }] };

test('applies to one dictionary only, and the SAME document comes back when nothing changes', () => {
  assert.equal(applyFieldTable(doc, 'c1', 'Obra', read(writeFieldTable(DICTIONARY, false)).fields, true), doc);
  assert.equal(applyFieldTable(doc, 'gone', 'Obra', read(ANSWER).fields, true), doc);
  const changed = applyFieldTable(doc, 'c1', 'Veículo', read(ANSWER).fields, true);
  assert.equal(changed.functionalCategories[0].conceptFields['Veículo'].length, 4);
  assert.equal(changed.functionalCategories[0].conceptFields.Obra, DICTIONARY);
  assert.equal(changed.functionalCategories[1], doc.functionalCategories[1]);
});

const project = {
  name: 'Oficina',
  requirementsDoc: { generalVision: 'Controlar os consertos.', businessRules: [{ id: 'RN-01', statement: 'Um agendamento por horário.' }, { id: 'RN-02', statement: 'De outro conceito.' }] },
  systemDescription: { text: 'O cliente liga e marca.', questions: [{ id: 'q', question: 'Pode remarcar?', answer: 'Sim, uma vez.' }, { id: 'r', question: 'Sem resposta?' }] },
  domainConcepts: [{ id: '1', name: 'Agendamento', category: 'Processo', description: '' }, { id: '2', name: 'Cliente', category: 'Cadastro', description: '' }]
};
const subject = { title: 'Agendamento', categoryName: 'Processos', isReport: false, requirements: [{ id: 'RF01', name: 'Inserir Agendamento', actor: 'Atendente', purpose: 'Marcar', businessRuleIds: ['RN-01'] }], fields: [] };

test('the request takes what the project says of the concept, and every type', () => {
  const prompt = fieldTablePrompt(project, subject);
  ['Controlar os consertos.', 'O cliente liga e marca.', 'Pode remarcar? Sim, uma vez.', 'É um processo', 'Inserir Agendamento (Atendente): Marcar', 'RN-01: Um agendamento por horário.', 'Outros conceitos do sistema: Cliente.'].forEach(part =>
    assert.ok(prompt.includes(part), part)
  );
  ['RN-02', 'Sem resposta?', 'Os campos que já tenho', 'undefined'].forEach(part => assert.ok(!prompt.includes(part), part));
  FIELD_TYPES.forEach(({ standard }) => assert.ok(prompt.includes(`\`${standard}\``), standard));
});

test('the request shows the fields there are, and the example in it is read by the tool', () => {
  const prompt = fieldTablePrompt(project, { ...subject, fields: [field('Placa')] });
  assert.ok(prompt.includes('| Placa | text | obrigatório |'));
  const example = prompt.slice(prompt.indexOf('## O formato da resposta'));
  assert.ok(read(example).fields.every(({ unknownType }) => !unknownType));
  const report = fieldTablePrompt(project, { ...subject, title: 'Atrasos', categoryName: 'Relatórios', isReport: true });
  assert.deepEqual(read(report.slice(report.indexOf('## O formato')), true).fields.map(f => f.reportUsage), ['filter', 'column', 'column', 'totalization']);
  assert.ok(!report.includes('undefined'));
});
