import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkDatabase, guaranteesOf } from './databaseModel.ts';
import { databaseDrawing } from './mermaid/databaseText.ts';

const library = JSON.parse(readFileSync(new URL('../data/sampleProject.json', import.meta.url), 'utf8'));
const node = (label, context, category, attributes = []) => ({ id: label, type: 'uml_class', label, context, category, attributes: attributes.map(name => ({ id: name, visibility: '-', name, type: 'String' })) });
const line = (from, to, type = 'association') => ({ id: `${from}-${to}`, sourceNodeId: from, targetNodeId: to, type });
const id = { name: 'id', type: 'uuid', required: true, primaryKey: true };
const key = (name, schema, table, extra = {}) => ({ name, type: 'uuid', required: true, references: { schema, table, constraint: `${name}_fkey`, unique: false, ...extra } });
const plainId = (name, schema, table) => ({ name, type: 'uuid', required: true, identifies: { schema, table } });

const project = change => {
  const made = {
    domainModel: { contexts: [{ id: 'c', name: 'Circulação' }, { id: 'a', name: 'Acervo' }] },
    classDiagram: {
      nodes: [node('Aluno', 'Circulação', 'aggregate root', ['id']), node('Emprestimo', 'Circulação', 'entity', ['id', 'exemplarId']), node('Exemplar', 'Circulação', 'aggregate root', ['id', 'obraId']), node('Obra', 'Acervo', 'aggregate root', ['id'])],
      edges: [line('Aluno', 'Emprestimo'), line('Emprestimo', 'Exemplar', 'reference')]
    },
    databaseModel: {
      tables: [
        { schema: 'circulacao', context: 'Circulação', name: 'alunos', columns: [id] },
        { schema: 'circulacao', context: 'Circulação', name: 'emprestimos', columns: [id, key('aluno_id', 'circulacao', 'alunos'), key('exemplar_id', 'circulacao', 'exemplares')] },
        { schema: 'circulacao', context: 'Circulação', name: 'exemplares', columns: [id, plainId('obra_id', 'acervo', 'obras')] },
        { schema: 'acervo', context: 'Acervo', name: 'obras', columns: [id] }
      ]
    }
  };
  change?.(made);
  return made;
};
const said = (made, kind) => checkDatabase(made).filter(check => check.kind === kind).map(({ diagram, database }) => `${diagram}: ${database}`);
const table = (made, name) => made.databaseModel.tables.find(other => other.name === name);

test('the line of the same context is a foreign key, and the id of another context is only a column', () => {
  assert.deepEqual(said(project(), 'foreignKey'), ['Aluno — Emprestimo: emprestimos.aluno_id', 'Emprestimo ⇢ Exemplar: emprestimos.exemplar_id']);
  assert.deepEqual(said(project(), 'plainId'), ['Exemplar guarda o id de Obra: exemplares.obra_id é uma coluna comum, sem chave estrangeira: a tabela acervo.obras é de outro contexto']);
  assert.deepEqual([...said(project(), 'mismatch'), ...said(project(), 'look')], []);
});

test('what breaks the rule is a mismatch, on both sides', () => {
  const abroad = project(made => (table(made, 'exemplares').columns[1] = key('obra_id', 'acervo', 'obras')));
  assert.deepEqual(said(abroad, 'mismatch'), ['Exemplar e Obra são de contextos diferentes: exemplares.obra_id é chave estrangeira para acervo.obras: tire o REFERENCES']);
  const loose = project(made => (table(made, 'emprestimos').columns[2] = plainId('exemplar_id', 'circulacao', 'exemplares')));
  assert.deepEqual(said(loose, 'mismatch'), [
    'Emprestimo ⇢ Exemplar: nenhuma chave estrangeira entre emprestimos e exemplares',
    'Emprestimo e Exemplar são do mesmo contexto: emprestimos.exemplar_id guarda o id e não é chave estrangeira: falta o REFERENCES'
  ]);
});

test('a class without a table and a kept id without a column are mismatches; a context still without tables says it once', () => {
  const noTable = project(made => made.classDiagram.nodes.push(node('Reserva', 'Circulação', 'aggregate root', ['id'])));
  assert.deepEqual(said(noTable, 'mismatch'), ['Classe Reserva: não tem tabela com o nome dela']);
  const noColumn = project(made => table(made, 'exemplares').columns.pop());
  assert.deepEqual(said(noColumn, 'mismatch'), ['Atributo Exemplar.obraId: não há coluna obra_id em exemplares']);
  const noAcervo = project(made => made.databaseModel.tables.pop());
  assert.deepEqual(said(noAcervo, 'look'), ['Contexto Acervo: ainda não tem tabela']);
  assert.deepEqual(said(noAcervo, 'mismatch'), []);
});

test('a value object has no table of its own, a table may join two classes, and a family lives in one table', () => {
  const made = project(({ classDiagram, databaseModel }) => {
    classDiagram.nodes.push(node('Dinheiro', 'Circulação', 'value object'), node('Professor', 'Circulação', 'aggregate root', ['id']), node('Assunto', 'Acervo', 'aggregate root', ['id']));
    classDiagram.edges.push(line('Professor', 'Aluno', 'generalization'), line('Obra', 'Assunto'));
    databaseModel.tables.push(
      { schema: 'acervo', context: 'Acervo', name: 'assuntos', columns: [id] },
      { schema: 'acervo', context: 'Acervo', name: 'assuntos_da_obra', columns: [key('obra_id', 'acervo', 'obras'), key('assunto_id', 'acervo', 'assuntos')] }
    );
  });
  assert.deepEqual(said(made, 'mismatch'), []);
  assert.ok(said(made, 'foreignKey').includes('Obra — Assunto: assuntos_da_obra.obra_id, assunto_id'));
});

test('an attribute without a column is a question, and a column with a little more in the name is not', () => {
  const column = (name, more = {}) => ({ name, type: 'text', required: true, ...more });
  const made = project(({ classDiagram, databaseModel }) => {
    const [aluno, emprestimo] = classDiagram.nodes;
    aluno.attributes.push(...['matricula', 'comoOAlunoPrefere', '/totalDeMultas'].map(name => ({ id: name, visibility: '-', name, type: 'String' })));
    aluno.attributes.push({ id: 'e', visibility: '-', name: 'endereco', type: 'Endereco' }, { id: 't', visibility: '-', name: 'telefones', type: 'Telefone[]' });
    emprestimo.attributes.push({ id: 'v', visibility: '-', name: 'valor', type: 'Dinheiro' }, { id: 'r', visibility: '-', name: 'dataDaRenovacao', type: 'Date' });
    classDiagram.nodes.push(node('Endereco', 'Circulação', 'value object', ['rua', 'cidade']));
    databaseModel.tables[0].columns.push(column('matricula'), column('como_o_aluno_prefere'), column('cidade'));
    databaseModel.tables[1].columns.push(column('valor_centavos'));
    databaseModel.tables.push({ schema: 'circulacao', context: 'Circulação', name: 'telefones_do_aluno', columns: [key('aluno_id', 'circulacao', 'alunos')] });
  });
  assert.deepEqual(said(made, 'look'), ['Atributo Emprestimo.dataDaRenovacao: não achei a coluna em emprestimos: falta criar, ou ela tem outro nome?']);
  assert.deepEqual(said(made, 'mismatch'), []);
});

test('the id of the table keeps no other id, and an attribute without a type is still a question', () => {
  const made = project(({ classDiagram }) => {
    classDiagram.nodes[0].attributes.push({ id: 'x', visibility: '-', name: 'obraIds', type: 'String[]' }, { id: 'y', visibility: '-', name: 'apelido' });
  });
  assert.deepEqual(said(made, 'look').map(text => text.split(':')[0]), ['Atributo Aluno.obraIds', 'Atributo Aluno.apelido']);
});

test('what each table guarantees: the columns that may be empty, the rules and the first rows', () => {
  const { tables } = project().databaseModel;
  assert.equal(guaranteesOf(tables), undefined, 'the repository did not tell the rules yet');
  tables[1].columns.push({ name: 'devolvido_em', type: 'date', required: false });
  tables[1].rules = [{ name: 'uma_copia_aberta', text: 'exemplar_id não se repete quando devolvido_em está vazia' }];
  tables[0].initialRows = 2;
  const [alunos, emprestimos] = guaranteesOf(tables);
  assert.deepEqual([alunos.nullable, alunos.rules, alunos.initialRows], [[], [], 2]);
  assert.deepEqual([emprestimos.nullable, emprestimos.rules.length, emprestimos.context], [['devolvido_em'], 1, 'Circulação']);
});

test('one class and one table left over in a context are the same thing under two names', () => {
  const made = project(({ classDiagram, databaseModel }) => {
    classDiagram.nodes.push(node('Aviso', 'Avisos', 'aggregate root', ['id', 'alunoId']));
    databaseModel.tables.push({ schema: 'avisos', context: 'Avisos', name: 'envios', columns: [id, plainId('aluno_id', 'circulacao', 'alunos')] });
  });
  assert.deepEqual(said(made, 'mismatch'), []);
  assert.deepEqual(said(made, 'look'), ['Classe Aviso: é a tabela envios? O nome é outro']);
});

test('a foreign key without a line is a question, and without tables there is nothing to say', () => {
  const made = project(({ classDiagram }) => classDiagram.edges.pop());
  assert.deepEqual(said(made, 'look'), ['Emprestimo e Exemplar não têm linha: emprestimos.exemplar_id é chave estrangeira: falta a linha no diagrama?']);
  assert.deepEqual(checkDatabase({ ...project(), databaseModel: undefined }), []);
});

test('the library of the course matches', () => {
  assert.deepEqual(said(library, 'mismatch'), []);
  assert.ok(said(library, 'foreignKey').length >= 6);
  assert.ok(said(library, 'plainId').some(text => text.startsWith('Exemplar guarda o id de Obra')));
});

test('a column that may be empty says so, and with one context only the id says whose it is', () => {
  const { tables } = project(made => made.databaseModel.tables[2].columns.push({ name: 'baixado_em', type: 'date', required: false })).databaseModel;
  assert.match(databaseDrawing({ tables }).text, /\n {6}uuid obra_id\n {6}date baixado_em "nulo"\n/);
  assert.match(databaseDrawing({ tables: tables.filter(({ schema }) => schema === 'circulacao') }).text, /\n {6}uuid obra_id "id de acervo\.obras"\n/);
});

test('the drawing has a box for each context, a full line for a foreign key and a dashed one for the id of another context', () => {
  const { text } = databaseDrawing(project(made => (made.databaseModel.tables[1].columns[2] = { ...key('exemplar_id', 'circulacao', 'exemplares', { unique: true }), required: false })).databaseModel);
  assert.match(text, /^erDiagram\n {2}direction LR\n {2}subgraph ContextoCirculacao\["Circulação · schema circulacao"\]\n {4}alunos\["alunos"\] \{\n {6}uuid id PK\n {4}\}/);
  assert.match(text, /\n {6}uuid aluno_id FK\n/);
  assert.match(text, /\n {2}alunos \|\|--o\{ emprestimos : "aluno_id"\n/);
  assert.match(text, /\n {2}exemplares \|o--o\| emprestimos : "exemplar_id"\n/);
  assert.match(text, /\n {2}obras \|\|\.\.o\{ exemplares : "obra_id, sem FK"$/);
});
