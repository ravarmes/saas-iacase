import type { ActiveView } from '../context/ProjectContext';

/** Where each screen fits in the process, and the phrase to type in the chat. The words are the same in the guides and in the repository. */

const GUIDES = 'https://cursos.vargascode.com.br/cursos/curso-les/processo/atividades/';

export interface Activity {
  number: string;
  name: string;
  /** What the person does on this screen, and what is left to the AI. */
  here: string;
  /** What to type in the chat of the agent, in the folder of the repository. */
  phrase: string;
  /** What that phrase brings. */
  brings: string;
  guide: string;
}

const activity = (number: string, name: string, slug: string, here: string, verb: 'Elabore' | 'Confira', brings: string): Activity => ({
  number,
  name,
  here,
  phrase: `${verb} a atividade ${number}`,
  brings,
  guide: `${GUIDES}${number}-${slug}.html`
});

const DESCRIBE = activity('01', 'Descrever o sistema', 'descrever-o-sistema', 'Você escreve o que o cliente contou, e o que falta perguntar a ele.', 'Confira', 'a IA aponta o que falta na descrição');
const CONCEPTUAL = activity(
  '02',
  'Elaborar o modelo conceitual',
  'modelo-conceitual',
  'Você cria os cadastros e os processos, e depois liga uns aos outros no Modelo Conceitual.',
  'Confira',
  'a IA procura o conceito e a ligação que faltam'
);
const REQUIREMENTS = activity(
  '03',
  'Levantar os requisitos',
  'requisitos',
  'Clique em Gerar Requisitos por Conceitos, desmarque o que o negócio não tem, acrescente o que só ele faz e preencha os campos de cada conceito.',
  'Confira',
  'a IA procura o requisito e o campo que faltam'
);
const RULES = activity(
  '04',
  'Identificar regras de negócio e requisitos não funcionais',
  'regras',
  'Você escreve, na seção 4, as três regras que já conhece. As outras são propostas pela IA, e você confere.',
  'Elabore',
  'a IA propõe as regras e os requisitos não funcionais que faltam'
);
const CONTEXTS = activity('05', 'Definir os contextos delimitados', 'contextos', 'Você segue os quatro passos e depois preenche a Linguagem ubíqua e os Estados.', 'Confira', 'a IA procura a fronteira que atrapalha uma regra');
const SCHEDULE = activity(
  '06',
  'Elaborar o cronograma',
  'cronograma',
  'Cadastre a equipe e as horas por semana, use os dois botões Gerar Tarefas e diga quem faz cada uma.',
  'Confira',
  'a IA procura a tarefa sem dono e a que vem antes da hora'
);
const USE_CASES = activity('07', 'Elaborar os casos de uso', 'casos-de-uso', 'A IA escreve alguns por vez. Você lê cada um, corrige aqui e pede os próximos.', 'Elabore', 'a IA escreve os casos de uso que faltam');
const CLASSES = activity('08', 'Elaborar o diagrama de classes', 'diagrama-de-classes', 'Clique em Gerar Classes. A IA completa o desenho, e você confere e corrige aqui.', 'Elabore', 'a IA completa os agregados, os métodos e as linhas');
const DATABASE = activity('10', 'Elaborar o modelo do banco', 'modelo-do-banco', 'A IA escreve as tabelas no repositório, e elas aparecem aqui. Você só confere.', 'Elabore', 'a IA escreve as tabelas');

export const ACTIVITIES_OF_VIEW: Partial<Record<ActiveView, Activity[]>> = {
  'system-description': [DESCRIBE],
  'domain-concepts': [CONCEPTUAL],
  'conceptual-model': [CONCEPTUAL],
  requirements: [REQUIREMENTS, RULES],
  'domain-model': [CONTEXTS],
  schedule: [SCHEDULE],
  usecases: [USE_CASES],
  'uc-diagram': [USE_CASES],
  'class-diagram': [CLASSES],
  'database-model': [DATABASE]
};

/** '03 e 04' */
export const activityNumbers = (view: ActiveView): string => (ACTIVITIES_OF_VIEW[view] || []).map(({ number }) => number).join(' e ');
