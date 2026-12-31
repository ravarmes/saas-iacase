import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forbiddenWordHints } from './glossaryWords.ts';

const term = (name, forbidden) => ({ id: name, term: name, forbidden });
const hintsOf = (glossary, statements) =>
  forbiddenWordHints({
    domainModel: { glossary },
    requirementsDoc: { businessRules: statements.map((statement, i) => ({ id: `RN-0${i + 1}`, statement })) }
  });

test('says which rules use a word the glossary avoids, and the term to use', () => {
  const glossary = [term('Obra', 'livro, título'), term('Exemplar', 'livro; volume')];
  assert.deepEqual(hintsOf(glossary, ['Cada LIVRO tem um autor.', 'O aluno leva no máximo 3 livros.', 'O volume perdido é pago.', 'A obra tem um título.']), [
    'RN-01 e RN-02 usam "livro". Na Linguagem ubíqua, o termo é Obra ou Exemplar.',
    'RN-04 usa "título". Na Linguagem ubíqua, o termo é Obra.',
    'RN-03 usa "volume". Na Linguagem ubíqua, o termo é Exemplar.'
  ]);
});

test('only whole words count, with or without accent and in the plural', () => {
  const glossary = [term('Aviso', 'notificação, alerta geral'), term('Conta', 'item')];
  assert.deepEqual(hintsOf(glossary, ['Duas notificacoes por dia.', 'Os alertas gerais somem.', 'Os itens somem.', 'O itemizado fica.']).map(hint => hint.slice(0, 5)), [
    'RN-01', 'RN-02', 'RN-03'
  ]);
});

test('an acronym is not an ordinary word: OS is not the article "os"', () => {
  const glossary = [term('Ordem de serviço', 'OS')];
  assert.deepEqual(hintsOf(glossary, ['Os preços são os do dia.']), []);
  assert.equal(hintsOf(glossary, ['A OS vence em 7 dias.']).length, 1);
});

test('a word that is also a term, or part of one, has its own meaning', () => {
  const glossary = [term('Reserva', 'pedido, fila'), term('Item do Pedido', 'linha'), term('Conserto', 'serviço'), term('Serviço', 'conserto')];
  assert.deepEqual(hintsOf(glossary, ['O pedido enviado não muda.', 'O conserto tem um serviço.']), []);
});

test('without a glossary or rules there is nothing to say', () => {
  assert.deepEqual(forbiddenWordHints({ domainModel: undefined, requirementsDoc: undefined }), []);
  assert.deepEqual(hintsOf([term('Obra', ' , - ')], ['Uma obra.']), []);
  assert.deepEqual(hintsOf([term('Obra', 'livro')], [undefined]), []);
});
