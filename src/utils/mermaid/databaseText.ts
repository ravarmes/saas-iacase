import type { DatabaseColumn, DatabaseModel, DatabaseTable, DomainModel } from '../../types/project';
import { colorOfContext } from '../domainModel.ts';
import { escapeText, keysFor, toKey, type MermaidDrawing } from './mermaidText.ts';

/** The tables as Mermaid text, each context in its own box. Only for reading: the ones who write the tables are the migrations. */

const idOf = ({ schema, name }: { schema: string; name: string }): string => `${schema}.${name}`;
/** Mermaid takes letters, digits, hyphens, underscores, parentheses and brackets in a type. */
const typeOf = (type: string): string => type.replace(/[^\w()[\]-]+/g, '_') || 'text';
const marksOf = ({ primaryKey, references }: DatabaseColumn): string => (primaryKey || references ? ` ${[primaryKey && 'PK', references && 'FK'].filter(Boolean).join(', ')}` : '');
/** What the person looks for in a column: may it be empty, and whose is an id whose table is not in the drawing. */
const noteOf = ({ required, primaryKey, identifies }: DatabaseColumn, isDrawn: (table: string) => boolean): string => {
  const owner = identifies && idOf({ schema: identifies.schema, name: identifies.table });
  const notes = [!required && !primaryKey && 'nulo', owner && !isDrawn(owner) && `id de ${owner}`].filter(Boolean);
  return notes.length > 0 ? ` "${escapeText(notes.join(', '))}"` : '';
};

/** The columns of one key are one line: a key of two columns has the same constraint in both. */
const keysOf = (table: DatabaseTable): DatabaseColumn[][] => {
  const groups = new Map<string, DatabaseColumn[]>();
  table.columns.filter(({ references }) => references).forEach(column => {
    const constraint = column.references!.constraint ?? column.name;
    groups.set(constraint, [...(groups.get(constraint) || []), column]);
  });
  return [...groups.values()];
};

export const databaseDrawing = ({ tables }: DatabaseModel, model?: DomainModel): MermaidDrawing => {
  const keys = keysFor(tables.map(table => ({ id: idOf(table), name: table.name })));
  const schemas = [...new Set(tables.map(({ schema }) => schema))];
  const contextOf = (schema: string): string | undefined => tables.find(table => table.schema === schema)?.context;
  const entity = (table: DatabaseTable): string[] => [
    `    ${keys.get(idOf(table))}["${escapeText(table.name)}"] {`,
    ...table.columns.map(column => `      ${typeOf(column.type)} ${column.name}${marksOf(column)}${noteOf(column, table => keys.has(table))}`),
    '    }'
  ];
  const lines = tables.flatMap(table => {
    const from = keys.get(idOf(table));
    const own = keysOf(table).flatMap(columns => {
      const { schema, table: name, unique } = columns[0].references!;
      const to = keys.get(idOf({ schema, name }));
      if (!to) return [];
      return [`  ${to} ${columns.every(({ required }) => required) ? '||' : '|o'}--${unique ? 'o|' : 'o{'} ${from} : "${columns.map(column => column.name).join(', ')}"`];
    });
    const abroad = table.columns.flatMap(({ name, identifies, required }) => {
      const to = identifies && keys.get(idOf({ schema: identifies.schema, name: identifies.table }));
      return to ? [`  ${to} ${required ? '||' : '|o'}..o{ ${from} : "${name}, sem FK"`] : [];
    });
    return [...own, ...abroad];
  });
  const text = [
    'erDiagram',
    '  direction LR',
    ...schemas.flatMap(schema => [
      `  subgraph ${toKey(`contexto ${schema}`)}["${escapeText(contextOf(schema) ? `${contextOf(schema)} · schema ${schema}` : `schema ${schema}`)}"]`,
      ...tables.filter(table => table.schema === schema).flatMap(entity),
      '  end'
    ]),
    ...lines
  ].join('\n');
  const style = schemas.flatMap(schema => {
    const fill = colorOfContext(model, contextOf(schema));
    return fill ? [`  style ${toKey(`contexto ${schema}`)} fill:${fill}33,stroke:#475569`] : [];
  });
  return { text, style, nodeIds: Object.fromEntries([...keys].map(([id, key]) => [key, id])), linkIds: {} };
};
