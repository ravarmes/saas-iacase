import type { DatabaseColumn, DatabaseRule, DatabaseTable, DiagramNode, Project, UMLAttribute } from '../types/project';

/**
 * Does the database say the same as the class diagram? The one who builds the tables is the AI, in the repository, and here the
 * student sees the rule of the course: between two tables of the same context there is a foreign key; the id of a table of another
 * context is only a column. Nothing is generated or changed here: a point that does not match is solved in a migration or in a class.
 */

export type CheckKind = 'mismatch' | 'foreignKey' | 'plainId' | 'look';

export interface DatabaseCheck {
  kind: CheckKind;
  /** The two sides, as the student reads them: what the diagram says and what the database has. */
  diagram: string;
  database: string;
}

type CheckInput = Pick<Project, 'classDiagram' | 'databaseModel' | 'domainModel'>;

const withoutAccents = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '');
/** ItemDoPedido, "Item do pedido" and item_do_pedido have the same words, and comoOClienteRespondeu has four. */
const wordsOf = (name: string): string[] =>
  withoutAccents(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** obra -> obras, exemplar -> exemplares, item -> itens, avaliacao -> avaliacoes, animal -> animais. */
const pluralsOf = (word: string): string[] => [word, `${word}s`, `${word}es`, word.replace(/m$/, 'ns'), word.replace(/ao$/, 'oes'), word.replace(/l$/, 'is'), word.replace(/il$/, 'is')];

const isNamedAfter = (table: DatabaseTable, label: string): boolean => {
  const [words, names] = [wordsOf(label), wordsOf(table.name)];
  return words.length === names.length && names.every((name, i) => pluralsOf(words[i]).includes(name));
};

const LINKING_WORDS = new Set(['a', 'o', 'as', 'os', 'da', 'de', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'por', 'para']);
/** valor and valor_centavos, dataDeEntrega and entregue_em do not: one of the names has to have all the words of the other. */
/** The column `id` is the table's own: it keeps neither `idObra` nor `exemplarIds`. */
const sharesWords = (a: string, b: string): boolean => {
  const [first, second] = [a, b].map(name => wordsOf(name).filter(word => !LINKING_WORDS.has(word)));
  if (first.length === 0 || second.length === 0) return false;
  const [few, many] = first.length <= second.length ? [first, second] : [second, first];
  if (few.join() === 'id' && many.length > 1) return false;
  return few.every(word => many.some(other => pluralsOf(word).includes(other) || pluralsOf(other).includes(word)));
};

/** The schema of a context, as the repository writes it. */
const schemaOf = (context: string): string => wordsOf(context).join('_');
const isOf = (table: DatabaseTable, context: string | undefined): boolean => !!context && (schemaOf(table.context || '') === schemaOf(context) || table.schema === schemaOf(context));

const nameOf = ({ schema, name }: DatabaseTable): string => `${schema}.${name}`;
const pointsTo = (column: DatabaseColumn, table: DatabaseTable): boolean => column.references?.schema === table.schema && column.references.table === table.name;
const keysFrom = (from: DatabaseTable, to: DatabaseTable): string[] => from.columns.filter(column => pointsTo(column, to)).map(({ name }) => name);

export const checkDatabase = ({ classDiagram, databaseModel, domainModel }: CheckInput): DatabaseCheck[] => {
  const tables = databaseModel?.tables || [];
  if (tables.length === 0) return [];
  const classes = (classDiagram?.nodes || []).filter(({ type }) => type === 'uml_class');
  const edges = classDiagram?.edges || [];
  const byId = new Map(classes.map(node => [node.id, node]));
  const parentOf = new Map(edges.filter(({ type }) => type === 'generalization').map(({ sourceNodeId, targetNodeId }) => [sourceNodeId, targetNodeId]));

  /** Its own table or, when it inherits, the one of the class above: the course keeps the whole family in one table. */
  const tableOf = (node: DiagramNode, seen = new Set<string>()): DatabaseTable | undefined => {
    const own = tables.find(table => isOf(table, node.context) && isNamedAfter(table, node.label));
    const parent = byId.get(parentOf.get(node.id) || '');
    if (own || !parent || seen.has(node.id)) return own;
    return tableOf(parent, seen.add(node.id));
  };
  const placed = new Map(classes.map(node => [node.id, tableOf(node)]));
  const isStored = (node: DiagramNode): boolean => node.category === 'aggregate root' || node.category === 'entity';
  /** One class and one table left over in a context are the same thing under two names: "Aviso" and "envios". */
  const renamed: { node: DiagramNode; table: DatabaseTable }[] = [];
  new Set(tables.map(({ schema }) => schema)).forEach(schema => {
    const taken = new Set(placed.values());
    const freeTables = tables.filter(table => table.schema === schema && !taken.has(table) && table.columns.some(({ name, primaryKey }) => primaryKey && name === 'id'));
    const freeClasses = classes.filter(node => isStored(node) && !placed.get(node.id) && tables.some(table => table.schema === schema && isOf(table, node.context)));
    if (freeTables.length !== 1 || freeClasses.length !== 1) return;
    placed.set(freeClasses[0].id, freeTables[0]);
    renamed.push({ node: freeClasses[0], table: freeTables[0] });
  });
  const classOf = (table: DatabaseTable): DiagramNode | undefined => classes.find(node => placed.get(node.id) === table && !byId.has(parentOf.get(node.id) || '')) ?? classes.find(node => placed.get(node.id) === table);
  const checks: DatabaseCheck[] = [];
  const add = (kind: CheckKind, diagram: string, database: string) => checks.push({ kind, diagram, database });

  // 1. Classes and tables. A context without any table is still to be done, and says it once.
  const empty = (domainModel?.contexts || []).filter(({ name }) => !tables.some(table => isOf(table, name))).map(({ name }) => name);
  empty.forEach(name => add('look', `Contexto ${name}`, 'ainda não tem tabela'));
  classes
    .filter(node => isStored(node) && !placed.get(node.id) && !empty.some(name => schemaOf(name) === schemaOf(node.context || '')))
    .forEach(node => add('mismatch', `Classe ${node.label}`, 'não tem tabela com o nome dela'));

  renamed.forEach(({ node, table }) => add('look', `Classe ${node.label}`, `é a tabela ${table.name}? O nome é outro`));

  // 2. Every line between two classes of the same context is a foreign key, straight or through a table that joins both
  const explained = new Set<string>();
  const explain = (from: DatabaseTable, columns: string[]) => columns.forEach(column => explained.add(`${nameOf(from)}.${column}`));
  edges.forEach(edge => {
    const [source, target] = [byId.get(edge.sourceNodeId), byId.get(edge.targetNodeId)];
    const [from, to] = [source && placed.get(source.id), target && placed.get(target.id)];
    if (!source || !target || !from || !to || edge.type === 'generalization') return;
    const line = `${source.label} ${edge.type === 'reference' ? '⇢' : '—'} ${target.label}`;
    if (from === to && source !== target && keysFrom(from, to).length === 0) return; // a family in one table
    const straight = [
      { table: from, columns: keysFrom(from, to) },
      { table: to, columns: from === to ? [] : keysFrom(to, from) }
    ].filter(({ columns }) => columns.length > 0);
    const joining = straight.length > 0 ? [] : tables.filter(table => table !== from && table !== to && keysFrom(table, from).length > 0 && keysFrom(table, to).length > 0);
    const found = [...straight, ...joining.map(table => ({ table, columns: [...keysFrom(table, from), ...keysFrom(table, to)] }))];
    found.forEach(({ table, columns }) => explain(table, columns));
    if (from.schema !== to.schema) return; // the class diagram already asks to delete this line
    if (found.length > 0) add('foreignKey', line, found.map(({ table, columns }) => `${table.name}.${columns.join(', ')}`).join(' e '));
    else add('mismatch', line, `nenhuma chave estrangeira entre ${from.name} e ${to.name}`);
  });

  // 3. What each column points to
  tables.forEach(table =>
    table.columns.forEach(({ name, references, identifies }) => {
      const owner = classOf(table)?.label ?? table.name;
      const column = `${table.name}.${name}`;
      const other = references ?? identifies;
      if (!other) return;
      const otherTable = tables.find(({ schema, name: called }) => schema === other.schema && called === other.table);
      const otherClass = (otherTable && classOf(otherTable)?.label) ?? other.table;
      const isAbroad = other.schema !== table.schema;
      if (references && isAbroad) add('mismatch', `${owner} e ${otherClass} são de contextos diferentes`, `${column} é chave estrangeira para ${other.schema}.${other.table}: tire o REFERENCES`);
      else if (identifies && isAbroad) add('plainId', `${owner} guarda o id de ${otherClass}`, `${column} é uma coluna comum, sem chave estrangeira: a tabela ${other.schema}.${other.table} é de outro contexto`);
      else if (identifies) add('mismatch', `${owner} e ${otherClass} são do mesmo contexto`, `${column} guarda o id e não é chave estrangeira: falta o REFERENCES`);
      else if (!explained.has(`${nameOf(table)}.${name}`) && classOf(table) && otherTable && classOf(otherTable)) {
        // A column named after the attribute may be a role the diagram keeps only as an id
        add('look', `${owner} e ${otherClass} não têm linha`, `${column} é chave estrangeira: falta a linha no diagrama?`);
      }
    })
  );

  // 4. What a class keeps has to be in its table. An id has one name only; the name of the others may differ a little
  const isKept = (attribute: UMLAttribute, node: DiagramNode, table: DatabaseTable): boolean => {
    const type = (attribute.type || '').replace(/\[\]|^(?:List|Set|Array)<|>$/g, '').trim();
    const valueObject = classes.find(other => other.category === 'value object' && other.label === type && schemaOf(other.context || '') === schemaOf(node.context || ''));
    const named = [attribute.name, type, ...(valueObject?.attributes || []).map(({ name }) => name)];
    const isColumn = (text: string): boolean => table.columns.some(({ name }) => sharesWords(text, name));
    // A list of values has a table of its own, which may be named after the attribute or after the type
    const isTable = (text: string): boolean => tables.some(({ schema, name }) => schema === table.schema && name !== table.name && sharesWords(text, name));
    return isColumn(attribute.name) || (!!valueObject && named.slice(2).some(isColumn)) || [attribute.name, type].some(isTable);
  };
  classes.forEach(node => {
    const table = placed.get(node.id);
    if (!table) return;
    (node.attributes || []).forEach(attribute => {
      const words = wordsOf(attribute.name);
      if (words.length > 1 && words[words.length - 1] === 'id') {
        if (!table.columns.some(column => wordsOf(column.name).join() === words.join())) add('mismatch', `Atributo ${node.label}.${attribute.name}`, `não há coluna ${words.join('_')} em ${table.name}`);
        // UML writes a value that is worked out, and not kept, with a slash before the name
      } else if (words.length > 0 && !attribute.name.trim().startsWith('/') && !isKept(attribute, node, table)) {
        add('look', `Atributo ${node.label}.${attribute.name}`, `não achei a coluna em ${table.name}: falta criar, ou ela tem outro nome?`);
      }
    });
  });
  return checks;
};

export interface TableGuarantees {
  table: string;
  context: string;
  /** The columns that may be empty. */
  nullable: string[];
  rules: DatabaseRule[];
  initialRows: number;
}

/** What each table requires by itself and what it leaves open: the drawing shows neither. Undefined when the repository did not tell the rules yet. */
export const guaranteesOf = (tables: DatabaseTable[]): TableGuarantees[] | undefined =>
  tables.some(({ rules }) => rules)
    ? tables.map(({ schema, context, name, columns, rules = [], initialRows = 0 }) => ({
        table: name,
        context: context ?? schema,
        nullable: columns.filter(({ required, primaryKey }) => !required && !primaryKey).map(column => column.name),
        rules,
        initialRows
      }))
    : undefined;
