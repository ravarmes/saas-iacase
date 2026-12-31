import type { Project } from '../types/project';
import { listOf } from './businessRules.ts';

/**
 * The "não usar" column of the glossary compared with the business rules. It only suggests a second look: the same
 * word may be right there with another meaning, so this never goes into the "Falta:" lists.
 */

const withoutAccents = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = (text: unknown): string[] => (typeof text === 'string' ? text.match(/[\p{L}\p{N}]+/gu) || [] : []);
const isAcronym = (word: string): boolean => /^[\p{Lu}\p{N}]{2,}$/u.test(word);

/** livro → livros, exemplar → exemplares, item → itens, notificacao → notificacoes, geral → gerais. */
const formsOf = (word: string): string[] => [
  word, `${word}s`, `${word}es`, word.replace(/m$/, 'ns'), word.replace(/ao$/, 'oes'), word.replace(/l$/, 'is')
];
/** "OS" is the order of service, and "os" is an article. */
const isSameWord = (avoided: string, word: string): boolean =>
  isAcronym(avoided) ? word === avoided : formsOf(withoutAccents(avoided)).includes(withoutAccents(word));
const isIn = (avoided: string[], words: string[]): boolean =>
  words.some((_, start) => avoided.every((word, i) => start + i < words.length && isSameWord(word, words[start + i])));

/** The text names it, in the singular or in the plural: "Receber exemplares" mentions Exemplar. */
export const mentions = (text: string, name: string): boolean => {
  const words = wordsOf(name);
  return words.length > 0 && isIn(words, wordsOf(text));
};

export const forbiddenWordHints = ({ domainModel, requirementsDoc }: Pick<Project, 'domainModel' | 'requirementsDoc'>): string[] => {
  const glossary = domainModel?.glossary || [];
  const rules = (requirementsDoc?.businessRules || []).map(rule => ({ id: rule.id, words: wordsOf(rule.statement) }));
  const terms = glossary.map(({ term }) => wordsOf(term));

  const avoided = new Map<string, { text: string; words: string[]; terms: string[] }>();
  glossary.forEach(({ term, forbidden }) =>
    (forbidden || '').split(/[,;/\n]/).forEach(piece => {
      const words = wordsOf(piece);
      // A word that is also a term, or part of one, has a meaning of its own in this project
      if (words.length === 0 || terms.some(name => isIn(words, name))) return;
      const key = words.map(word => (isAcronym(word) ? word : withoutAccents(word))).join(' ');
      const known = avoided.get(key) || { text: piece.trim(), words, terms: [] };
      if (!known.terms.includes(term)) known.terms.push(term);
      avoided.set(key, known);
    })
  );

  return [...avoided.values()].flatMap(({ text, words, terms: names }) => {
    const ids = rules.filter(rule => isIn(words, rule.words)).map(rule => rule.id);
    if (ids.length === 0) return [];
    const name = names.length > 1 ? `${names.slice(0, -1).join(', ')} ou ${names[names.length - 1]}` : names[0];
    return [`${listOf(ids)} ${ids.length > 1 ? 'usam' : 'usa'} "${text}". Na Linguagem ubíqua, o termo é ${name}.`];
  });
};
