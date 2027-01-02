# Diretrizes do Projeto: saas-iacase

Este arquivo documenta o contexto, tecnologias e regras de negócio específicas deste repositório para orientar o comportamento da IA em futuras solicitações.

## 💻 Tech Stack
- **Framework:** React 19 + Vite
- **Linguagem:** TypeScript estrito (`npx tsc --noEmit`)
- **Estilização/Icones:** TailwindCSS (presumido) + Lucide React
- **Diagramas:** Mermaid 13, com o ELK para a disposição (`services/mermaidRenderer.ts`)
- **Utilitários:** geração de DOCX (`docx`), exportação de PDF (`jspdf`, `html2canvas`)

## 🌐 Regras Globais de Comunicação
- **Idioma das respostas:** Português do Brasil (pt-BR).
- **Idioma do código:** Inglês para nomes de variáveis, funções, componentes e mensagens de commit.
- **Verificação obrigatória:** Toda alteração de código **deve** ser acompanhada por `npx tsc --noEmit -p tsconfig.app.json` (ou `npm run build`) e por `npm test`. Atenção: `npx tsc --noEmit` sem `-p` **não verifica nada** — o `tsconfig.json` raiz é apenas um arquivo de referências com `files: []`. Nenhum erro de tipagem deve ser ignorado.

## 📄 Regras de Negócio: Documento de Requisitos

As regras de leitura do documento vivem em `src/utils/requirementsUtils.ts`. `RequirementsView.tsx` (tela) e `exportService.ts` (HTML/PDF) **devem** usar os mesmos helpers — foi a divergência entre eles que fez o export imprimir "N/A" nas descrições de cliente/usuários.

### 1. Partes interessadas (Seção 1) são espelho do cadastro do projeto
- "Descrição do Cliente" = `project.client`; "Descrição dos Usuários" = `project.team`. São somente leitura na tela.
- `requirementsDoc.clientDescription` / `userDescription` são **apenas fallback legado** (documentos escritos antes de os campos virarem somente leitura). Use `resolveClientDescription` / `resolveUserDescription`, que retornam `null` quando nada foi informado — cada consumidor escolhe seu texto de vazio.

### 2. Subseções (2.x.y) e o Dicionário de Campos
- O agrupamento canônico é `groupRequirementsByConcept(category)`: nunca reimplemente o agrupamento por `subConcept` na tela ou no export.
- **Relatórios:** cada requisito criado em uma subseção de relatórios recebe um `reportKey` e vira uma subseção própria (2.3.1, 2.3.2, ...) com Dicionário de Campos próprio. O título da subseção acompanha o nome do requisito; a chave (`reportKey`) é estável, então renomear não órfã o dicionário.
- **Compatibilidade obrigatória:** requisitos sem `reportKey` (projetos feitos no CASE antigo e importados aqui) continuam agrupados por `subConcept`. Nenhuma migração automática pode ser introduzida — os projetos existentes devem renderizar exatamente como antes. Há uma exceção, aprovada pelo autor em 28/12/2026: a regra de negócio digitada com número (ver *Regras de Negócio e RNF*).
- A chave usada em `conceptFields` / `conceptPrototypes` é `group.key` (nunca o título exibido).

### 3. O que o aluno lê no PDF (`exportService.ts`)
- Pré e pós-condições saem **uma por linha** (`conditionLines`): projetos antigos ainda guardam ali os critérios numerados `[n.n]`.
- O contexto e a tabela de critérios só aparecem no caso de uso que os tem. Sem eles, o documento sai como sempre saiu.
- As colunas têm largura definida para que nenhuma palavra nem identificador quebre no meio, e linha de tabela, passo e fluxo alternativo não se dividem entre páginas.

## ⚖️ Regras de Negócio: a lista de Regras de Negócio e os RNF

**Inserir, Alterar, Excluir e Visualizar** (autor, 01/01/2027) são geradas para **todo** conceito, com os mesmos nomes no cadastro e no processo
(`CONCEPT_OPERATIONS`, em `requirementPlan.ts`). São quase os do menu padrão do TOTVS Protheus, que diz *Incluir* no lugar de *Inserir*, e não pedem troca: o
aluno desmarca o que o sistema não tem e acrescenta o que só o negócio dele faz (renovar, devolver, quitar). Trocar o nome pelo do negócio
("Emprestar exemplar") é opcional; o exemplo da biblioteca usa os quatro, e o glossário dele leva a palavra do balcão ao nome do sistema
("Emprestar": no sistema, é inserir um empréstimo).

- **Excluir** é para o lançamento feito por engano: sai das listas. **Cancelar** não é gerado: é requisito a mais, para quando o registro continua à
  vista como cancelado.
- Incluir, Remover, Consultar, Registrar e Cancelar, dos projetos antigos, continuam reconhecidos (`OPERATION_VERBS`), e nada é renomeado sozinho.

Regra de negócio não é requisito: ela valeria mesmo com fichas de papel. Por isso tem lista própria no Documento de Requisitos
(seção 4, `requirementsDoc.businessRules`), e requisito e critério de aceite **apontam** para ela. O código vive em
`src/utils/businessRules.ts` (módulo puro, com testes em `businessRules.test.mjs`), usado pela tela **e** pelo PDF.

- **O número é identidade** (`RN-01`), como o do critério: é dado uma vez, o maior já citado mais um, e nunca recalculado. Conta também o
  número que só aparece em critério, passo de fluxo, pré e pós-condição, nota de conceito ou texto antigo, para que ele não volte com
  outro significado.
- **Enunciado escrito uma vez.** O requisito guarda `businessRuleIds`; o critério guarda `rules`, que continua sendo **texto**
  (`"RN-01, RN-05"`): o JSON é um contrato com o esqueleto. Leia com `citedRules` e altere com `toggleRule`.
- Os cinco tipos (`RULE_TYPES`) são os da aula: fato, restrição, ativador de ação, inferência e cálculo.
- **O número do requisito (`RF07`) segue a ordem do documento só até o primeiro caso de uso.** Daí em diante ele é fixo, porque specs, ADRs e anotações do repositório o citam, e o
  novo recebe o próximo que ninguém teve (`renumberRequirements`, em `requirementPlan.ts`; `lastRequirementNumber` lembra o maior já apagado). O `npm run case` do esqueleto faz a mesma conta.
- **RNF só na seção 3**, com `measure` (como se confere). O requisito aponta para ele por `supplementaryIds`. O número também é o maior
  mais um: contar a lista repetia um número depois de uma exclusão, e salvar apagava o outro RNF.
- **Todo RNF diz onde vale:** em requisitos escolhidos (`supplementaryIds`, no requisito) ou no sistema todo (`appliesToAll`, no RNF).
  Marcar o sistema todo desfaz as ligações (`saveSupplementary`). O que não diz nem um nem outro aparece em "Falta"
  (`findSupplementaryIssues`), menos no documento que não tem regra de negócio nem ligação: esse é de antes das duas listas.
- **`nonFunctionalNotes` é campo antigo:** nada novo é escrito nele. A tela o mostra só quando há texto, com o botão "Transformar em
  regra de negócio".
- **A única conversão automática:** ao abrir o projeto, `convertTypedRules` leva para a lista as linhas numeradas (`RN-01 — …`) daquele
  campo. Como ela roda sem perguntar, uma linha é convertida inteira ou fica exatamente como estava: outro enunciado com o mesmo número,
  ressalva ("RN-01 (só para professor)") e citação de regra que ninguém escreveu esperam o aluno, e `findRuleIssues` as aponta. É
  idempotente e devolve o **mesmo objeto** quando não há linha numerada: esses projetos renderizam exatamente como antes. No PDF, a seção
  4 só existe quando há regras.
- **Editor aberto não grava a cópia inteira.** Regra, requisito e RNF guardam como estavam ao abrir (`opened`) e salvam só o que a pessoa
  mudou (`mergeEdited`, em `arrayUtils.ts`): um colega pode ter mexido no resto. O requisito é reencontrado por `findRequirementAgain`,
  porque o número dele muda quando alguém insere ou exclui outro acima. Item excluído por um colega não volta sozinho.
- `findRuleIssues` e `missingRuleIssues` alimentam as listas "Falta": avisam, nunca bloqueiam.

## ✅ Regras de Negócio: Critérios de Aceite

O caso de uso é a especificação: o repositório do aluno gera a spec a partir do JSON do projeto (`npm run specs`, no esqueleto do
curso), e cada critério vira um teste automatizado. As regras vivem em `src/utils/acceptanceCriteria.ts` (módulo puro, com testes em
`acceptanceCriteria.test.mjs`), usado pela tela **e** pelo PDF.

- **O número é identidade.** `[3.2]` é o critério 2 do UC03, e os testes do aluno o citam. Ele é dado uma vez (o maior mais um) e nunca
  recalculado: apagar um critério não renumera os outros. Critério antigo, ainda nas Pós-Condições, também conta. O número de um caso de uso novo segue a mesma regra (`nextUseCaseNumber`);
  projeto antigo com número repetido ganha na lista o botão "Número repetido: dar outro".
- **`origin` diz o que o critério verifica:** `'main'`, `'rule'` ou o `id` do fluxo alternativo, nunca o código (3a), que muda quando
  o fluxo troca de passo.
- "Dado", "quando" e "então" são impressos pelo documento; se o aluno também os digita, a limpeza os tira (`cleanGiven` e parentes).
- "Criar a partir dos Fluxos" deixa o "quando" vazio de propósito: é a parte que o aluno precisa pensar.
- A lista "Falta" **avisa, nunca bloqueia**.
- **Sem migração automática:** critério antigo, digitado nas Pós-Condições, só é movido quando o usuário clica no botão.
- O JSON é um contrato com o esqueleto: renomear `context`, `acceptanceCriteria` ou um campo deles quebra a geração da spec.

## 🧜 Regras de Negócio: Diagramas em Mermaid

Classes (e modelo conceitual), casos de uso, mapa de contexto e estados são desenhados pelo Mermaid. O diagrama de objetos e o Gantt, não.

- **O dado continua sendo o JSON do projeto**; o texto Mermaid sai dele e volta para ele. Cada diagrama tem um módulo puro em
  `src/utils/mermaid/` (`classText`, `useCaseText`, `contextMapText`, `stateText`), com três funções: escrever o texto (`...Drawing`), ler
  (`read...Text`) e aplicar (`apply...Text`, que troca ou só acrescenta). Testes em `mermaid.test.mjs`.
- **O aluno cria clicando ou colando texto**, nos quatro: `MermaidCanvas` cuida de seleção, ligação por dois cliques, dois cliques no vazio,
  zoom e teclado; `MermaidTextDialog` mostra o que entra, o que sai e as linhas que não entendeu, antes de aplicar.
- **Ninguém arruma caixas.** A posição é do Mermaid (ELK); `x` e `y` do JSON são só da ferramenta antiga e do diagrama de objetos.
- **O texto diz menos que o projeto.** Cada `apply*Text` lê antes o texto que o diagrama tem hoje: o que chega igual não foi mexido, e o item
  original fica inteiro (sentido da linha, `RN-01 (só para professor)`, atributo com parênteses). Campo novo que o texto não leva entra nessa
  regra, com teste de ida e volta. No modelo conceitual, e em "Só acrescentar", nenhum atributo ou método sai.
- **O texto do mapa não tira contexto que tem conceitos** (`contextsInUse`): isso só se faz pelos grupos.
- **As cores do desenho moram no `style` do `<svg>`**, como variáveis (`--_mb`, `--_l`). Quem recorta ou copia o SVG leva esse atributo; sem
  ele, toda caixa sai preta.
- Texto digitado pelo aluno passa por `escapeText` ou `escapeLabel`. O SVG vem de `renderMermaid` (`services/mermaidRenderer.ts`), o mesmo
  na tela e no PNG, e a biblioteca só é carregada quando um diagrama aparece.

## 🗺️ Regras de Negócio: Modelo de Domínio

O DDD estratégico do capítulo 1 do curso: subdomínios, contextos delimitados, mapa de contexto, linguagem ubíqua e estados. Tudo fica em
`Project.domainModel`, que é opcional e ausente até a primeira escrita. As regras vivem em `src/utils/domainModel.ts` (módulo puro, com
testes em `domainModel.test.mjs`).

- **O JSON é um contrato com o esqueleto do curso**, que gera dele `docs/dominio.md`, `docs/requisitos/requisitos.md`,
  `docs/analise/classes.md` e o glossário do `AGENTS.md`. Renomear um campo ou um valor (`'Principal'`, `'Camada anticorrupção'`,
  `'aggregate root'`) quebra essa geração. A ferramenta não exporta Markdown: o caminho é um só.
- **O contexto é ligado pelo nome** em conceito, caso de uso, classe, termo e máquina de estados, como já era antes desta seção. Por isso
  quem muda o nome passa por `renameContext` e `followContextNames`, e a escolha, onde existe, é pelo `ContextPicker`, nunca texto livre.
  Só as setas do mapa e o subdomínio usam o `id`. Nome usado e não registrado (projeto antigo) aparece na lista e em "Falta".
- **Os contextos saem de quatro passos** (`contextSteps.ts`, módulo puro, com testes; telas `GroupStep`, `CompareStep`, `NameStep` e
  `ContextMapTab`), aprovados pelo autor em 30/12/2026: agrupar os conceitos pelos eventos, comparar os grupos que se tocam pelas quatro
  pistas do capítulo 1 (palavras, pessoas, regras e registros), dar nome e ligar. O caminho fica em `domainModel.contextPlan`, opcional,
  que o esqueleto ignora.
  - **O contexto de um conceito só é escrito ali**, por `withPlan`, que leva junto a classe, os casos de uso, o termo e a máquina de estados do conceito.
    O que o aluno pôs à mão em outro contexto fica onde está.
    Antes do passo 3 nada tem contexto nem cor: em *Conceitos do Domínio*, no *Documento de Requisitos* e no modelo conceitual ele só
    aparece para leitura (`ContextTag`), depois de definido. Não ponha seletor de contexto nessas telas.
  - **Nada que o aluno respondeu se perde sem ele pedir**: o grupo que fica vazio passa as comparações dele a um dos que ele juntava
    (`withoutEmptyGroups`), e um grupo juntado guarda o nome que tinha (`formerContextId`), para o caso de ser separado de novo.
  - Três ou quatro pistas iguais juntam, três ou quatro que mudam separam. No empate a equipe decide e escreve o motivo. A ferramenta mostra o
    que o projeto já diz (linhas do modelo, regras, atores) e conta; quem responde é o aluno. A pista das palavras lê o nome e a finalidade
    do requisito, porque o nome só tem um conceito (*Inserir Empréstimo*); o agrupamento do passo 1 lê só o nome.
  - Contexto trocado no JSON, fora da ferramenta, vence o grupo guardado (`planOf`).
  - Contexto de relatório e de classe sem conceito de mesmo nome se escolhe no passo 3.
- **A ferramenta não decide pelo aluno.** Do diagrama de classes ela só percebe que existe uma ligação entre dois contextos
  (`relationHints`), e das regras, que uma vale nos dois (`mapHints`); quem fornece e o tipo da ligação são escolha dele. As listas "Falta" avisam, nunca bloqueiam.
- "Trazer dos Conceitos" cria um termo por conceito, com um nome no código sugerido. Nome que começa com minúscula é operação
  (`inserirDevolucao`), e por isso não vira classe.
- **A coluna "Não usar" contra as regras** (`forbiddenWordHints`, em `glossaryWords.ts`, com testes): a dica aparece na aba do glossário e
  no cartão das regras como "Confira", nunca em "Falta", porque a mesma palavra pode estar certa ali com outro sentido. Palavra que também é termo do
  glossário, ou parte de um, fica de fora de propósito; sigla só casa em maiúsculas ("OS" não é "os").

### Classes: contexto, categoria e agregado
- `DiagramNode.context`, `category` e `aggregateId` são opcionais. `findClassIssues` fica em silêncio enquanto nenhuma classe tem contexto
  nem categoria: os diagramas de outras disciplinas não os usam. No modelo conceitual, só o contexto é cobrado.
- **A cor do contexto registrado vence a `fillColor`** (`paintByContext`), na tela e no PNG. Ela nunca é copiada para a classe: mudar a cor
  do contexto repinta todas.
- **Gerar Classes** (`classModel.ts`, testado em `classModel.test.mjs`): `planClasses` propõe e `applyClassPlan` grava só o que ficou
  marcado no `ClassPlanDialog`. Uma classe por conceito, com os campos dos protótipos de tela como atributos, e as linhas do modelo
  conceitual (`planLines`). O campo que aponta para outro conceito vira a cópia do `id` (`obraId`), menos quando a linha do conceitual já
  diz isso no mesmo contexto. Nada do que o diagrama tem é apagado nem mudado, e gerar de novo só traz o que falta. O conceito com todos os requisitos em *Fica para depois* vem desmarcado. Métodos ficam para
  o aluno ou para a IA dele, no arquivo do repositório.

### Classes: a linha, o `id` e a seta tracejada
O padrão é publicado, e não uma regra desta ferramenta: Vernon (*Effective Aggregate Design*, parte II, "Reference Other Aggregates by
Identity"), como a Microsoft o desenha (*.NET Microservices: Architecture for Containerized .NET Applications*, figura 7-9). Aprovado pelo
autor em 29/12/2026.

| As duas classes estão | No diagrama de classes | No banco |
|---|---|---|
| no mesmo agregado | associação, linha cheia da raiz para a parte, sem o `id` | chave estrangeira |
| em agregados diferentes do mesmo contexto | o atributo `xId` **e** a seta tracejada (`type: 'reference'`) até a raiz do outro | chave estrangeira |
| em contextos diferentes | só o atributo `xId`, sem linha | coluna comum, sem chave estrangeira |

- A subclasse herda o `id` (`inheritsId`): nem a lista de pontos a conferir nem o *Gerar Classes* pedem outro.
- **A tela e o PNG perguntam a `classLineStyle`** (`classModel.ts`) como a linha é desenhada. A ponta da linha cheia é calculada e nunca
  gravada: diagrama sem agregado sai como sempre saiu, e o modelo conceitual não tem seta nenhuma.
- A `reference` sai de quem guarda o `id`. `toReference` acha esse lado (pelo atributo; sem ele, a única raiz é o destino; entre duas
  raízes, o `id` fica na ponta com muitos) e, se preciso, inverte a linha com as multiplicidades e os papéis; `reverseLinksOf` inverte junto as ligações do diagrama de objetos.
- Trocar a linha pela seta, ou traçar a seta, escreve o `xId` que faltar na classe de origem (`withReferenceId`).
- `findClassIssues` ensina o padrão, sem bloquear. Ele cala sobre objeto de valor, classe sem agregado e associação que tem classe associação.
- O id é reconhecido pelas palavras do nome (`exemplarAtribuidoId` é de `Exemplar`), e o nome de classe mais longo vence.

## 🗄️ Regras de Negócio: Modelo do Banco

`Project.databaseModel` guarda as tabelas de cada contexto. **Aqui elas só se leem** (autor, 31/12/2026): quem escreve as migrations é a IA, no
repositório, e quem as traz para o JSON é o `npm run banco` do esqueleto. Não ponha edição nem geração nesta tela: o banco passaria a ter
duas fontes.

- `DatabaseModelView` desenha (`databaseDrawing`, em `utils/mermaid/`) com uma caixa por contexto: a chave estrangeira é linha cheia, e o id de
  outro contexto é linha tracejada, com "sem FK".
- `checkDatabase` (`databaseModel.ts`, puro, com testes) compara as tabelas com o diagrama de classes e responde em quatro grupos: o que não
  bate, o que vale conferir, as chaves dentro do contexto e os ids sem chave. Ele avisa, nunca bloqueia. O conserto é numa migration ou numa classe.
- A família de uma herança fica numa tabela só. Uma classe e uma tabela que sobram no mesmo contexto são tratadas como a mesma coisa com
  dois nomes (`Aviso` e `envios`).

- **O que cada tabela garante** vem pronto do JSON (`table.rules`, `table.initialRows`), escrito pelo `npm run banco` a partir das migrations. A tela só mostra: não a faça
  deduzir regra nenhuma.
- O atributo sem coluna é sempre *Confira*, nunca *Não bate*: a comparação é pelas palavras do nome, e a coluna pode ter outro. `atributos.mjs`, no esqueleto, faz a mesma conta.

### O filtro *Mostrar*, por contexto
`ContextFilter` esconde o resto do desenho nesta tela e no Diagrama de Classes, para a letra ficar legível. É só da tela: não vai para o projeto. Com ele ligado, o botão
*Texto Mermaid* some, porque colar o texto de uma parte apagaria o que está escondido, e a classe nova nasce no contexto mostrado.

## 🧭 Regras de Negócio: As Atividades do Processo

A faixa no alto das telas (`ActivityStrip`) e os números da barra lateral vêm de `src/utils/activities.ts`, e de nenhum outro lugar.

- **As frases são as mesmas** nos guias do processo (repositório `cursos`, `cursos/curso-les/processo/atividades/`) e no `AGENTS.md` do esqueleto:
  "Elabore a atividade 07", "Confira a atividade 03". Mudou uma, mude nos três.
- O endereço de cada guia sai do número e do nome curto (`07-casos-de-uso.html`). Guia renomeado no `cursos` quebra o link daqui.
- A faixa diz o que a pessoa faz nesta tela e o que fica para a IA. O IACASE não chama IA nenhuma.
- **Descrição do Sistema** (`Project.systemDescription`, em `systemDescription.ts`): o que o cliente contou e as perguntas a ele. A frase que diz
  para que o sistema serve continua em `requirementsDoc.generalVision`, a mesma da seção 1 do *Documento de Requisitos*.

## 📥 Regras de Negócio: Abrir e Salvar o Projeto

O botão "Abrir" tem três caminhos (`src/components/repository/`): a pasta do repositório, que fica **ligada**; o link do GitHub e um arquivo,
que abrem **cópias**. `?repo=dono/repositorio` no endereço abre o link direto.

- **O arquivo ligado é `docs/case/<SIGLA>-Projeto.json`** (`repositoryLink.ts`), o mesmo de que o esqueleto do curso gera os documentos, no
  mesmo formato do `npm run case`. A pasta fica lembrada em IndexedDB, e o navegador pede a permissão de novo a cada visita ("Reconectar").
- **Quem ganha é decidido por `nextStep`** (`fileSync.ts`, puro, com testes), que compara os dois lados com a última vez em que estavam
  iguais: mudou só aqui, grava; mudou só no arquivo, abre e mostra o que mudou, com "Desfazer"; mudou nos dois, pergunta.
- **A marca de "estavam iguais" mora no mesmo texto dos projetos**, no localStorage (`storedProjects.ts`), e nunca separada: com ela à parte, uma
  cópia velha (outra aba, navegador sem espaço) parecia mudança feita aqui e ia para cima do arquivo.
- **Na sala, arquivo mais antigo que o daqui pergunta** (`older`): é o Git trocando de branch, e abrir mudaria o projeto do grupo inteiro.
- **"Desfazer" volta ao que havia antes do aviso**, mesmo que a IA tenha gravado várias vezes, e pergunta se a tela também mudou depois.
- **A ordem dos campos não é mudança** (`contentOf`), porque a sala não a guarda; ao gravar, vale a do arquivo (`fileTextOf`).
- **Nunca se grava por cima sem saber o que há lá:** arquivo ilegível (a IA pode estar no meio da escrita), sumido ou em conflito para a
  gravação e fica à vista na etiqueta do cabeçalho.
- Todo projeto que chega de fora, por qualquer caminho, passa por `opened` (`openedProject.ts`), que é idempotente. Sem isso, abrir já contaria como mudança.
- Do GitHub só se lê, e só de repositório público. Nada pede nem guarda senha ou token.
- O navegador que não tem `showDirectoryPicker` (Firefox, Safari) usa o arquivo e o Backup JSON.
- **Projeto que já existe aqui abre a pergunta** (`ImportProjectModal`): substituir, importar como outro ou cancelar. `findProjectToReplace`
  (`projectImport.ts`, com testes) o reconhece pelo `id` e, se não achar, pela sigla mais o nome. O projeto que entra **mantém o `id` do arquivo**, que é o mesmo para o grupo todo: é por ele que a sala acha o projeto
  de cada um. Só ganha outro quando o `id` já está em uso. O exemplo tem um `id` só dele (`sampleProject.ts`), diferente do que está no repositório da biblioteca.
- **Quem é substituído mantém o `id`:** quem está numa sessão em grupo com ele continua no mesmo projeto.
- **`updatedAt` é o do arquivo**, e não a hora da importação: é por ele que a janela avisa que o arquivo é mais antigo que o daqui.

## 🤝 Regras de Negócio: Colaboração em Grupo (Supabase)

A sala guarda o projeto e um número de versão, que cresce a cada gravação. `RoomSync` (`src/utils/roomSync.ts`, com testes) mantém a tela e a sala iguais, e `mergeProjects` (`src/utils/mergeProjects.ts`, com testes)
junta o que cada um mudou. Antes valia o último projeto inteiro que chegasse, e isso apagava o trabalho de quem perdesse um aviso, ficasse sem rede ou escrevesse ao mesmo tempo que um colega.

- **Uma pergunta ao banco por vez.** Buscas e gravações passam pela mesma fila: nenhuma resposta passa na frente de outra. Não chame `openRoom` nem a gravação por fora dela.
- **Quem grava diz de qual versão partiu.** Se a sala já está em outra, o banco não grava e devolve o que tem. Os dois são juntados, e o resultado é enviado.
- **O que precisa ir é a diferença entre a tela e a última versão em comum**, e não uma marca posta por quem edita: nenhuma função de edição avisa a sala.
- **Juntar é por campo e por item.** O que só um mudou fica. No mesmo campo, fica o daqui. Apagar não leva o que o outro estava editando. Tarefas e, antes do primeiro caso de uso, requisitos têm o número pelo lugar: são
  reconhecidos pelo que dizem, mesmo em outra linha ou com outro nome, e renumerados no fim. Dois itens novos com o mesmo número: o daqui recebe o seguinte, e o que o cita acompanha.
- **Data de tarefa não é edição.** Mudar uma duração desloca as datas das tarefas seguintes: contar isso como edição trazia de volta tarefa excluída. A junção ignora as datas e roda o motor no fim, também quando muda o início do projeto ou as horas por semana.
- **Lista sem `id`** (os passos de um fluxo) é juntada lugar por lugar quando ninguém pôs nem tirou nada. Fora disso, fica a daqui inteira.
- **O que o colega escreveu e perdeu o lugar nunca some calado.** `mergeProjects` devolve onde os dois mexeram (`overlaps`), e a versão dele fica na lista como cópia, "(versão do grupo, 14:32)", com um aviso na tela. No mesmo campo, uma cópia por encontro: a
  seguinte só depois de um minuto sem os dois se cruzarem nele.
- **Sem rede, a tela diz** (`roomState`): o botão da sala fica laranja, e a fila tenta de novo sozinha. Uma pergunta sem resposta conta como falta de rede depois de 30 segundos (`LONGEST_ANSWER`): sem esse limite ela segurava a fila, com a tela dizendo que estava salvo.
- **O aviso se perde quando o canal cai:** por isso a sala é buscada a cada conexão do canal, na volta da internet, na volta à aba e, enquanto o canal não funciona, de dez em dez segundos.
- **Sair envia antes o que ainda não foi**, e pergunta se não conseguir. Excluir o projeto da sala passa pelo mesmo caminho.
- **`receive` usa `flushSync`**, e `projectsRef` é escrito num *layout effect*: logo depois de receber, a fila compara a tela com a sala, e a tela já tem de ser a nova.
- **O banco é dividido com outros SaaS do autor.** Tudo o que é daqui tem o prefixo `saas_iacase_`, e a única fonte é `supabase/schema.sql`: a janela mostra esse mesmo arquivo (`?raw`). Mudou o banco? Mude o
  arquivo, que pode ser rodado de novo, e peça ao autor que o cole no SQL Editor.
- **A tabela não se abre à API.** Não há login, e a chave é pública: a leitura aberta deixaria qualquer pessoa listar os projetos de todos os grupos. RLS ligada, nenhuma política, e só as funções
  `saas_iacase_open_project` e `saas_iacase_save_project`, que pedem o código da sala. Por isso o código é sorteado com `crypto` e tem dez sinais (`src/utils/roomCode.ts`, com testes).
- **O aviso não leva o projeto.** `postgres_changes` exigiria a leitura aberta, e a mensagem de *broadcast* tem limite de tamanho: o canal só diz `project-changed`, e quem ouve busca pela função.
- **O banco tem teto** (`schema.sql`): 3 MB por projeto, 200 salas novas por dia e a soma dos projetos (60 MB para sala nova, 120 MB para gravar), porque um banco cheio para os outros SaaS também. A recusa chega à tela com a frase do próprio SQL.
  O teto não é o tamanho em disco: cada gravação deixa a versão anterior lá até a limpeza do PostgreSQL, o espaço não volta sozinho, e a tabela travaria para sempre. Com muito a limpar, a gravação é recusada por um instante (`53100`), e a fila tenta de novo.
- **A sala é de um projeto só** (`SharedRoom`, em `src/utils/sharedRoom.ts`, com testes): o que estava aberto quando ela foi criada, ou o que veio ao entrar. O que vai e o que chega mexem só nele, esteja aberto ou não. Antes a sala seguia o projeto aberto: criar outro projeto dentro dela trocava o trabalho do grupo inteiro pelo projeto vazio, e a mudança de um colega caía em cima do projeto que estivesse na tela.
- **Quem apaga a sua cópia do projeto da sala sai da sala**; o grupo não perde nada.
- **Entrar de novo na sala não apaga o que foi feito fora dela.** Recarregar a página tira da sala, e o trabalho segue sozinho. `copyBeforeRoom` compara o projeto daqui com o da última vez em que ele e a sala estavam iguais: se mudou, ele fica na lista como cópia, "(antes da sala)", e a janela avisa.
- **O exemplo pode ser o projeto da sala:** voltar ao original pede confirmação, porque vale para o grupo inteiro.
- **Campos de texto de alta frequência usam `BufferedTextInput`** (`src/components/common/`): o rascunho local vence enquanto o campo está focado, para que um snapshot remoto não reescreva o que está sob o cursor.
- **O que um campo com rascunho grava é uma função do estado atual**, nunca o documento ou o diagrama da última renderização: `updateRequirementsDoc`, `updateUseCases`, `updateDomainModel`, `updateClassDiagram` e `updateObjectDiagram` aceitam `current => …`. Use `changeById` (`src/utils/arrayUtils.ts`): se um colega apagou o item enquanto o texto esperava a pausa, ele devolve a mesma lista, e nada é gravado. Gravar o documento da última renderização trazia o item de volta e desfazia o trabalho do colega.
- **Nenhum campo guarda cópia do projeto em `useState` para gravar ao sair.** A Visão Geral fazia isso: sair do campo sem digitar desfazia a edição do colega, e trocar de projeto levava o texto de um para o outro.

## 📅 Regras de Negócio: Cronograma e Gráfico de Gantt

O agendamento vive em `src/services/scheduleEngine.ts` — um módulo **puro** que implementa o método do caminho crítico (CPM) no modelo do Microsoft Project / OpenProject. `ScheduleView.tsx` é apenas a interface: ela **não** calcula datas.

### 1. Regra de ouro: datas são saída, nunca entrada
- `startDate` / `endDate` de uma `ScheduleTask` são **resultado** do motor. A entrada do agendamento é `predecessors` + `constraintType`/`constraintDate`.
- Derivar o agendamento a partir da `startDate` armazenada foi a causa do antigo "efeito catraca" (datas só avançavam e nunca relaxavam quando a predecessora terminava mais cedo). Não reintroduza esse acoplamento.
- Restrições, no padrão do MS Project: `ASAP` (dirigida só pelas predecessoras), `SNET` (não iniciar antes de — piso) e `MSO` (deve iniciar em — fixa, gera aviso de conflito). Editar a data na interface cria uma restrição, não uma data "solta".

### 2. Precedência e recurso são passagens SEPARADAS
- A passagem direta (forward pass) considera **apenas** vínculos, restrições e calendário de dias úteis. Vínculos suportados: `FS`/`SS`/`FF`/`SF` com retardo (lag) em dias úteis, positivo ou negativo.
- Sobrealocação de recurso é resolvida **depois**, pelo nivelamento opcional (`levelResources`), equivalente ao "Nivelar Recursos" do MS Project. Cada pessoa faz uma tarefa por vez, **na ordem da lista**: a ordem das linhas é a ordem do trabalho, e predecessora só se põe onde uma fatia espera a de outra pessoa. Só a **prioridade** passa na frente da ordem, como no MS Project: as fatias geradas nascem todas com a mesma, e quem a muda na tarefa escolhe isso.
- **Nunca misture as duas coisas.** O bug original vinha justamente disso: a data de término de uma predecessora era calculada considerando a carga horária de tarefas posicionadas depois dela na lista, o que empurrava a sucessora dias além do término real da predecessora.

### 3. Calendário e datas (Timezone)
- **Nunca use `new Date(string)` com strings 'YYYY-MM-DD'** (interpretação em UTC → barras deslocadas no Gantt). Use sempre os utilitários do motor: `parseLocalDate`, `formatLocalDate`, `addWorkingDays`, `snapToWorkingDay`, `workingDayOffset`.
- Sáb/Dom são pulados (feriados são suportados via `WorkCalendar`).
- **O dia de trabalho sai de `project.hoursPerWeek`** (`hoursPerDayOf`: horas por semana / 5; ausente = 40, ou seja, 8 h por dia). Um aluno com 10 horas por semana trabalha 2 por dia, e uma tarefa de 8 h ocupa quatro dias dele. Nunca escreva 8 no lugar dela: a tela dizia que sobravam semanas a quem não tinha horas para terminar. Mudar as horas ou o início do projeto refaz as datas gravadas (`withScheduledDates`, em `updateProject`): o esqueleto lê as do arquivo.

### 4. Garantias do motor
- Ciclos são detectados (`findDependencyCycles`) e reportados sem travar a interface; a criação de um vínculo circular é bloqueada antes de acontecer (`wouldCreateCycle`).
- A passagem inversa (backward pass) produz datas tardias, folga total, folga livre e o caminho crítico.
- Ids das tarefas espelham a ordem das linhas e são renumerados a cada reordenação — use `remapTaskIds` para reescrever os vínculos junto.
- **Apagar uma tarefa não solta as seguintes** (`removeScheduleTask`): quem esperava por ela passa a esperar o que ela esperava. Antes, a *Implantação* ia para o primeiro dia.
- As fatias geradas esperam a última tarefa de documentação (`lastDocumentationTask`), e as horas de uma tarefa valem para cada pessoa dela (`effortOf`). Gerar os documentos depois das fatias só mexe nas que estão como nasceram (`waitForDocuments`): data, predecessora ou situação escolhida por alguém fica.
- **O campo que edita uma tarefa grava nela, e não no id** (`sameTask`): em grupo, a lista muda enquanto o campo está aberto, e o id passa a ser de outra.
- **Requisito com `postponed`** (*Fica para depois*) está fora desta entrega: os planos de tarefa e de caso de uso não o oferecem, e ele continua no documento, com a marca. O comando `npm run atividade` do esqueleto lê o mesmo campo.
- Tarefas legadas (só com `dependencies: string[]`) são migradas por `normalizeScheduleTasks`, chamado no carregamento em `ProjectContext`.

## ✍️ Regras de Negócio: Vários Nomes de Uma Vez

Onde se cadastra por nome, "Cliente, Veículo, Peça" cria três itens. A separação vive em `src/utils/nameList.ts` (módulo puro, com testes), e o
campo com o botão é sempre o `AddNamesForm` (`src/components/common/`). O botão diz quantos vai criar antes do clique: "Adicionar (7)".

- **Só nome passa por ali.** Regra, pergunta, passo, tarefa, requisito e relatório são frases, com vírgulas próprias, e nunca são separados. O nome
  de um grupo no passo 3 (`NameForm`) é um só.
- Separam a vírgula, o ponto e vírgula e a quebra de linha. O "e" não separa ("Entrada e Saída"), nem a vírgula entre parênteses ou num tipo
  ("Endereço (rua, número)", `Map<String, int>`).
- O que a lista já tem não é criado de novo, e o campo avisa. Onde o nome pode repetir, não se passa `existing`: termo do glossário e classe do
  diagrama de classes (um por contexto) e campo de relatório (filtro e coluna).
- Nos diagramas (classe, ator e caso de uso) e no *Novo DCU*, o botão com o campo vazio faz o de sempre: cria um, com o nome pronto para ser trocado.
  Com nomes digitados, o primeiro criado fica selecionado, e o cursor continua no campo.
- **Conceito antigo com a lista inteira no nome** se separa ao ser editado e salvo (`renameOrSplit`): o primeiro nome fica com o `id`. Nada é separado
  sozinho ao abrir o projeto.
- Atributo e método aceitam a forma do diagrama: `nascimento: Date`, `emprestar(hoje: Date): void` (`attributeFrom` e `methodFrom`, em `classModel.ts`).

## 📋 Regras de Negócio: Colar Tabela no Dicionário de Campos

O dicionário de um conceito ou relatório entra de uma vez por uma tabela: a resposta de uma IA, células de uma planilha ou um pedaço de
`docs/requisitos/requisitos.md`. As regras vivem em `src/utils/fieldTable.ts` (puro, com testes), a janela é o `FieldTableDialog`, e o pedido que o
aluno copia para a IA sai de `src/utils/fieldTablePrompt.ts`, com o que o projeto já diz do conceito. O IACASE não chama IA nenhuma.

- **Os doze tipos moram em `FIELD_TYPES`**, e em nenhum outro lugar. `standard` é o controle de formulário do HTML (e `combobox`, do WAI-ARIA), que a
  tabela escreve; `label` é o nome da tela, que o guia da atividade 03 cita; `type` é o código do JSON, contrato com o esqueleto, e nunca muda.
- **A leitura aceita mais do que a escrita** (`typeOf`): o nome padrão, o da tela, o código, as palavras do `requisitos.md` e as comuns de banco e de
  linguagem. Tipo desconhecido não trava: o campo fica como texto, ou como estava, e a janela avisa.
- **A tabela diz menos que o projeto.** O que ela não traz fica como estava, com o mesmo `id`, e célula vazia não apaga opção nem observação. A tabela
  de hoje colada de volta não muda nada (`applyFieldTable` devolve o **mesmo objeto**). Atributo novo do campo entra nessa regra, com teste de ida e volta.
- **Campo que não está na tabela não sai calado:** ele aparece como "fica" ou "sai", e quem decide é o aluno. Só o "Campo 1" que ninguém nomeou vem
  marcado para sair.
- Nada muda antes de "Criar" ou "Aplicar". A prévia é a mesma conta que grava (`planFieldTable`).
- A observação (`description`) aparece embaixo do nome do campo quando existe, e vai para o `requisitos.md`.

## 🧩 Regras de Negócio: Diagrama de Objetos

Funcionalidade secundária: não tem entrada na barra lateral. Abre pelo botão "Diagrama de Objetos" do Diagrama de Classes, e `ClassDiagramView` alterna entre o editor de classes e `ObjectDiagramView`. As regras vivem em `src/utils/objectDiagram.ts` (módulo puro), usado pela tela e pelo export PNG.

- **O diagrama de classes é a fonte da verdade.** O objeto guarda `classId` e a ligação guarda `classEdgeId`. Nome da classe, slots (atributos próprios e herdados) e associações possíveis vêm sempre do diagrama de classes atual. Os valores ficam em `slotValues`, indexados pelo id do atributo. Uma ligação que não corresponde mais a nenhuma associação aparece tracejada em vermelho e nunca é apagada sozinha.
- **Gerado uma vez só.** `Project.objectDiagram` é opcional e fica ausente até a primeira abertura. Depois disso, só "Gerar Novamente" (com confirmação) substitui o que o usuário editou.
- **Geração:** 2 objetos por classe, e o objeto k de uma classe é ligado ao objeto k da outra.
  - Uma associação paralela **com as mesmas multiplicidades** (mandante/visitante) é rotacionada para ligar objetos diferentes.
  - Com multiplicidades diferentes (joga/capitão), a ligação mantém o mesmo par.
  - Depois disso, os limites mínimos são completados sem estourar os máximos.
  - Associação com classe associativa vira um objeto da classe associativa ligado às duas pontas (um por ligação, sem sobra).
  - Uma ponta de associação alcança os objetos da classe **e das subclasses** (um Cliente também é Pessoa).
- **Verificação de multiplicidades** (`findMultiplicityIssues`): recalculada a cada edição, aparece como selo "!" no objeto (só na tela, não no PNG) e como lista no painel. Ela avisa, nunca bloqueia: o aluno pode montar um diagrama errado de propósito. Multiplicidade ilegível ('0.*', 'muitos') não restringe nada.
- **Ligações** são armazenadas no sentido da associação. Para classe associativa, o sentido é da ponta para o objeto da classe associativa. `label` indefinido = rótulo automático: o nome da associação, ou o papel junto ao objeto que o desempenha quando há mais de uma associação entre as mesmas classes. `''` oculta o rótulo.

## 🎨 Regras de Negócio: Cor de Fundo das Classes

- `DiagramNode.fillColor` (opcional, `#rrggbb`) pinta a classe. Ausente = cor neutra. A classe de um contexto registrado usa a cor dele (ver *Modelo de Domínio*).
- Paleta, validação (`normalizeClassFill`) e cores de texto com contraste (`getClassFillTextColors`) vivem em `src/utils/classColors.ts`, usado pela tela **e** pelo export PNG. Nunca interpole `fillColor` no SVG sem passar por `normalizeClassFill`.
- Em classe pintada, o texto não segue o tema (escuro sobre cor clara, claro sobre cor escura), para continuar legível no modo escuro. A seleção aparece só na borda; o preenchimento permanece.
- **Objetos herdam a cor da classe** (caixa inteira, tela e PNG). A cor vem de `describeObject` (`ObjectBox.fillColor`) e **nunca é gravada no objeto**: repintar a classe repinta seus objetos, e objeto de classe excluída fica sem cor.

## 📐 Regras de Negócio: Ordem dos Membros

- **Ordem de atributos e métodos:** reordenados no painel pela alça (arrastar, ou setas ↑/↓ com a alça focada) via `ReorderableList` (`src/components/common/`). Antes de mover atributos, `pinSlotKeys` grava a chave de slot atual no `id` dos atributos sem id, para que os valores do diagrama de objetos não troquem de atributo.

## 💡 Regras de Negócio: Modelo Conceitual

É um desenho próprio, `Project.conceptualModel`, só com o nome das classes, as associações e as multiplicidades. É a primeira versão: o
diagrama de classes parte dele (*Gerar Classes*) e segue o seu caminho, e o conceitual fica como estava (autor, 31/12/2026).

- `ClassDiagramView` desenha os dois; `part` (`'conceptualModel'` ou `'classDiagram'`) diz qual. Ele só escreve no seu.
- **Projeto antigo** guardava um desenho só, com `classDiagram.isConceptual`. `withBothDrawings` (`conceptualModel.ts`, com testes) o separa ao
  abrir: o que estava ligado como conceitual vira o conceitual, e o de classes só continua se já tinha atributos ou métodos.
  `isConceptual` hoje só existe, sempre `true`, dentro do `conceptualModel`.
- Mudar um não muda o outro, com uma exceção: o contexto. Os quatro passos e `followContextNames` valem nos dois desenhos.
- Classe criada nele nasce sem atributos nem métodos, inclusive a classe associativa.
- O PNG sai com o título "Modelo Conceitual" e o sufixo `_modelo_conceitual`.

## 🛠 Padrão de Trabalho
- Mudanças na lógica de agendamento vão no motor (módulo puro e testável), não no componente.
- Comentários em inglês explicando o impacto da alteração.
- **Efeito do React com chaves:** `useEffect(() => { alvo.scrollTo(...); }, ...)`. Sem elas, o que a função devolve vira a limpeza do efeito, e nos
  navegadores novos `scrollTo` devolve uma promessa: a tela inteira fica em branco.
