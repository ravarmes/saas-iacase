import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newNames, renameOrSplit, splitNames } from './nameList.ts';

test('each name between commas is one item, in the order it was typed', () => {
  assert.deepEqual(splitNames('Cliente, Veículo,Usuário , Tabela de Garantia'), ['Cliente', 'Veículo', 'Usuário', 'Tabela de Garantia']);
  assert.deepEqual(splitNames('aberta; em andamento\nencerrada'), ['aberta', 'em andamento', 'encerrada']);
});

test('one name alone stays as it is, and "e" does not separate', () => {
  assert.deepEqual(splitNames('  Ordem de Serviço '), ['Ordem de Serviço']);
  assert.deepEqual(splitNames('Entrada e Saída'), ['Entrada e Saída']);
});

test('blank and repeated names are left out', () => {
  assert.deepEqual(splitNames('Cliente,, cliente , Peça,'), ['Cliente', 'Peça']);
  assert.deepEqual(splitNames(' , ; '), []);
});

test('a comma inside parentheses or a generic type belongs to the name', () => {
  assert.deepEqual(splitNames('Endereço (rua, número), CPF'), ['Endereço (rua, número)', 'CPF']);
  assert.deepEqual(splitNames('emprestar(hoje: Date, limite: int), devolver()'), ['emprestar(hoje: Date, limite: int)', 'devolver()']);
  assert.deepEqual(splitNames('precos: Map<String, int>, nome'), ['precos: Map<String, int>', 'nome']);
  assert.deepEqual(splitNames('Nome (completo, CPF'), ['Nome (completo', 'CPF']);
});

test('what the list already has is not created again', () => {
  assert.deepEqual(newNames('cliente, Veículo, Peça', ['Cliente', 'Serviço']), { added: ['Veículo', 'Peça'], repeated: ['cliente'] });
  assert.deepEqual(newNames('Cliente'), { added: ['Cliente'], repeated: [] });
});

const concept = (id, name) => ({ id, name, category: 'Cadastro' });
const create = (name, from) => concept(`new-${name}`, name, from);
const namesOf = items => items.map(({ id, name }) => `${id}:${name}`);

test('a list saved as one name is taken apart in its place, and the first keeps the id', () => {
  const items = [concept('a', 'Aluno'), concept('b', 'Cliente, Veículo, Peça'), concept('c', 'Obra')];
  assert.deepEqual(namesOf(renameOrSplit(items, 'b', items[1].name, create)), ['a:Aluno', 'b:Cliente', 'new-Veículo:Veículo', 'new-Peça:Peça', 'c:Obra']);
  assert.deepEqual(namesOf(renameOrSplit([...items, concept('d', 'Cliente')], 'b', items[1].name, create)), ['a:Aluno', 'b:Veículo', 'new-Peça:Peça', 'c:Obra', 'd:Cliente']);
});

test('one name only renames, and nothing changes without a name or without the item', () => {
  const items = [concept('a', 'Aluno'), concept('b', 'Obra')];
  assert.deepEqual(namesOf(renameOrSplit(items, 'b', ' Livro ', create)), ['a:Aluno', 'b:Livro']);
  assert.equal(renameOrSplit(items, 'b', ' , ', create), items);
  assert.equal(renameOrSplit(items, 'gone', 'Livro, Autor', create), items);
});
