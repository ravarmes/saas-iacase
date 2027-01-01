import type { ConceptField, FunctionalRequirement, Project } from '../types/project';
import { FIELD_TYPES, markdownTable, writeFieldTable } from './fieldTable.ts';
import { conceptCategoryOf } from './requirementPlan.ts';

interface PromptSubject {
  /** Name of the concept or of the report. */
  title: string;
  categoryName: string;
  isReport: boolean;
  requirements: FunctionalRequirement[];
  fields: ConceptField[];
}

const line = (text: string | undefined): string => (text || '').replace(/\s+/g, ' ').trim();
const same = (a: string, b: string): boolean => line(a).toLowerCase() === line(b).toLowerCase();
const section = (title: string, ...parts: (string | false | null | undefined)[]): string | undefined => {
  const written = parts.filter(Boolean);
  return written.length > 0 ? [`## ${title}`, ...written].join('\n\n') : undefined;
};
const bullets = (items: string[]): string => items.map(item => `- ${item}`).join('\n');

const KINDS = {
  Cadastro: 'É um cadastro: algo que o sistema guarda.',
  Processo: 'É um processo: algo que acontece e fica registrado.'
};

/** The cautions are the ones of the guide of activity 03. */
const FIELD_ADVICE = [
  'Liste só o que a pessoa vê ou preenche nesta tela. Não invente o que o texto acima não sustenta.',
  'O que o sistema preenche, como a situação ou a data do registro, é "só leitura".',
  'O que se calcula na hora não é campo.',
  'Quem aponta para outro conceito é um `combobox`, sem escrever as opções e sem copiar os campos dele.',
  'Data é `date`, número é `number`, e dinheiro é `text`.',
  'Várias linhas dentro do registro, como os itens de um pedido, são um campo só, `select multiple + text`, com o nome Itens.',
  'Não inclua id, senha nem campos de auditoria.'
];
const REPORT_ADVICE = [
  'Os filtros são o que a pessoa escolhe antes de gerar, como o período.',
  'As colunas são o que cada linha do relatório mostra.',
  'Os totais resumem as linhas no fim.',
  'Não invente o que o texto acima não sustenta.'
];

const FIELD_EXAMPLE = [
  ['Nome', 'text', 'obrigatório', ''],
  ['Cidade', 'combobox', 'obrigatório', 'Vem do cadastro de Cidade.'],
  ['Situação', 'select', 'obrigatório, só leitura', 'Opções: Ativo, Inativo.'],
  ['Observações', 'textarea', 'opcional', '']
];
const REPORT_EXAMPLE = [
  ['Data de início', 'date', 'filtro', ''],
  ['Cidade', 'text', 'coluna', 'Exemplos: Vitória, Serra, Colatina.'],
  ['Visitas', 'number', 'coluna', 'Exemplos: 12, 8, 3.'],
  ['Total de visitas', 'number', 'total', 'Exemplos: 23.']
];

/**
 * What the student copies to any chat. That AI knows nothing about the project, so the request takes what the project
 * already says, and the format it has to answer in, which `readFieldTable` reads back.
 */
export const fieldTablePrompt = (project: Project, { title, categoryName, isReport, requirements, fields }: PromptSubject): string => {
  const concepts = project.domainConcepts || [];
  const concept = concepts.find(({ name }) => same(name, title));
  const kind = concept?.category ?? conceptCategoryOf(categoryName);
  const ruleIds = new Set(requirements.flatMap(({ businessRuleIds }) => businessRuleIds || []));
  const rules = (project.requirementsDoc?.businessRules || []).filter(({ id }) => ruleIds.has(id));
  const others = concepts.map(({ name }) => line(name)).filter(name => name && !same(name, title));
  const answers = (project.systemDescription?.questions || []).filter(({ question, answer }) => line(question) && line(answer));
  const told = project.systemDescription?.text?.trim();

  return [
    `Preciso dos campos ${isReport ? `do relatório "${title}"` : `da tela de "${title}"`} de um sistema. Proponha os campos com base no que está abaixo e responda no formato do fim desta mensagem.`,
    section(
      `O sistema: ${line(project.name) || 'sem nome'}`,
      line(project.requirementsDoc?.generalVision),
      told && `O que o cliente contou:\n\n${told}`,
      answers.length > 0 && `O que o cliente respondeu:\n\n${bullets(answers.map(({ question, answer }) => `${line(question)} ${line(answer)}`))}`,
      others.length > 0 && `Outros conceitos do sistema: ${others.join(', ')}.`
    ),
    section(
      isReport ? `O relatório: ${title}` : `O conceito: ${title}`,
      isReport ? 'Ele junta muitos registros para responder a uma pergunta de quem administra.' : kind && KINDS[kind],
      line(concept?.description),
      requirements.length > 0 && `Requisitos:\n\n${bullets(requirements.map(({ name, actor, purpose }) => `${line(name)}${line(actor) && ` (${line(actor)})`}${line(purpose) && `: ${line(purpose)}`}`))}`,
      rules.length > 0 && `Regras de negócio:\n\n${bullets(rules.map(({ id, statement }) => `${id}: ${line(statement)}`))}`
    ),
    fields.length > 0 && section('Os campos que já tenho', 'Complete e corrija. O campo que continua fica com o mesmo nome.', writeFieldTable(fields, isReport)),
    section('Como escolher os campos', bullets(isReport ? REPORT_ADVICE : FIELD_ADVICE)),
    section(
      'O formato da resposta',
      'Uma tabela Markdown só, com estas quatro colunas. As linhas abaixo são só um exemplo:',
      markdownTable([['Campo', 'Tipo', 'Uso', 'Observação'], ...(isReport ? REPORT_EXAMPLE : FIELD_EXAMPLE)]),
      `**Tipo** é um destes, que são os controles de formulário do HTML:\n\n${bullets(FIELD_TYPES.map(({ standard, hint }) => `\`${standard}\`: ${hint}`))}`,
      isReport
        ? '**Uso** é `filtro`, `coluna` ou `total`.'
        : '**Uso** é `obrigatório` ou `opcional`. Acrescente `só leitura` ao que o sistema preenche.',
      isReport
        ? '**Observação**: nas colunas, três valores de exemplo depois de "Exemplos:". Nos totais, um. Nos filtros de lista, as opções depois de "Opções:".'
        : '**Observação**: nos tipos `select` e `select multiple`, as opções depois de "Opções:", separadas por vírgula. Nos outros, uma frase curta, só se ajudar.'
    ),
    'Depois da tabela, escreva até cinco perguntas sobre o que eu ainda preciso confirmar com o cliente.'
  ]
    .filter(Boolean)
    .join('\n\n');
};
