import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClassText, classDrawing, classItems, readClassText } from './classText.ts';
import { applyMapText, mapDrawing, mapItems, readMapText } from './contextMapText.ts';
import { getSlotKey } from '../objectDiagram.ts';
import { readFlowchart } from './flowchart.ts';
import { changesBetween, escapeLabel, escapeText, keysFor, lineKeyOf, unescapeText } from './mermaidText.ts';
import { applyStateText, readStateText, stateDrawing } from './stateText.ts';
import { applyUseCaseText, boundariesOf, boundaryIdOf, drawingOfUseCases, pinBoundaries, readUseCaseText } from './useCaseText.ts';

const attribute = (name, type = 'String', visibility = '-') => ({ id: `a-${name}`, visibility, name, type });
const uml = (label, extra = {}) => ({ id: `n-${label}`, type: 'uml_class', x: 0, y: 0, width: 160, height: 120, label, attributes: [], methods: [], ...extra });
const edge = (from, to, extra = {}) => ({ id: `${from}-${to}`, sourceNodeId: `n-${from}`, targetNodeId: `n-${to}`, type: 'association', ...extra });
const again = diagram => applyClassText(diagram, readClassText(classDrawing(diagram).text).parsed, 'replace');
const plainly = value => JSON.parse(JSON.stringify(value));

test('a text with the characters of Mermaid survives the way there and back', () => {
  for (const text of ['Aluno <x> "y" #1; 50%% & fim', 'a: b {c} [d]', 'C:\\pasta `x`', 'Situação à espera']) {
    assert.equal(unescapeText(escapeText(text)), text);
    assert.equal(unescapeText(escapeLabel(text)), text);
    assert.doesNotMatch(escapeText(text), /["<>\\`]|%%/);
  }
});

test('keys are unique and never a word of Mermaid', () => {
  const keys = keysFor([{ id: '1', name: 'Empréstimo' }, { id: '2', name: 'emprestimo' }, { id: '3', name: 'end' }, { id: '4', name: 'Pessoa física' }, { id: '5', name: '2ª via' }, { id: '6', name: '???' }]);
  assert.deepEqual([...keys.values()], ['Emprestimo', 'emprestimo_2', 'end_', 'PessoaFisica', 'N2Via', 'Item']);
});

test('the mark of the drawing becomes the key of the line', () => {
  assert.equal(lineKeyOf('e:A>B#2'), 'A>B#2');
  assert.equal(lineKeyOf('rel:Bib->Emp'), 'Bib>Emp');
  assert.equal(lineKeyOf('e:[*]start>s1'), '[*]start>s1');
});

const LIBRARY = {
  nodes: [
    uml('Empréstimo', { context: 'Circulação', category: 'aggregate root', attributes: [attribute('id'), attribute('itens', 'List<Item>')], methods: [{ id: 'm1', visibility: '+', name: 'devolver', parameters: 'em: Date', returnType: 'void' }] }),
    uml('Item', { context: 'Circulação', category: 'entity', aggregateId: 'n-Empréstimo' }),
    uml('Obra', { context: 'Acervo' }),
    uml('Reserva')
  ],
  edges: [
    edge('Empréstimo', 'Item', { sourceMultiplicity: '1', targetMultiplicity: '1..*', targetRole: 'itens', targetRoleVisibility: '+' }),
    edge('Empréstimo', 'Empréstimo', { id: 'renova', label: 'renova: de novo', sourceMultiplicity: '0..1', targetMultiplicity: '*' }),
    edge('Item', 'Obra', { id: 'primeira', label: 'é de' }),
    edge('Item', 'Obra', { id: 'segunda', label: 'troca por' }),
    edge('Item', 'Reserva', { id: 'con', type: 'association_class_connector', associatedEdgeId: 'segunda' })
  ]
};

test('the class diagram goes to the text and comes back the same', () => {
  assert.deepEqual(plainly(again(LIBRARY)), plainly({ ...LIBRARY, nodes: LIBRARY.nodes }));
  const drawing = classDrawing(LIBRARY);
  assert.equal(drawing.linkIds['Item>Obra'], 'primeira');
  assert.equal(drawing.linkIds['Item>Obra#2'], 'segunda');
  assert.equal(drawing.nodeIds.Emprestimo, 'n-Empréstimo');
  assert.match(drawing.text, /class Emprestimo\["Empréstimo"\]/);
  assert.match(drawing.text, /Emprestimo "1" --> "1\.\.\* itens" Item/);
});

test('a conceptual text shows no frame, no member and no dashed arrow, and does not empty the classes', () => {
  const conceptual = { ...LIBRARY, isConceptual: true, edges: [edge('Item', 'Obra', { type: 'reference' })] };
  const { text } = classDrawing(conceptual);
  assert.doesNotMatch(text, /namespace|<<|devolver|\.\.>/);
  const back = again(conceptual);
  assert.equal(back.nodes[0].attributes.length, 2);
  assert.equal(back.nodes[0].context, 'Circulação');
  assert.equal(back.edges[0].type, 'reference');
});

test('the text of a chat is read in the ways people write it', () => {
  const { parsed, ignored } = readClassText(`Aqui está o diagrama:
\`\`\`mermaid
classDiagram
  %% agregados
  class Aluno {
    +String nome
    -matricula: String
    int idade
    +calcularMulta(dias int) Money
    +void bloquear()
  }
  class Exemplar~T~ { +codigo String; situacao }
  <<entity>> Exemplar
  Pessoa <|-- Aluno
  Aluno "1" --> "0..n" Emprestimo : faz
  Emprestimo "*" --* "1" Exemplar
  Emprestimo : +Date previsto
  note for Aluno "regra
  da casa"
  isto não é nada
\`\`\`
Espero ter ajudado!`);
  assert.deepEqual(ignored, ['isto não é nada']);
  const student = parsed.classes.find(({ key }) => key === 'Aluno');
  assert.deepEqual(student.attributes.map(({ visibility, name, type }) => `${visibility}${name}:${type}`), ['+nome:String', '-matricula:String', '-idade:int']);
  assert.deepEqual(student.methods.map(({ name, returnType }) => `${name}:${returnType}`), ['calcularMulta:Money', 'bloquear:void']);
  const copy = parsed.classes.find(({ key }) => key === 'Exemplar');
  assert.equal(copy.category, 'entity');
  assert.deepEqual(copy.attributes.map(({ name, type }) => `${name}:${type}`), ['codigo:String', 'situacao:String']);
  assert.deepEqual(parsed.relations.map(({ source, target, type, sourceMultiplicity, targetMultiplicity }) => [source, target, type, sourceMultiplicity, targetMultiplicity]), [
    ['Aluno', 'Pessoa', 'generalization', undefined, undefined],
    ['Aluno', 'Emprestimo', 'association', '1', '0..*'],
    ['Exemplar', 'Emprestimo', 'composition', '1', '*']
  ]);
  assert.equal(parsed.classes.find(({ key }) => key === 'Emprestimo').attributes[0].name, 'previsto');
});

test('a class pasted again keeps its id, context and attribute ids, and the rest leaves only when replacing', () => {
  const { parsed } = readClassText('classDiagram\n  class Emprestimo {\n    -id: Long\n    -previsto: Date\n  }\n  class Multa\n  Emprestimo "1" -- "0..1" Multa');
  const replaced = applyClassText(LIBRARY, parsed, 'replace');
  assert.deepEqual(replaced.nodes.map(({ label }) => label), ['Empréstimo', 'Multa']);
  assert.equal(replaced.nodes[0].id, 'n-Empréstimo');
  assert.equal(replaced.nodes[0].context, 'Circulação');
  assert.equal(replaced.nodes[0].attributes[0].id, 'a-id');
  assert.deepEqual(replaced.nodes[0].methods, []);
  const added = applyClassText(LIBRARY, parsed, 'add');
  assert.equal(added.nodes.length, 5);
  assert.equal(added.edges.length, 6);
  assert.deepEqual(changesBetween(classItems(LIBRARY), classItems(replaced)), { added: ['Multa'], removed: ['Item', 'Obra', 'Reserva'], addedLines: 1, removedLines: 5, changedLines: 0 });
  assert.equal(new Set(added.nodes.slice(4).map(({ x, y }) => `${x},${y}`)).size, 1);
});

test('another kind of diagram is refused with the reason', () => {
  assert.match(readClassText('flowchart LR\n A --> B').problem, /classDiagram/);
  assert.match(readMapText('classDiagram\n class A').problem, /flowchart/);
  assert.match(readStateText('oi').problem, /stateDiagram/);
  assert.match(readUseCaseText('classDiagram').problem, /usecase/);
});

const USE_CASES = {
  nodes: [
    { id: 'sb', type: 'system_boundary', x: 200, y: 0, width: 400, height: 500, label: 'Fronteira', systemTitle: 'Biblioteca' },
    { id: 'aluno', type: 'actor', x: 20, y: 50, width: 70, height: 90, label: 'Aluno' },
    { id: 'bib', type: 'actor', x: 20, y: 250, width: 70, height: 90, label: 'Bibliotecária' },
    { id: 'uc1', type: 'usecase', x: 300, y: 50, width: 140, height: 50, label: 'Incluir Empréstimo', linkedEntityId: 'DCU01' },
    { id: 'uc2', type: 'usecase', x: 300, y: 150, width: 140, height: 50, label: 'Entrar' },
    { id: 'uc3', type: 'usecase', x: 900, y: 150, width: 140, height: 50, label: 'De fora' }
  ],
  edges: [
    { id: 'e1', sourceNodeId: 'bib', targetNodeId: 'uc1', type: 'association' },
    { id: 'e2', sourceNodeId: 'uc1', targetNodeId: 'uc2', type: 'include', label: '<<include>>' },
    { id: 'e3', sourceNodeId: 'bib', targetNodeId: 'aluno', type: 'generalization' }
  ]
};

test('the use case diagram goes to the text and comes back, with who is inside the frame', () => {
  const drawing = drawingOfUseCases(USE_CASES);
  assert.match(drawing.text, /systemBoundary Biblioteca\["Biblioteca"\]\n {4}IncluirEmprestimo\("Incluir Empréstimo"\)\n {4}Entrar\("Entrar"\)\n {2}end\n {2}DeFora/);
  assert.equal(drawing.linkIds['IncluirEmprestimo>Entrar'], 'e2');
  const { parsed, ignored } = readUseCaseText(drawing.text);
  assert.deepEqual(ignored, []);
  const back = applyUseCaseText(USE_CASES, parsed, 'replace');
  assert.deepEqual(back.nodes.map(({ id }) => id).sort(), USE_CASES.nodes.map(({ id }) => id).sort());
  assert.deepEqual(back.edges.map(({ id, type }) => [id, type]), [['e1', 'association'], ['e2', 'include'], ['e3', 'generalization']]);
  const frames = boundariesOf(back);
  assert.deepEqual(back.nodes.filter(node => boundaryIdOf(node, frames) === 'sb').map(({ id }) => id), ['uc1', 'uc2']);
  assert.equal(back.nodes.find(({ id }) => id === 'uc1').linkedEntityId, 'DCU01');
});

test('use cases drawn as a flowchart, as assistants do, are read too', () => {
  const { parsed, ignored } = readUseCaseText(`flowchart LR
    Aluno((Aluno))
    Bib[/"Bibliotecária"/]
    subgraph S["Sistema da biblioteca"]
      UC1([Incluir Reserva])
      UC2([Incluir Empréstimo])
      UC3([Entrar])
    end
    Aluno --> UC1 & UC2
    Bib --- UC2
    UC2 -. "<<include>>" .-> UC3
    UC1 -.->|include| UC3`);
  assert.deepEqual(ignored, []);
  assert.deepEqual(parsed.boundaries, ['Sistema da biblioteca']);
  assert.deepEqual(parsed.elements.map(({ label, type }) => `${type}:${label}`), ['actor:Aluno', 'actor:Bibliotecária', 'usecase:Incluir Reserva', 'usecase:Incluir Empréstimo', 'usecase:Entrar']);
  assert.deepEqual(parsed.relations.map(({ source, target, type }) => `${source}>${target}:${type}`), ['Aluno>UC1:association', 'Aluno>UC2:association', 'Bib>UC2:association', 'UC2>UC3:include', 'UC1>UC3:include']);
});

test('boxes, chains and labels of a flowchart', () => {
  const { nodes, links, ignored } = readFlowchart('graph TD\nA["um<br/>dois"] --> B(três) -- faz --> C{x}; \nC ==> D@{ shape: stadium, label: "quatro" }\nA -->|"com | barra"| D:::fora\n???');
  assert.deepEqual(nodes.map(({ key, lines, shape }) => [key, lines.join('/'), shape]), [['A', 'um/dois', 'box'], ['B', 'três', 'round'], ['C', 'x', 'other'], ['D', 'quatro', 'oval']]);
  assert.deepEqual(links.map(({ from, to, lines }) => `${from}>${to}:${lines}`), ['A>B:', 'B>C:faz', 'C>D:', 'A>D:com | barra']);
  assert.deepEqual(ignored, ['???']);
});

const MAP = {
  subdomains: [{ id: 's1', name: 'Emprestar', type: 'Principal' }],
  contexts: [{ id: 'c1', name: 'Circulação', subdomainId: 's1', color: '#fed7aa', owns: 'empréstimos' }, { id: 'c2', name: 'Acervo e catálogo', color: '#bbf7d0' }],
  externalSystems: [{ id: 'x1', name: 'Sistema acadêmico', description: 'matrículas' }],
  relations: [
    { id: 'r1', supplierId: 'c2', consumerId: 'c1', teams: 'Cliente e fornecedor', form: 'Linguagem publicada', passes: 'título; "código"', channel: 'Pergunta', reason: 'porque sim' },
    { id: 'r2', supplierId: 'x1', consumerId: 'c1' }
  ],
  glossary: [{ id: 'g', term: 'Obra' }],
  stateMachines: []
};

test('the context map goes to the text and comes back the same', () => {
  const drawing = mapDrawing(MAP);
  assert.match(drawing.text, /Circulacao\["<b>Circulação<\/b><br\/>Principal"\]/);
  assert.match(drawing.text, /SistemaAcademico\["<b>Sistema acadêmico<\/b><br\/>externo"\]/);
  assert.equal(drawing.linkIds['AcervoECatalogo>Circulacao'], 'r1');
  assert.ok(drawing.style.some(line => line.includes('stroke-dasharray')));
  assert.deepEqual(plainly(applyMapText(MAP, readMapText(drawing.text).parsed, 'replace')), MAP);
});

test('a notice is a dashed arrow, on the map and in the text', () => {
  const notice = { ...MAP, relations: [{ ...MAP.relations[0], channel: 'Aviso' }] };
  const { text } = mapDrawing(notice);
  assert.match(text, /AcervoECatalogo -\.->\|/);
  assert.deepEqual(plainly(applyMapText(notice, readMapText(text).parsed, 'replace')), notice);
  const channelIn = (model, written) => applyMapText(model, readMapText(written).parsed, 'replace').relations[0].channel;
  assert.equal(channelIn(notice, text.replace('-.->', '-->')), 'Pergunta');
  assert.equal(channelIn(MAP, mapDrawing({ ...MAP, relations: [{ ...MAP.relations[0], channel: 'Aviso' }] }).text), 'Aviso');
  assert.equal(channelIn({ ...MAP, relations: [] }, 'graph LR\n  Circulacao --> AcervoECatalogo'), undefined);
});

test('a map from a chat brings contexts, outside systems and the kinds of link', () => {
  const { parsed } = readMapText('graph LR\n  Circulacao --> Multas["Multas"]\n  Fin["Financeiro (externo)"] -->|ACL, Conformista| Multas\n  Multas -->|avisos de cobrança| AcervoECatalogo');
  const changed = applyMapText(MAP, parsed, 'replace');
  assert.deepEqual(changed.contexts.map(({ name }) => name), ['Circulação', 'Acervo e catálogo', 'Multas']);
  assert.equal(changed.contexts[0].owns, 'empréstimos');
  assert.deepEqual(changed.externalSystems.map(({ name }) => name), ['Financeiro']);
  assert.deepEqual(changed.relations.map(({ teams, form, passes }) => [teams, form, passes]), [[undefined, undefined, undefined], ['Conformista', 'Camada anticorrupção', undefined], [undefined, undefined, 'avisos de cobrança']]);
  assert.equal(applyMapText(MAP, parsed, 'add').relations.length, 5);
});

const PAIR = {
  ...MAP,
  relations: [
    { id: 'q', supplierId: 'c2', consumerId: 'c1', channel: 'Pergunta', passes: 'título da obra', teams: 'Cliente e fornecedor', reason: 'a tela mostra o título' },
    { id: 'n', supplierId: 'c2', consumerId: 'c1', channel: 'Aviso', passes: 'obra retirada', reason: 'a reserva cai' }
  ]
};
const reasonsOf = ({ relations }) => relations.map(({ passes, reason }) => `${passes}: ${reason}`).sort();

test('a question and a notice between the same contexts are told apart in the text', () => {
  const { text } = mapDrawing(PAIR);
  const lines = text.split('\n');
  const at = lines.findIndex(line => line.includes('título da obra'));
  const swapped = [...lines.slice(0, at), lines[at + 1], lines[at], ...lines.slice(at + 2)].join('\n');
  assert.deepEqual(reasonsOf(applyMapText(PAIR, readMapText(swapped).parsed, 'replace')), reasonsOf(PAIR));
  const withoutQuestion = lines.filter((_, index) => index !== at).join('\n');
  assert.deepEqual(applyMapText(PAIR, readMapText(withoutQuestion).parsed, 'replace').relations, [PAIR.relations[1]]);
});

test('only adding to the map never takes the place of a link that is there', () => {
  const question = { ...PAIR, relations: [PAIR.relations[0]] };
  const added = text => applyMapText(question, readMapText(`flowchart LR\n  ${text}`).parsed, 'add').relations;
  for (const text of ['AcervoECatalogo -.->|obra retirada| Circulacao', 'Circulacao -.->|exemplar devolvido| AcervoECatalogo', 'Circulacao --> AcervoECatalogo', 'AcervoECatalogo -->|código do exemplar| Circulacao']) {
    const relations = added(text);
    assert.equal(relations.length, 2, text);
    assert.deepEqual(relations.find(({ id }) => id === 'q'), question.relations[0], text);
  }
  // The same link again, with less or more to say, is not another one
  assert.deepEqual(added('AcervoECatalogo --> Circulacao'), question.relations);
  assert.deepEqual(plainly(added('AcervoECatalogo -->|Linguagem publicada| Circulacao')), [{ ...question.relations[0], form: 'Linguagem publicada' }]);
});

test('what changes in a link that stays is counted before the text is applied', () => {
  const written = mapDrawing(PAIR).text.replace('título da obra', 'título e autor');
  const changes = changesBetween(mapItems(PAIR), mapItems(applyMapText(PAIR, readMapText(written).parsed, 'replace')));
  assert.deepEqual([changes.addedLines, changes.removedLines, changes.changedLines], [0, 0, 1]);
  assert.equal(changesBetween(mapItems(PAIR), mapItems(applyMapText(PAIR, readMapText(mapDrawing(PAIR).text).parsed, 'replace'))).changedLines, 0);
});

test('a context renamed in the text takes its subdomain along, as on the screen', () => {
  const model = { ...MAP, subdomains: [{ id: 's1', name: 'Circulação', type: 'Principal' }] };
  const { parsed } = readMapText(mapDrawing(model).text.replace('<b>Circulação</b>', '<b>Empréstimos</b>'));
  const changed = applyMapText(model, parsed, 'replace');
  assert.equal(changed.contexts[0].name, 'Empréstimos');
  assert.equal(changed.subdomains[0].name, 'Empréstimos');
});

const STATES = {
  id: 'sm',
  entity: 'Exemplar',
  states: [{ id: 's1', name: 'disponível' }, { id: 's2', name: 'emprestado' }, { id: 's3', name: 'em análise' }, { id: 's4', name: 'baixado' }],
  transitions: [
    { id: 't0', to: 's1', event: 'cadastrar' },
    { id: 't1', from: 's1', to: 's2', event: 'emprestar', condition: 'sem multa: até 3', rules: 'RN-01, RN-05' },
    { id: 't2', from: 's2', to: 's1', event: 'devolver' },
    { id: 't3', from: 's2', to: 's2', event: 'renovar' },
    { id: 't4', from: 's2', to: 's3', event: 'devolver', condition: 'com dano' },
    { id: 't5', from: 's3', to: 's4', event: 'baixar' }
  ]
};

test('the states go to the text and come back the same', () => {
  const drawing = stateDrawing(STATES);
  assert.match(drawing.text, /state "em análise" as EmAnalise/);
  assert.match(drawing.text, /baixado --> \[\*\]/);
  assert.equal(drawing.linkIds['[*]start>disponivel'], 't0');
  const { parsed, ignored } = readStateText(drawing.text);
  assert.deepEqual(ignored, []);
  assert.deepEqual(plainly(applyStateText(STATES, parsed, 'replace')), STATES);
});

test('states from a chat: description lines, notes and conditions in one line', () => {
  const { parsed, ignored } = readStateText('stateDiagram-v2\n[*] --> Disponivel: criar\nDisponivel : disponível\nDisponivel --> Perdido : informar perda [após 30 dias] (RN-07)\nnote right of Perdido\n  cobrar\nend note\nPerdido --> [*]');
  assert.deepEqual(ignored, []);
  assert.deepEqual(parsed.states.map(({ name }) => name), ['disponível', 'Perdido']);
  assert.deepEqual(parsed.transitions[1], { from: 'Disponivel', to: 'Perdido', event: 'informar perda', condition: 'após 30 dias', rules: 'RN-07' });
  const changed = applyStateText(STATES, parsed, 'add');
  assert.equal(changed.states.length, 5);
  assert.equal(changed.states.find(({ name }) => name === 'disponível').id, 's1');
});

const paste = (diagram, text, mode) => applyClassText(diagram, readClassText(text).parsed, mode);

test('in the conceptual model, no text takes away the members kept for later', () => {
  const diagram = { isConceptual: true, nodes: [uml('Aluno', { attributes: [attribute('nome')], methods: [{ id: 'm1', visibility: '+', name: 'matricular', parameters: '', returnType: 'void' }] }), uml('Obra', { attributes: [attribute('titulo')] })], edges: [] };
  const [aluno, obra, editora] = paste(diagram, 'classDiagram\nclass Aluno {\n +Date nascimento\n}\nclass Obra\nclass Editora {\n +String nome\n}', 'replace').nodes;
  assert.deepEqual(aluno.attributes.map(({ name }) => name), ['nome', 'nascimento']);
  assert.equal(aluno.methods.length, 1);
  assert.deepEqual(obra.attributes, diagram.nodes[1].attributes);
  assert.equal(editora.attributes.length, 1);
});

test('only adding takes no member away', () => {
  const [item] = paste({ nodes: [uml('Item', { attributes: [attribute('id'), attribute('preco')] })], edges: [] }, 'classDiagram\nclass Item {\n -preco: Decimal\n -quantidade: int\n}', 'add').nodes;
  assert.deepEqual(item.attributes.map(({ name, type }) => `${name}: ${type}`), ['id: String', 'preco: Decimal', 'quantidade: int']);
  assert.equal(item.attributes[1].id, 'a-preco');
});

test('what the text does not say well stays as it was when nobody touched it', () => {
  const diagram = {
    nodes: [
      uml('Conta', {
        category: 'aggregate root',
        attributes: [attribute('valor (R$)', 'Decimal'), { visibility: '-', name: 'sem id', type: 'String' }, attribute('mapa', 'Map<String, List<X>>')],
        methods: [
          { id: 'm1', visibility: '+', name: 'calcular total', parameters: '', returnType: '' },
          { id: 'm2', visibility: '+', name: 'juntar', parameters: 'a: List<X>, b: List<Y>', returnType: 'List<X>' }
        ]
      }),
      uml('Item', { category: 'entity', aggregateId: 'n-Conta' })
    ],
    // From the part to the root, as it was drawn: the text writes it with the arrow turned
    edges: [edge('Item', 'Conta', { label: 'empresta "de fato"', sourceMultiplicity: '1..*', targetMultiplicity: '1' }), edge('Conta', 'Item', { id: 'other', sourceMultiplicity: '1', targetMultiplicity: '0..1' })]
  };
  const text = `${classDrawing(diagram).text}\n  class Nova`;
  const { parsed, ignored } = readClassText(text);
  assert.deepEqual(ignored, []);
  for (const mode of ['replace', 'add']) {
    const changed = applyClassText(diagram, parsed, mode);
    const [conta] = changed.nodes;
    assert.deepEqual(conta.attributes.map(({ name, type }) => [name, type]), diagram.nodes[0].attributes.map(({ name, type }) => [name, type]));
    assert.deepEqual(conta.methods, diagram.nodes[0].methods);
    assert.equal(conta.attributes[1].id, getSlotKey('n-Conta', diagram.nodes[0].attributes[1], 1));
    assert.deepEqual(changed.edges, diagram.edges);
  }
  // Changing only the multiplicity does not turn the line either
  const [line] = applyClassText({ ...diagram, edges: [diagram.edges[0]] }, readClassText(text.replace('1..*', '2..*').replace(/\n.*0\.\.1.*/, '')).parsed, 'replace').edges;
  assert.deepEqual([line.sourceNodeId, line.sourceMultiplicity, line.targetMultiplicity], ['n-Item', '2..*', '1']);
});

test('an attribute called title or link is an attribute, and types inside types come back', () => {
  const { parsed } = readClassText('classDiagram\ndirection LR\nclass Pagina {\n title: String\n link: String\n mapa: Map~String, List~X~~\n}\nstyle Pagina fill:#fff');
  assert.deepEqual(parsed.classes[0].attributes.map(({ name }) => name), ['title', 'link', 'mapa']);
  assert.equal(parsed.classes[0].attributes[2].type, 'Map<String, List<X>>');
});

test('the text does not remove a context that has concepts', () => {
  const model = { subdomains: [], contexts: [{ id: 'c1', name: 'Financeiro', owns: 'multas' }, { id: 'c2', name: 'Avisos' }], externalSystems: [], relations: [{ id: 'r1', supplierId: 'c1', consumerId: 'c2', passes: 'Conformista' }], glossary: [], stateMachines: [] };
  const { parsed } = readMapText('flowchart LR\nCobranca["Cobrança"]');
  assert.deepEqual(applyMapText(model, parsed, 'replace', ['c1']).contexts.map(({ name }) => name), ['Financeiro', 'Cobrança']);
  assert.deepEqual(applyMapText(model, parsed, 'replace').contexts.map(({ name }) => name), ['Cobrança']);
  assert.deepEqual(applyMapText(model, readMapText(mapDrawing(model).text).parsed, 'replace').relations, model.relations);
});

test('only adding does not move a use case out of its frame, and an old diagram keeps who is inside', () => {
  const frame = { id: 'f1', type: 'system_boundary', x: 0, y: 0, width: 400, height: 400, label: 'Sistema' };
  const oval = (id, label, extra = {}) => ({ id, type: 'usecase', x: 10, y: 10, width: 100, height: 40, label, ...extra });
  const diagram = { nodes: [frame, oval('u1', 'Emprestar', { boundaryId: 'f1' }), oval('u2', 'Devolver'), oval('u3', 'Avisar', { x: 900 })], edges: [] };
  const inside = changed => changed.nodes.filter(item => boundaryIdOf(item, boundariesOf(changed)) === 'f1').map(({ id }) => id).sort();
  const text = 'usecase\nactor Aluno("Aluno")\nEmprestar("Emprestar")\nAluno -- Emprestar';
  assert.deepEqual(inside(applyUseCaseText(diagram, readUseCaseText(text).parsed, 'add')), ['u1', 'u2']);
  const framed = applyUseCaseText(diagram, readUseCaseText('usecase\nsystemBoundary Outro["Outro"]\nPagar("Pagar")\nend').parsed, 'add');
  assert.deepEqual(inside(framed), ['u1', 'u2']);
  const pinned = pinBoundaries(diagram).nodes.map(({ boundaryId }) => boundaryId);
  assert.deepEqual(pinned, [undefined, 'f1', 'f1', '']);
});

test('a transition nobody touched keeps the rules as they were written', () => {
  const machine = { ...STATES, transitions: [...STATES.transitions, { id: 't6', from: 's1', to: 's3', event: 'enviar [urgente]', rules: 'RN-01 (só para professor)' }] };
  const { parsed } = readStateText(`${stateDrawing(machine).text}\n  perdido`);
  assert.deepEqual(plainly(applyStateText(machine, parsed, 'replace')).transitions, machine.transitions);
  assert.deepEqual(stateDrawing({ ...STATES, states: [], transitions: [] }).nodeIds, {});
});
