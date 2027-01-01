import type { ConceptField, ConceptFieldType, RequirementsDocument } from '../types/project';
import { changeById } from './arrayUtils.ts';
import { newId } from './domainModel.ts';
import { nameKey } from './mermaid/mermaidText.ts';
import { isReportCategory, SAMPLE_REPORT_VALUES } from './requirementsUtils.ts';

/**
 * The field dictionary as a table in text, and back: what an AI answers, what a spreadsheet copies and what the repository
 * publishes in docs/requisitos/requisitos.md. The table says less than the project, so what it does not say stays as it was.
 */

type ReportUsage = NonNullable<ConceptField['reportUsage']>;

/**
 * Every type of the dictionary. `standard` is what the table writes: the form control of HTML (and `combobox`, of WAI-ARIA),
 * names any AI and any form library know. `type` is what the JSON keeps: the course skeleton reads it, so it never changes.
 */
export const FIELD_TYPES: { type: ConceptFieldType; standard: string; label: string; hint: string }[] = [
  { type: 'text', standard: 'text', label: 'Texto', hint: 'texto curto. Também para dinheiro, telefone e CPF' },
  { type: 'number', standard: 'number', label: 'Número', hint: 'número que se conta ou se soma' },
  { type: 'date', standard: 'date', label: 'Data', hint: 'só a data' },
  { type: 'datetime', standard: 'datetime-local', label: 'Data e hora', hint: 'a data com a hora' },
  { type: 'select', standard: 'select', label: 'Seleção Dropdown', hint: 'escolher uma opção de uma lista fixa, como a situação' },
  { type: 'select-filter', standard: 'combobox', label: '🔍 Seleção Dropdown (Filtro)', hint: 'escolher um registro de outro conceito, com busca' },
  { type: 'multi-select', standard: 'select multiple', label: '➕ Seleção Múltipla (com List View/+)', hint: 'escolher várias opções' },
  {
    type: 'multi-select-detail',
    standard: 'select multiple + text',
    label: '➕ Seleção Múltipla + Texto Adicional',
    hint: 'várias linhas dentro do registro, cada uma com um texto, como os itens de um pedido e a quantidade'
  },
  { type: 'boolean', standard: 'checkbox', label: 'Caixa Seleção (Sim/Não)', hint: 'sim ou não' },
  { type: 'textarea', standard: 'textarea', label: 'Texto Longo', hint: 'texto de várias linhas' },
  { type: 'email', standard: 'email', label: 'E-mail', hint: 'endereço de e-mail' },
  { type: 'image', standard: 'file (image)', label: '📷 Imagem / Foto', hint: 'foto ou imagem enviada' }
];
export const typeInfo = (type: ConceptFieldType) => FIELD_TYPES.find(info => info.type === type) ?? FIELD_TYPES[0];

const REPORT_WORDS: Record<ReportUsage, string> = { filter: 'filtro', column: 'coluna', totalization: 'total' };
const HEADERS = ['Campo', 'Tipo', 'Uso', 'Observação'];

/* ------------------------------------------------------------------ *
 * Writing
 * ------------------------------------------------------------------ */

const markdownRow = (cells: string[]): string => `| ${cells.map(cell => cell.replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')).join(' | ')} |`;
/** Any rows as a Markdown table. The first one is the header. */
export const markdownTable = ([header = [], ...rows]: string[][]): string =>
  [markdownRow(header), `|${'---|'.repeat(header.length)}`, ...rows.map(markdownRow)].join('\n');

const isList = (type: ConceptFieldType | undefined): boolean => !!type && /select/.test(type);
/** In a column or a total of a report, the options are the values the prototype shows. */
const hasSamples = (usage: ConceptField['reportUsage']): boolean => usage === 'column' || usage === 'totalization';

export const usageText = ({ required, readOnly, reportUsage }: ConceptField, isReport: boolean): string =>
  isReport ? REPORT_WORDS[reportUsage ?? 'column'] : `${required ? 'obrigatório' : 'opcional'}${readOnly ? ', só leitura' : ''}`;

/** What the student wrote, and not the sample every new field of a report is born with. */
const ownOptions = ({ type, options, reportUsage }: ConceptField, isReport: boolean): string => {
  const written = (options || '').split('\n').map(line => line.trim()).filter(Boolean).join('; ');
  const isSample = isReport && Object.values(SAMPLE_REPORT_VALUES).includes(written);
  return !isSample && (isReport && hasSamples(reportUsage ?? 'column') ? true : isList(type)) ? written : '';
};
export const noteText = (field: ConceptField, isReport: boolean): string => {
  const options = ownOptions(field, isReport);
  const label = isReport && hasSamples(field.reportUsage ?? 'column') ? 'Exemplos' : 'Opções';
  return [options && `${label}: ${options}.`, field.description?.trim()].filter(Boolean).join(' ');
};

export const writeFieldTable = (fields: ConceptField[], isReport: boolean): string =>
  markdownTable([HEADERS, ...fields.map(field => [field.name, typeInfo(field.type).standard, usageText(field, isReport), noteText(field, isReport)])]);

/* ------------------------------------------------------------------ *
 * Reading
 * ------------------------------------------------------------------ */

/** A line of the table. What is undefined was not said, and does not change the field the project already has. */
export interface TableField {
  name: string;
  type?: ConceptFieldType;
  /** A type nobody knows, as typed. */
  unknownType?: string;
  required?: boolean;
  readOnly?: boolean;
  reportUsage?: ReportUsage;
  options?: string;
  description?: string;
}

export interface FieldTableReading {
  fields: TableField[];
  /** Names that came twice: only the first line counts. */
  repeated: string[];
  /** Other tables of fields in the same text, left out. */
  otherTables: number;
  /** Why the text cannot be used at all. */
  problem?: string;
}

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const LIST = /\b(?:lista|selec|select|drop-?down|combo|enum|radio|opcao|opcoes|escolha|multi|array|datalist|autocomplete|chave estrangeira|referencia|fk\b)/;
/** In this order: "Caixa Seleção" is not a list, "texto longo" is not a short text, and "data e hora" is not a date. */
const TYPE_RULES: [RegExp, ConceptFieldType][] = [
  [/\be-?mail\b/, 'email'],
  [/\b(?:image|imagem|foto|photo|picture|file|arquivo|upload)/, 'image'],
  [/\b(?:checkbox|bool|switch|toggle|logico)|\bsim ?(?:ou|e|\/) ?nao\b|\bcaixa (?:de )?selecao/, 'boolean'],
  [/\btext-?area\b|\btexto longo|\blong ?text|\bparagrafo|\bmultilinha|\bvarias linhas|\bmemo\b/, 'textarea'],
  [/\bdate-?time|\btimestamp|\bdate (?:and )?time|\bdata ?(?:e|\/|-|\+|com)? ?hora/, 'datetime'],
  [/\b(?:time|hora|horario)\b/, 'text'],
  [/\b(?:date|data|dia|month|mes|week)\b/, 'date'],
  // The guide of activity 03: money is a text until the class diagram gives it its type
  [/\b(?:dinheiro|moeda|monetari|money|currency|preco)|r\$/, 'text'],
  [/\b(?:number|numer|inteiro|int\b|integer|bigint|smallint|decimal|float|double|real\b|quantidade|range|percent)/, 'number'],
  [/\b(?:text|string|str\b|varchar|char|tel\b|telefone|url|link|search|password|senha|cpf|cnpj|cep\b|uuid|codigo)/, 'text']
];

/** The standard names, the ones of the screen, the ones of requisitos.md and the usual ones of databases and languages. */
export const typeOf = (text: string): ConceptFieldType | undefined => {
  const words = plain(text.replace(/[`<>"'*]/g, ' ')).replace(/\s+/g, ' ').trim();
  const isBoolean = TYPE_RULES[2][0].test(words);
  if (LIST.test(words) && !isBoolean) {
    if (/\+ ?te?xt|\btexto (?:em cada|adicional)|\bcom (?:um )?texto|\bdetal|\bdetail/.test(words)) return 'multi-select-detail';
    if (/\bmulti|-multi|\bvari[ao]s|\barray/.test(words)) return 'multi-select';
    return /busca|filtro|filter|pesquisa|combobox|autocomplete|datalist|search|estrangeira|referencia|\bfk\b/.test(words) ? 'select-filter' : 'select';
  }
  return TYPE_RULES.find(([rule]) => rule.test(words))?.[1];
};

type Column = 'name' | 'type' | 'usage' | 'required' | 'readOnly' | 'options' | 'note';
const COLUMN_RULES: [RegExp, Column][] = [
  [/^(?:campos?|nome|nomedocampo|atributo|field|name)/, 'name'],
  [/^(?:tipo|type)/, 'type'],
  [/^(?:uso|funcao|papel|usage)/, 'usage'],
  [/^(?:obrigat|requerid|required)/, 'required'],
  [/^(?:somenteleitura|soleitura|leitura|readonly)/, 'readOnly'],
  [/^(?:opcoes|opcao|valores|exemplos?|options)/, 'options'],
  [/^(?:obs|descricao|detalhe|comentario|nota|description|note)/, 'note']
];
const DEFAULT_COLUMNS: Column[] = ['name', 'type', 'usage', 'note'];
const columnsOf = (cells: string[]): (Column | undefined)[] => {
  const found = cells.map(cell => COLUMN_RULES.find(([rule]) => rule.test(nameKey(cell)))?.[1]);
  return found.map((column, i) => (found.indexOf(column) === i ? column : undefined));
};

/** A line of titles. "Nome | texto | obrigatório" looks like one, and is a field called Nome: a cell of it is a type. */
const isTitles = (cells: string[]): boolean => {
  const columns = columnsOf(cells);
  return columns.includes('name') && columns.some(column => column && !['name', 'note'].includes(column)) && !cells.some((cell, i) => !columns[i] && typeOf(cell));
};

const cleanCell = (cell: string): string => {
  const text = cell
    .replace(/<br\s*\/?>|&nbsp;|\u00a0/gi, ' ')
    .replace(/<\/?(?:b|i|em|strong|code|span|p)\b[^>]*>|\*\*|`/gi, '')
    .replace(/\\([*_#<>[\]-])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\*(.+)\*$/, '$1');
  return /^(?:[-–—]+|n\/a)$/i.test(text) ? '' : text;
};

const PIPE = /(?<!\\)\|/;
/** The cells of a line, or null when it is not of a table. A spreadsheet separates them with tabs. */
const cellsOf = (line: string): string[] | null => {
  const text = line.trim();
  if (!text.startsWith('|') && line.includes('\t')) return line.split('\t').map(cell => cell.replace(/^"(.*)"$/, '$1').replaceAll('""', '"'));
  if (!PIPE.test(text)) return null;
  return text.replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(PIPE).map(cell => cell.replaceAll('\\|', '|'));
};
const isRuler = (cells: string[]): boolean => cells.every(cell => /^\s*:?-+:?\s*$/.test(cell));

/** The tables of a text, whatever is written around them. */
const tablesOf = (text: string): string[][][] => {
  const tables: string[][][] = [[]];
  // A cell of a spreadsheet with more than one line comes between quotes
  const lines = text.replace(/(^|\t)"((?:[^"]|"")*)"(?=\t|\r?\n|$)/gm, (_, before: string, cell: string) => before + cell.replace(/\s*\r?\n\s*/g, ' ')).split(/\r?\n/);
  lines.forEach(line => {
    const cells = cellsOf(line);
    if (cells) tables[tables.length - 1].push(cells);
    else if (tables[tables.length - 1].length > 0) tables.push([]);
  });
  return tables.map(rows => rows.filter(row => !isRuler(row) && row.some(cell => cleanCell(cell)))).filter(rows => rows.length > 0);
};

const isYes = (cell: string): boolean => /^(?:s|sim|x|yes|y|true|verdadeiro|1|✓|✔|✅|☑)/.test(plain(cell)) || /^(?:obrigat|required)/.test(plain(cell));

const OPTIONS_LABEL = /(?:^|[\s(])(op[çc][õo]es|valores(?: poss[íi]veis)?|itens|exemplos?)\s*:\s*/i;
/** "C. Martin" does not end the sentence. */
const SENTENCE_END = /(?<!(?:^|[\s,;])\p{L})\.\s+(?=\p{Lu})|\.\s*$/u;
/** "Opções: aberto, fechado. Quem muda é o sistema." */
const readNote = (note: string): { options?: string; description?: string } => {
  const label = OPTIONS_LABEL.exec(note);
  if (!label) return { description: note || undefined };
  const rest = note.slice(label.index + label[0].length);
  const end = SENTENCE_END.exec(rest);
  const options = (end ? rest.slice(0, end.index) : rest).trim();
  const description = [note.slice(0, label.index), end ? rest.slice(end.index + end[0].length) : ''].map(part => part.trim()).filter(Boolean).join(' ');
  return { options: options || undefined, description: description || undefined };
};

const readUsage = (cell: string): ReportUsage | undefined => {
  const words = plain(cell);
  if (/filt|pesquisa/.test(words)) return 'filter';
  if (/tota|soma|sumario/.test(words)) return 'totalization';
  return /colun|exib/.test(words) ? 'column' : undefined;
};

const readRow = (cells: string[], columns: (Column | undefined)[], isReport: boolean): TableField => {
  const at = (column: Column): string | undefined => {
    const index = columns.indexOf(column);
    return index < 0 ? undefined : cells[index] ?? '';
  };
  const text = (column: Column): string => cleanCell(at(column) ?? '');
  // The tag is the answer in `<select>`, so the type is read before the cleaning
  const typed = (at('type') ?? '').trim();
  const type = typed && cleanCell(typed.replace(/[<>]/g, ' ')) ? typeOf(typed) : undefined;
  const field: TableField = { name: text('name').replace(/\s*\*+$/, ''), type };
  if (!type && text('type')) field.unknownType = text('type');

  const usage = plain(text('usage'));
  if (isReport) field.reportUsage = readUsage(usage);
  else {
    if (at('usage') !== undefined) {
      field.required = /obrigat|requir|requerid/.test(usage) && !/nao obrigat|not requir/.test(usage);
      field.readOnly = /leitura|read-?only/.test(usage);
    }
    if (at('required') !== undefined) field.required = isYes(text('required'));
    if (at('readOnly') !== undefined) field.readOnly = isYes(text('readOnly'));
  }

  const inType = isList(type) ? /\(([^()]*[,;|][^()]*)\)/.exec(cleanCell(typed))?.[1].replaceAll('|', ',') : undefined;
  const note = readNote(text('note'));
  const takesOptions = isList(type) || (isReport && hasSamples(field.reportUsage ?? 'column')) || !type;
  const options = text('options') || note.options || inType;
  if (takesOptions && options) field.options = options.trim();
  // A list of values in a field that is not a list is only an explanation
  const description = takesOptions || !note.options ? note.description : text('note');
  if (description) field.description = description;
  return field;
};

const NO_TABLE = 'Não achei uma tabela de campos neste texto. Ela precisa de uma linha de títulos, com Campo e Tipo, e de uma linha para cada campo.';

/** In a report, a name may be a filter and a column. */
const keyOf = ({ name, reportUsage }: Pick<ConceptField, 'name' | 'reportUsage'>, isReport: boolean): string =>
  isReport ? `${nameKey(name)}:${reportUsage ?? 'column'}` : nameKey(name);

/** Finds the table in whatever was pasted: the whole answer of an AI, cells of a spreadsheet or a piece of requisitos.md. */
export const readFieldTable = (text: string, isReport: boolean): FieldTableReading => {
  const nothing = { fields: [], repeated: [], otherTables: 0 };
  const tables = tablesOf(text);
  const titled = tables.flatMap(rows => {
    const at = rows.findIndex(isTitles);
    // A spreadsheet may have the name of the table above the titles, in a single cell
    const isFirst = rows.slice(0, at).every(row => row.filter(cleanCell).length === 1);
    return at >= 0 && isFirst ? [{ columns: columnsOf(rows[at]), rows: rows.slice(at + 1) }] : [];
  });
  // Cells copied without the line of titles: the second one has to be a type
  const untitled = tables.filter(rows => rows.every(row => row.length > 1 && typeOf(row[1]))).map(rows => ({ columns: DEFAULT_COLUMNS, rows }));
  const [table, ...others] = titled.length > 0 ? titled : untitled;
  if (!table) return { ...nothing, problem: NO_TABLE };

  const read = table.rows.map(row => readRow(row, table.columns, isReport)).filter(({ name }) => nameKey(name));
  const isFirst = (field: TableField, index: number): boolean => read.findIndex(other => keyOf(other, isReport) === keyOf(field, isReport)) === index;
  return {
    fields: read.filter(isFirst),
    repeated: read.filter((field, index) => !isFirst(field, index)).map(({ name }) => name),
    otherTables: others.length,
    problem: read.length === 0 ? 'A tabela tem os títulos, e nenhum campo embaixo deles.' : undefined
  };
};

/* ------------------------------------------------------------------ *
 * Applying
 * ------------------------------------------------------------------ */

export type FieldStatus = 'new' | 'changed' | 'same' | 'kept' | 'leaving';

export interface PlannedField {
  field: ConceptField;
  status: FieldStatus;
  /** What the field was, one sentence for each thing that changes. */
  changes: string[];
  unknownType?: string;
}

const createField = ({ name, type = 'text', required = true, readOnly = false, reportUsage = 'column', options, description }: TableField, isReport: boolean): ConceptField => ({
  id: newId('fld'),
  name,
  type,
  required,
  readOnly,
  ...(isReport && { reportUsage }),
  options: options ?? (isReport ? SAMPLE_REPORT_VALUES[reportUsage] : undefined),
  ...(description && { description })
});

const SETTINGS = ['name', 'type', 'required', 'readOnly', 'reportUsage', 'options', 'description'] as const;

/** Only what the table says differently from what it would say of the field today. The SAME field comes back when that is nothing. */
const updateField = (field: ConceptField, read: TableField, isReport: boolean): ConceptField => {
  const today = readFieldTable(writeFieldTable([field], isReport), isReport).fields[0];
  const changed = SETTINGS.filter(key => read[key] !== undefined && read[key] !== today?.[key]);
  if (changed.length === 0) return field;
  const updated: ConceptField = { ...field, ...Object.fromEntries(changed.map(key => [key, read[key]])) };
  // The sample of a column is not the one of a total
  if (isReport && changed.includes('reportUsage') && read.options === undefined && Object.values(SAMPLE_REPORT_VALUES).includes(field.options ?? '')) {
    updated.options = SAMPLE_REPORT_VALUES[updated.reportUsage!];
  }
  return updated;
};

const changesOf = (before: ConceptField, after: ConceptField, isReport: boolean): string[] =>
  [
    before.name !== after.name && `o nome era ${before.name}`,
    before.type !== after.type && `o tipo era ${typeInfo(before.type).label}`,
    usageText(before, isReport) !== usageText(after, isReport) && `era ${usageText(before, isReport)}`,
    noteText(before, isReport) !== noteText(after, isReport) && (noteText(before, isReport) ? `a observação era “${noteText(before, isReport)}”` : 'não tinha opções nem observação')
  ].filter((change): change is string => !!change);

/** Born from the button with the field empty, and never named. */
const isUnnamed = ({ name, type, options, description }: ConceptField): boolean => /^Campo \d+$/.test(name) && type === 'text' && !options && !description;

/** The fields the table does not have: what to do with them is up to the student, and a field nobody named may go. */
export const missingFields = (fields: ConceptField[], read: TableField[], isReport: boolean): { missing: ConceptField[]; worthKeeping: boolean } => {
  const missing = planFieldTable(fields, read, isReport, false).filter(({ status }) => status === 'leaving').map(({ field }) => field);
  return { missing, worthKeeping: missing.some(field => !isUnnamed(field)) };
};

/** What the dictionary becomes. With the missing ones kept, they stay in their places and the new ones come after. */
export const planFieldTable = (fields: ConceptField[], read: TableField[], isReport: boolean, keepMissing: boolean): PlannedField[] => {
  const matches = new Map<ConceptField, TableField>();
  const isTaken = (field: ConceptField): boolean => matches.has(field);
  const match = (item: TableField, isSame: (field: ConceptField) => boolean) => {
    const field = [...matches.values()].includes(item) ? undefined : fields.find(other => !isTaken(other) && isSame(other));
    if (field) matches.set(field, item);
  };
  read.forEach(item => match(item, field => keyOf(field, isReport) === keyOf(item, isReport)));
  // In a report, the same name with another use is the same field when no line of the table is exactly it
  if (isReport) read.forEach(item => match(item, field => nameKey(field.name) === nameKey(item.name)));

  const planned = (item: TableField): PlannedField => {
    const field = fields.find(other => matches.get(other) === item);
    if (!field) return { field: createField(item, isReport), status: 'new', changes: [], unknownType: item.unknownType };
    const updated = updateField(field, item, isReport);
    return { field: updated, status: updated === field ? 'same' : 'changed', changes: changesOf(field, updated, isReport), unknownType: item.unknownType };
  };
  const missing = fields.filter(field => !isTaken(field));
  if (!keepMissing || missing.length === 0) {
    return [...read.map(planned), ...missing.map((field): PlannedField => ({ field, status: 'leaving', changes: [] }))];
  }
  return [
    ...fields.map((field): PlannedField => (isTaken(field) ? planned(matches.get(field)!) : { field, status: 'kept', changes: [] })),
    ...read.filter(item => ![...matches.values()].includes(item)).map(planned)
  ];
};

/** Writes the plan over the dictionary of now: a colleague may have changed it while the table was being read. */
export const applyFieldTable = (doc: RequirementsDocument, categoryId: string, groupKey: string, read: TableField[], keepMissing: boolean): RequirementsDocument => {
  const functionalCategories = changeById(doc.functionalCategories, categoryId, category => {
    const fields = category.conceptFields?.[groupKey] || [];
    const next = planFieldTable(fields, read, isReportCategory(category.name), keepMissing).filter(({ status }) => status !== 'leaving').map(({ field }) => field);
    const isSame = next.length === fields.length && next.every((field, index) => field === fields[index]);
    return isSame ? category : { ...category, conceptFields: { ...category.conceptFields, [groupKey]: next } };
  });
  return functionalCategories === doc.functionalCategories ? doc : { ...doc, functionalCategories };
};
