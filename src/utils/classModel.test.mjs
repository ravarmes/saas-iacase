import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyClassPlan, areInSameAggregate, attributeFrom, classLineStyle, findClassIssues, methodFrom, planClasses, planLines, reverseEdge, toReference, turnIntoReference } from './classModel.ts';
import { EMPTY_DOMAIN_MODEL } from './domainModel.ts';

const attribute = (name, type = 'String') => ({ id: `a-${name}`, visibility: '-', name, type });
const node = (label, extra = {}) => ({ id: `n-${label}`, type: 'uml_class', x: 0, y: 0, width: 160, height: 120, label, attributes: [attribute('id')], methods: [], ...extra });
const line = (from, to, extra = {}) => ({ id: `${from}-${to}`, sourceNodeId: `n-${from}`, targetNodeId: `n-${to}`, type: 'association', ...extra });
const root = (label, context, extra = {}) => node(label, { context, category: 'aggregate root', ...extra });
const issuesOf = (nodes, edges = [], extra = {}) => findClassIssues({ classDiagram: { nodes, edges, ...extra }, domainModel: undefined });

test('a diagram without contexts and categories has nothing to say', () => {
  assert.deepEqual(issuesOf([node('Cliente', { attributes: [] }), node('Filme')], [line('Cliente', 'Filme')]), []);
});

test('a line does not cross the border of a context', () => {
  const nodes = [root('Exemplar', 'Circulação'), root('Obra', 'Acervo'), root('Aluno', 'circulação')];
  const issues = issuesOf(nodes, [line('Obra', 'Exemplar'), line('Aluno', 'Exemplar')]).filter(issue => issue.includes('fronteira'));
  assert.equal(issues.length, 1);
  assert.match(issues[0], /entre Obra e Exemplar atravessa a fronteira de Acervo e Circulação/);
  assert.deepEqual(issuesOf(nodes, [line('Obra', 'Exemplar')], { isConceptual: true }), []);
});

test('roots and entities have an id, value objects do not', () => {
  const issues = issuesOf([
    root('Aluno', 'C', { attributes: [] }),
    node('Dinheiro', { context: 'C', category: 'value object' }),
    node('Multa', { context: 'C', category: 'entity', aggregateId: 'n-Aluno' }),
    node('Nota', { context: 'C' })
  ], [line('Aluno', 'Multa')]);
  assert.deepEqual(issues, [
    'Classifique Nota: raiz de agregado, entidade ou objeto de valor.',
    'Falta o atributo id em Aluno: raiz e entidade têm identidade.',
    'Objeto de valor não tem id: confira Dinheiro.'
  ]);
});

test('a subclass has the id of its superclass', () => {
  const inherits = (from, to) => ({ ...line(from, to), type: 'generalization' });
  const without = label => root(label, 'C', { attributes: [] });
  const edges = [inherits('Cliente', 'Pessoa'), inherits('ClienteVip', 'Cliente')];
  assert.deepEqual(issuesOf([root('Pessoa', 'C'), without('Cliente'), without('ClienteVip')], edges), []);
  // A line drawn back to the start must not hang the list
  const issues = issuesOf([without('Pessoa'), without('Cliente'), without('ClienteVip')], [...edges, inherits('Pessoa', 'ClienteVip')]);
  assert.deepEqual(issues, ['Falta o atributo id em Pessoa, Cliente e ClienteVip: raiz e entidade têm identidade.']);

  const project = { domainConcepts: [{ id: 'c1', name: 'Cliente', category: 'Cadastro' }], classDiagram: { nodes: [root('Pessoa', 'C'), without('Cliente')], edges } };
  assert.deepEqual(planClasses(project).flatMap(({ attributes }) => attributes.map(({ name }) => name)), []);
});

test('an entity belongs to an aggregate of its own context', () => {
  const entity = (label, aggregateId) => node(label, { context: 'C', category: 'entity', aggregateId });
  const issues = issuesOf([root('Aluno', 'C'), root('Obra', 'A'), entity('Multa', 'n-Aluno'), entity('Item'), entity('Capitulo', 'n-Obra'), entity('Parcela', 'n-Multa')], [line('Aluno', 'Multa')]);
  assert.deepEqual(issues, [
    'Diga de que agregado é Item.',
    'Capitulo e a raiz Obra estão em contextos diferentes: um agregado cabe inteiro num contexto.',
    'Parcela está no agregado de Multa, que não é raiz de agregado.'
  ]);
});

test('a class of another context is not the type of an attribute', () => {
  const amount = context => node('Dinheiro', { id: `n-Dinheiro-${context}`, context, category: 'value object', attributes: [] });
  const order = root('Pedido', 'Aquisição', { attributes: [attribute('id'), attribute('total', 'Dinheiro'), attribute('precos', 'Dinheiro[]'), attribute('obra', 'Obra')] });
  assert.deepEqual(issuesOf([order, amount('Circulação'), root('Obra', 'Acervo')]), [
    'Pedido usa Dinheiro, que é de Circulação: um objeto de valor se repete em cada contexto que o usa. Crie Dinheiro também em Aquisição.',
    'Pedido usa Obra, que é de Acervo: guarde só o id dela, como obraId.'
  ]);
  const isNamed = text => issuesOf([order, amount('Circulação'), amount('Aquisição'), root('Obra', 'Acervo')]).some(issue => issue.includes(text));
  assert.equal(isNamed('Dinheiro'), false);
});

test('compares the names with the code names of the ubiquitous language', () => {
  const domainModel = { ...EMPTY_DOMAIN_MODEL, glossary: [{ id: 't', term: 'Empréstimo', codeName: 'Emprestimo' }] };
  const nodes = [root('Emprestimo', 'C'), root('Locacao', 'C')];
  assert.match(findClassIssues({ classDiagram: { nodes, edges: [] }, domainModel })[0], /^Locacao: nenhum termo/);
});

/* Published pattern (Vernon; Microsoft, .NET Microservices, figure 7-9): inside the aggregate only the line, to another
   aggregate the id and a dashed arrow, to another context only the id. */
const entityOf = (label, rootLabel, extra = {}) => node(label, { context: 'Circulação', category: 'entity', aggregateId: `n-${rootLabel}`, ...extra });
const withIds = (...names) => ({ attributes: ['id', ...names].map(name => attribute(name)) });
const arrow = (from, to, extra = {}) => ({ ...line(from, to), type: 'reference', ...extra });

test('the line between two aggregates is a dashed arrow, and not an association', () => {
  const nodes = [root('Exemplar', 'Circulação'), root('Aluno', 'Circulação'), entityOf('Emprestimo', 'Aluno', withIds('exemplarId'))];
  assert.deepEqual(issuesOf(nodes, [line('Aluno', 'Emprestimo'), line('Exemplar', 'Emprestimo')]), [
    'A linha entre Exemplar e Emprestimo liga dois agregados: clique nela e troque o tipo para a seta tracejada.'
  ]);
  assert.deepEqual(issuesOf(nodes, [line('Aluno', 'Emprestimo'), arrow('Emprestimo', 'Exemplar')]), []);
});

test('inside an aggregate the line already says it: no dashed arrow and no id', () => {
  const nodes = [root('Aluno', 'Circulação'), entityOf('Emprestimo', 'Aluno', withIds('alunoId')), entityOf('Multa', 'Aluno', withIds('emprestimoId'))];
  assert.deepEqual(issuesOf(nodes, [arrow('Emprestimo', 'Aluno')]), [
    'A seta tracejada entre Emprestimo e Aluno fica dentro de um agregado: troque o tipo para associação.',
    'Emprestimo e Aluno são do mesmo agregado: apague alunoId de Emprestimo, porque a linha entre as duas já diz isso.',
    'Multa e Emprestimo são do mesmo agregado: apague emprestimoId de Multa e trace uma associação entre as duas.'
  ]);
});

test('the dashed arrow leaves the class that keeps the id and reaches a root', () => {
  const nodes = [root('Exemplar', 'Circulação'), root('Aluno', 'Circulação'), entityOf('Emprestimo', 'Aluno'), root('Reserva', 'Circulação', withIds('emprestimoId'))];
  assert.deepEqual(issuesOf(nodes, [line('Aluno', 'Emprestimo'), arrow('Emprestimo', 'Exemplar'), arrow('Reserva', 'Emprestimo')]), [
    'Emprestimo aponta para Exemplar e não guarda o id: crie o atributo exemplarId em Emprestimo.',
    'Reserva aponta para Emprestimo, que não é raiz de agregado: quem está fora só fala com a raiz, Aluno.'
  ]);
});

test('an id of another aggregate asks for its arrow, whatever the rest of its name', () => {
  const nodes = [root('Exemplar', 'Circulação'), root('Reserva', 'Circulação', withIds('exemplarAtribuidoId', 'obraId')), root('Obra', 'Acervo')];
  assert.deepEqual(issuesOf(nodes), ['Reserva guarda exemplarAtribuidoId: trace a seta tracejada de Reserva para Exemplar.']);
  assert.deepEqual(issuesOf(nodes, [arrow('Reserva', 'Exemplar')]), []);
});

test('the longest class name wins, and a class may point to another object of itself', () => {
  const nodes = [root('Pedido', 'C'), root('ItemDoPedido', 'C'), root('Nota', 'C', withIds('itemDoPedidoId', 'notaAnteriorId'))];
  assert.deepEqual(issuesOf(nodes), ['Nota guarda itemDoPedidoId: trace a seta tracejada de Nota para ItemDoPedido.']);
});

test('aggregates that are not known yet have nothing to say about the lines', () => {
  const nodes = [root('Aluno', 'C'), node('Emprestimo', { context: 'C', category: 'entity', ...withIds('alunoId') }), node('Dinheiro', { context: 'C', category: 'value object', attributes: [] })];
  assert.deepEqual(issuesOf(nodes, [line('Aluno', 'Emprestimo'), line('Aluno', 'Dinheiro')]), ['Diga de que agregado é Emprestimo.']);
});

test('an association becomes a reference that leaves the class that keeps the id', () => {
  const [copy, loan] = [root('Exemplar', 'C'), entityOf('Emprestimo', 'Aluno', withIds('exemplarId'))];
  const drawn = { ...line('Exemplar', 'Emprestimo'), sourceMultiplicity: '1', targetMultiplicity: '*', targetRole: 'historico', targetRoleVisibility: '+' };
  const expected = { id: drawn.id, type: 'reference', sourceNodeId: 'n-Emprestimo', targetNodeId: 'n-Exemplar', sourceMultiplicity: '*', targetMultiplicity: '1', sourceRole: 'historico', sourceRoleVisibility: '+' };
  assert.deepEqual(JSON.parse(JSON.stringify(toReference(drawn, [copy, loan]))), expected);
  // Without the attribute, the side with many objects is the one that keeps the id
  assert.deepEqual(JSON.parse(JSON.stringify(toReference(drawn, [copy, entityOf('Emprestimo', 'Aluno')]))), expected);
  const right = { ...line('Emprestimo', 'Exemplar'), sourceMultiplicity: '*', targetMultiplicity: '1' };
  assert.deepEqual(toReference(right, [copy, loan]), { ...right, type: 'reference' });
  assert.deepEqual(reverseEdge(reverseEdge(right)), reverseEdge(reverseEdge(reverseEdge(reverseEdge(right)))));
});

const drawnAs = (sourceMultiplicity, targetMultiplicity) => ({ ...line('A', 'B'), sourceMultiplicity, targetMultiplicity });
const directionOf = (edge, nodes) => toReference(edge, nodes).sourceNodeId.slice(2);

test('without the id, the arrow reaches the only root, whatever the multiplicities', () => {
  const nodes = [root('A', 'C'), entityOf('B', 'Aluno')];
  assert.equal(directionOf(drawnAs('1..*', '1'), nodes), 'B');
  assert.equal(directionOf(drawnAs('1', '*'), nodes), 'B');
  // Between two roots, the side with many objects keeps the id
  for (const many of ['*', '0..n', '1..N', 'n', '0..5']) assert.equal(directionOf(drawnAs('1', many), [root('A', 'C'), root('B', 'C')]), 'B', many);
  for (const one of ['1', '0..1', '', undefined]) assert.equal(directionOf(drawnAs('1', one), [root('A', 'C'), root('B', 'C')]), 'A', one);
});

test('turning the line into the arrow writes the id, once', () => {
  const nodes = [root('Exemplar', 'Circulação', { attributes: [attribute('id', 'UUID')] }), root('Aluno', 'Circulação'), entityOf('Emprestimo', 'Aluno')];
  const edges = [line('Aluno', 'Emprestimo'), { ...line('Exemplar', 'Emprestimo'), sourceMultiplicity: '1', targetMultiplicity: '*' }];
  const diagram = turnIntoReference({ nodes, edges, isExpanded: true }, 'Exemplar-Emprestimo');
  assert.deepEqual(diagram.nodes[2].attributes.map(({ visibility, name, type }) => `${visibility} ${name}: ${type}`), ['- id: String', '- exemplarId: UUID']);
  assert.equal(diagram.nodes[0], nodes[0]);
  assert.equal(diagram.edges[1].sourceNodeId, 'n-Emprestimo');
  assert.deepEqual(issuesOf(diagram.nodes, diagram.edges), []);
  const again = { ...diagram, edges: [edges[0], { ...diagram.edges[1], type: 'association' }] };
  assert.deepEqual(turnIntoReference(again, 'Exemplar-Emprestimo').nodes, diagram.nodes);
  // The role of the other object names the id
  const roles = turnIntoReference({ nodes, edges: [{ ...edges[1], sourceRole: 'exemplar retirado' }] }, 'Exemplar-Emprestimo');
  assert.equal(roles.nodes[2].attributes[1].name, 'exemplarRetiradoId');
  assert.deepEqual(issuesOf(roles.nodes, [edges[0], ...roles.edges]), []);
});

test('the suggested id is recognised, with accents, acronyms and spaces in the name of the class', () => {
  for (const [label, name] of [['Título', 'tituloId'], ['OS', 'osId'], ['DVD', 'dvdId'], ['NotaXML', 'notaXMLId'], ['PlanoA', 'planoAId'], ['Tipo de Filme', 'tipoDeFilmeId']]) {
    const nodes = [root(label, 'C'), root('Reserva', 'C')];
    assert.deepEqual(issuesOf(nodes, [arrow('Reserva', label)]), [`Reserva aponta para ${label} e não guarda o id: crie o atributo ${name} em Reserva.`]);
    assert.deepEqual(issuesOf([nodes[0], root('Reserva', 'C', withIds(name))], [arrow('Reserva', label)]), [], label);
  }
});

test('an arrow drawn from the class that does not keep the id is the other way round', () => {
  const nodes = [root('Exemplar', 'C'), root('Reserva', 'C', withIds('exemplarId'))];
  assert.deepEqual(issuesOf(nodes, [arrow('Exemplar', 'Reserva')]), [
    'A seta entre Exemplar e Reserva está ao contrário: quem guarda o id é Reserva. Apague a seta e trace de Reserva para Exemplar.'
  ]);
});

test('the line of an association class is left alone, in old projects too', () => {
  const nodes = [root('Aluno', 'C'), root('Exemplar', 'C'), node('Emprestimo', { context: 'C' })];
  const connector = { ...line('Aluno', 'Emprestimo'), type: 'association_class_connector' };
  const linesOf = edges => issuesOf(nodes, edges).filter(issue => issue.includes('liga dois agregados'));
  assert.equal(linesOf([line('Aluno', 'Exemplar')]).length, 1);
  assert.deepEqual(linesOf([line('Aluno', 'Exemplar'), connector]), []);
  assert.deepEqual(linesOf([line('Aluno', 'Exemplar'), { ...connector, associatedEdgeId: 'Aluno-Exemplar' }]), []);
});

test('says whether two classes share the aggregate only when it is known', () => {
  const nodes = [root('Aluno', 'C'), entityOf('Emprestimo', 'Aluno', { context: 'C' }), root('Exemplar', 'C'), root('Obra', 'Acervo'), node('Cliente'), node('Nome', { context: 'C', category: 'value object', aggregateId: 'n-Aluno' })];
  assert.equal(areInSameAggregate(line('Aluno', 'Emprestimo'), nodes), true);
  assert.equal(areInSameAggregate(line('Exemplar', 'Emprestimo'), nodes), false);
  for (const to of ['Obra', 'Cliente', 'Nome', 'Ninguém']) assert.equal(areInSameAggregate(line('Aluno', to), nodes), undefined, to);
});

test('an attribute without a name does not stop the list', () => {
  assert.deepEqual(issuesOf([root('Aluno', 'C', { attributes: [attribute('id'), { id: 'a', visibility: '-', type: 'String' }] })]), []);
});

test('only the lines of a known aggregate have an arrow, and the conceptual model has none', () => {
  const nodes = [root('Aluno', 'C'), root('Exemplar', 'C'), entityOf('Emprestimo', 'Aluno'), entityOf('Multa', 'Aluno'), node('Cliente'), node('Filme')];
  const styleOf = (edge, isConceptual) => classLineStyle(edge, new Map(nodes.map(each => [each.id, each])), isConceptual);
  assert.deepEqual(styleOf(line('Aluno', 'Emprestimo')), { isDashed: false, arrowAt: 'target' });
  assert.deepEqual(styleOf(line('Emprestimo', 'Aluno')), { isDashed: false, arrowAt: 'source' });
  assert.deepEqual(styleOf(line('Emprestimo', 'Multa')), { isDashed: false, arrowAt: 'target' });
  assert.deepEqual(styleOf(arrow('Emprestimo', 'Exemplar')), { isDashed: true, arrowAt: 'target' });
  for (const plain of [line('Cliente', 'Filme'), line('Exemplar', 'Emprestimo'), line('Aluno', 'Aluno'), { ...line('Aluno', 'Emprestimo'), type: 'composition' }]) {
    assert.deepEqual(styleOf(plain), { isDashed: false });
  }
  assert.deepEqual(styleOf(arrow('Emprestimo', 'Exemplar'), true), { isDashed: false });
  assert.deepEqual(styleOf(line('Aluno', 'Emprestimo'), true), { isDashed: false });
  assert.deepEqual(styleOf({ ...line('Cliente', 'Filme'), type: 'association_class_connector' }, true), { isDashed: true });
});

const field = (name, type = 'text', extra = {}) => ({ id: `f-${name}`, name, type, required: true, readOnly: false, ...extra });
const concept = (name, category = 'Cadastro', extra = {}) => ({ id: name, name, category, description: '', context: 'Circulação', ...extra });
const projectOf = (conceptFields, extra = {}) => ({
  domainConcepts: [concept('Aluno'), concept('Exemplar'), concept('Empréstimo', 'Processo')],
  useCases: [],
  classDiagram: { nodes: [], edges: [] },
  requirementsDoc: {
    functionalCategories: [
      { id: '1', name: 'Cadastros', conceptFields, requirements: [] },
      { id: '2', name: 'Relatórios', conceptFields: { Aluno: [field('Total', 'number')] }, requirements: [] }
    ],
    supplementaryRequirements: []
  },
  ...extra
});
const library = {
  Aluno: [field('Matrícula'), field('E-mail', 'email', { readOnly: true })],
  Exemplar: [field('Código de barras'), field('Ativo', 'boolean')],
  Empréstimo: [
    field('Matrícula do aluno'), field('Código de barras'), field('Data prevista', 'date'), field('Renovações', 'number'),
    field('Assuntos', 'multi-select'), field('Itens', 'multi-select-detail'), field('Exemplar antigo', 'select-filter')
  ]
};
const summary = planned => planned.attributes.map(({ name, type, isSuggested }) => `${isSuggested ? '' : '?'}${name}: ${type}`);
const allKeys = plan => new Set(plan.flatMap(planned => [planned.key, ...planned.attributes.map(({ key }) => key)]));

test('each concept becomes a class, and each field an attribute', () => {
  const [student, copy, loan] = planClasses(projectOf(library));
  assert.deepEqual(summary(student), ['id: String', 'matricula: String', 'email: String']);
  assert.deepEqual(summary(copy), ['id: String', 'codigoDeBarras: String', 'ativo: boolean']);
  assert.equal(loan.name, 'Emprestimo');
  assert.deepEqual(summary(loan), [
    'id: String', 'alunoId: String', 'exemplarId: String', 'dataPrevista: Date', 'renovacoes: int', 'assuntos: String[]', '?itens: Itens[]', 'exemplarAntigoId: String'
  ]);
});

test('a field with a name any concept may have does not point to the one that is found by it', () => {
  const plan = planClasses(projectOf({ ...library, Aluno: [field('Nome'), field('Matrícula')], Exemplar: [field('Nome', 'text', { readOnly: true }), field('Código de barras')] }));
  assert.deepEqual(summary(plan[1]), ['id: String', 'nome: String', 'codigoDeBarras: String']);
});

test('the class name comes from the ubiquitous language and the type from a class of that name', () => {
  const project = projectOf(library, {
    domainModel: { ...EMPTY_DOMAIN_MODEL, glossary: [{ id: 't', term: 'Aluno', codeName: 'Estudante' }] },
    classDiagram: { nodes: [node('CodigoDeBarras', { attributes: [attribute('valor')] })], edges: [] }
  });
  const [student, copy, loan] = planClasses(project);
  assert.equal(student.name, 'Estudante');
  assert.ok(summary(copy).includes('codigoDeBarras: CodigoDeBarras'));
  assert.ok(summary(loan).includes('estudanteId: String'));
});

test('an entity that no line joins to its aggregate is reported', () => {
  const nodes = [root('Pedido', 'Circulação', withIds()), entityOf('ItemDoPedido', 'Pedido', withIds()), entityOf('Entrega', 'Pedido', withIds())];
  const loose = edges => issuesOf(nodes, edges).filter(issue => issue.includes('não está ligad'));
  assert.deepEqual(loose([line('Pedido', 'ItemDoPedido')]), ['Entrega é do agregado de Pedido e não está ligada a nenhuma classe dele: trace uma associação.']);
  assert.deepEqual(loose([line('Pedido', 'ItemDoPedido'), line('ItemDoPedido', 'Entrega')]), []);
});

test('an existing class only gets what it does not have', () => {
  const project = projectOf(library, {
    classDiagram: {
      nodes: [
        node('Empréstimo', { attributes: ['id', 'alunoId', 'exemplarId', 'exemplarAntigoId', 'quantidadeRenovacoes'].map(name => attribute(name)) }),
        node('Aluno', { attributes: ['id', 'matricula', 'email'].map(name => attribute(name)) })
      ],
      edges: []
    }
  });
  const plan = planClasses(project);
  assert.deepEqual(plan.map(({ name, existingId }) => [name, existingId]), [['Exemplar', undefined], ['Empréstimo', 'n-Empréstimo']]);
  assert.deepEqual(summary(plan[1]), ['dataPrevista: Date', '?renovacoes: int', 'assuntos: String[]', '?itens: Itens[]']);
  const diagram = applyClassPlan(project, plan, new Set(['Empréstimo', 'Empréstimo:f-Data prevista', 'Exemplar:f-Ativo']));
  assert.equal(diagram.nodes.length, 2);
  assert.equal(diagram.nodes[0].attributes.at(-1).name, 'dataPrevista');
  assert.equal(diagram.nodes[0].context, 'Circulação');
  assert.equal(diagram.nodes[1], project.classDiagram.nodes[1]);
});

test('the id of a class of the same aggregate is offered, and not suggested', () => {
  const project = projectOf(library, {
    classDiagram: { nodes: [root('Aluno', 'Circulação', withIds('matricula', 'email')), root('Exemplar', 'Circulação'), entityOf('Emprestimo', 'Aluno')], edges: [] }
  });
  const loan = planClasses(project).find(({ name }) => name === 'Emprestimo');
  assert.deepEqual(summary(loan).slice(0, 2), ['?alunoId: String', 'exemplarId: String']);
  assert.match(loan.attributes[0].hint, /mesmo agregado/);
});

test('the conceptual model brings only the names', () => {
  const project = projectOf(library, { classDiagram: { nodes: [node('Aluno')], edges: [], isConceptual: true } });
  const plan = planClasses(project);
  assert.deepEqual(plan.map(planned => [planned.name, planned.isSuggested, planned.attributes.length]), [['Exemplar', true, 0], ['Emprestimo', true, 0]]);
  assert.equal(applyClassPlan(project, plan, allKeys(plan)).isConceptual, true);
});

test('a concept without fields is offered, and not suggested', () => {
  const [student] = planClasses(projectOf({}));
  assert.equal(student.isSuggested, false);
  assert.match(student.hint, /sem dicionário/);
});

test('a concept whose requirements were all postponed is offered, and not suggested', () => {
  const planWith = (...postponed) => {
    const project = projectOf(library);
    project.requirementsDoc.functionalCategories[0].requirements = postponed.map((isLater, index) => ({ id: `RF0${index + 1}`, name: '', subConcept: 'Exemplar', postponed: isLater }));
    return planClasses(project).find(({ concept: name }) => name === 'Exemplar');
  };
  assert.equal(planWith(true, false).isSuggested, true);
  assert.equal(planWith(true, true).isSuggested, false);
  assert.match(planWith(true, true).hint, /ficaram para depois/);
});

test('a field with date and time is a DateTime', () => {
  const [student] = planClasses(projectOf({ Aluno: [field('Bloqueado em', 'datetime')] }));
  assert.equal(summary(student).at(-1), 'bloqueadoEm: DateTime');
});

test('a concept named as an operation is a method somewhere else', () => {
  const domainModel = { ...EMPTY_DOMAIN_MODEL, glossary: [{ id: 't', term: 'Empréstimo', codeName: 'inserirEmprestimo' }] };
  const plan = planClasses(projectOf({ Empréstimo: [field('Data prevista', 'date')], Exemplar: [field('Código de barras')], Aluno: [field('Empréstimo')] }, { domainModel }));
  const loan = plan.find(({ concept: name }) => name === 'Empréstimo');
  assert.equal(loan.isSuggested, false);
  assert.match(loan.hint, /operação/);
  assert.equal(plan.find(({ concept: name }) => name === 'Aluno').attributes.at(-1).name, 'emprestimo');
});

const modelOf = (nodes, edges) => ({ nodes, edges, isConceptual: true });
const chosenByDefault = (plan, lines) => new Set([...plan, ...plan.flatMap(({ attributes }) => attributes), ...lines].filter(({ isSuggested }) => isSuggested).map(({ key }) => key));
const generate = project => {
  const [plan, lines] = [planClasses(project), planLines(project)];
  return { plan, lines, diagram: applyClassPlan(project, plan, chosenByDefault(plan, lines), lines) };
};
const linesOf = ({ nodes, edges }) => edges.map(({ sourceNodeId, targetNodeId }) => [sourceNodeId, targetNodeId].map(id => nodes.find(other => other.id === id)?.label).join('-'));

test('the classes and the lines come from the conceptual model, and the line takes the place of the id', () => {
  const project = projectOf(library, { conceptualModel: modelOf([node('Aluno'), node('Emprestimo')], [line('Aluno', 'Emprestimo', { sourceMultiplicity: '1', targetMultiplicity: '*' })]) });
  const { plan, lines, diagram } = generate(project);
  assert.deepEqual(plan.map(({ name, isSuggested }) => [name, isSuggested]), [['Aluno', true], ['Exemplar', false], ['Emprestimo', true]]);
  assert.match(plan[1].hint, /não está no modelo conceitual/);
  assert.deepEqual(lines.map(({ text }) => text), ['Aluno 1 — * Emprestimo']);
  assert.deepEqual(diagram.nodes.map(({ label }) => label), ['Aluno', 'Emprestimo']);
  assert.deepEqual(linesOf(diagram), ['Aluno-Emprestimo']);
  const loan = diagram.nodes[1].attributes.map(({ name }) => name);
  assert.equal(loan.includes('alunoId'), false);
  assert.equal(loan.includes('exemplarId'), true);
  assert.deepEqual(planLines({ ...project, classDiagram: diagram }), []);
});

test('across two contexts the id is suggested even with a line, because the line has to leave', () => {
  const concepts = [concept('Aluno', 'Cadastro', { context: 'Pessoas' }), concept('Empréstimo', 'Processo')];
  const project = projectOf(library, { domainConcepts: concepts, conceptualModel: modelOf([node('Aluno'), node('Emprestimo')], [line('Aluno', 'Emprestimo')]) });
  assert.ok(generate(project).diagram.nodes[1].attributes.some(({ name }) => name === 'alunoId'));
});

test('a class with a name of its own gets the fields of the concept whose requirements name it', () => {
  const project = projectOf(
    { 'Aquisição de exemplares': [field('Fornecedor')], Aviso: [field('Pedido')] },
    { domainConcepts: [concept('Aquisição de exemplares', 'Processo'), concept('Aviso', 'Processo')], conceptualModel: modelOf([node('Pedido'), node('Fornecedor'), node('Aviso')], []) }
  );
  project.requirementsDoc.functionalCategories[0].requirements = [{ id: 'RF01', name: 'Inserir Pedido de Compra', subConcept: 'Aquisição de exemplares' }];
  const { plan } = generate(project);
  assert.deepEqual(plan.map(({ name, isSuggested }) => [name, isSuggested]), [['Pedido', true], ['Aviso', true], ['Fornecedor', true]]);
  assert.deepEqual(summary(plan[0]), ['id: String', 'fornecedorId: String']);
  assert.deepEqual(summary(plan[1]), ['id: String', 'pedidoId: String']);
});

test('generating again brings only what is new, and a line taken out on purpose is not suggested', () => {
  const nodes = [node('Aluno'), node('Exemplar'), node('Emprestimo')];
  const project = projectOf(library, { conceptualModel: modelOf(nodes.slice(0, 2), [line('Aluno', 'Exemplar')]) });
  const { diagram } = generate(project);
  const changed = { ...project, classDiagram: { ...diagram, edges: [] }, conceptualModel: modelOf(nodes, [line('Aluno', 'Exemplar'), line('Emprestimo', 'Aluno')]) };
  const again = generate(changed);
  assert.deepEqual(again.lines.map(({ text, isSuggested }) => [text, isSuggested]), [['Aluno — Exemplar', false], ['Emprestimo — Aluno', true]]);
  assert.deepEqual(linesOf(again.diagram), ['Emprestimo-Aluno']);
  assert.deepEqual(again.diagram.nodes.slice(0, 2), diagram.nodes);
});

test('inheritance and an association class come along, and hang from the new line or from the one that was there', () => {
  const main = line('Aluno', 'Exemplar');
  const conceptualModel = modelOf(
    [node('Aluno'), node('Exemplar'), node('Emprestimo'), node('Pessoa')],
    [{ id: 'hung', type: 'association_class_connector', sourceNodeId: 'n-Aluno', targetNodeId: 'n-Emprestimo', associatedEdgeId: main.id }, main, line('Aluno', 'Pessoa', { type: 'generalization' })]
  );
  const { diagram, lines } = generate(projectOf(library, { conceptualModel }));
  assert.deepEqual(lines.map(({ text }) => text), ['Aluno — Exemplar', 'Aluno herda de Pessoa', 'Emprestimo é a classe associação de Aluno e Exemplar']);
  const [joined, , hung] = diagram.edges;
  assert.equal(hung.associatedEdgeId, joined.id);

  const kept = { nodes: [node('Aluno'), node('Exemplar')], edges: [{ ...main, id: 'mine' }] };
  assert.equal(generate(projectOf(library, { conceptualModel, classDiagram: kept })).diagram.edges.at(-1).associatedEdgeId, 'mine');
});

test('a new subclass does not get another id', () => {
  const conceptualModel = modelOf([node('Pessoa'), node('Aluno')], [line('Aluno', 'Pessoa', { type: 'generalization' })]);
  const project = projectOf({ Pessoa: [field('Nome')], Aluno: [field('Matrícula')] }, { domainConcepts: [concept('Pessoa'), concept('Aluno')], conceptualModel });
  assert.deepEqual(generate(project).plan.map(summary), [['id: String', 'nome: String'], ['matricula: String']]);
});

test('the association class is joined to both sides, and no id of them is suggested', () => {
  const main = line('Aluno', 'Exemplar');
  const connector = { id: 'hung', type: 'association_class_connector', sourceNodeId: 'n-Aluno', targetNodeId: 'n-Emprestimo', associatedEdgeId: main.id };
  const project = projectOf(library, { conceptualModel: modelOf([node('Aluno'), node('Exemplar'), node('Emprestimo')], [main, connector]) });
  const { plan } = generate(project);
  const ids = plan.find(({ name }) => name === 'Emprestimo').attributes.filter(({ name }) => /Id$/.test(name));
  assert.deepEqual(ids.map(({ name, isSuggested }) => [name, isSuggested]).sort(), [['alunoId', false], ['exemplarAntigoId', false], ['exemplarId', false]]);
});

test('a line is left out when one of its classes was not chosen', () => {
  const project = projectOf(library, { conceptualModel: modelOf([node('Aluno'), node('Exemplar')], [line('Aluno', 'Exemplar')]) });
  const [plan, lines] = [planClasses(project), planLines(project)];
  assert.deepEqual(applyClassPlan(project, plan, new Set([plan[0].key, lines[0].key]), lines).edges, []);
});

test('new classes go under the drawing, one block for each context, without overlapping', () => {
  const existing = node('Obra', { x: 500, y: 400 });
  const project = projectOf(library, {
    classDiagram: { nodes: [existing], edges: [] },
    domainConcepts: [concept('Aluno'), concept('Aviso', 'Processo', { context: 'Avisos' }), concept('Exemplar')]
  });
  const plan = planClasses(project);
  const { nodes } = applyClassPlan(project, plan, allKeys(plan));
  assert.equal(nodes[0], existing);
  assert.deepEqual(nodes.map(({ label }) => label), ['Obra', 'Aluno', 'Exemplar', 'Aviso']);
  assert.ok(nodes[1].y >= 520 && nodes[1].y === nodes[2].y && nodes[3].y > nodes[1].y);
  assert.ok(nodes[2].x >= nodes[1].x + 160);
  assert.equal(new Set(nodes.map(({ id }) => id)).size, 4);
});

test('an attribute is typed with or without its type and its sign', () => {
  const read = text => { const { visibility, name, type } = attributeFrom(text); return [visibility, name, type]; };
  assert.deepEqual(read('nome'), ['-', 'nome', 'String']);
  assert.deepEqual(read('+ nascimento: Date'), ['+', 'nascimento', 'Date']);
  assert.deepEqual(read('data de saída'), ['-', 'data de saída', 'String']);
  assert.deepEqual(read('preco:'), ['-', 'preco', 'String']);
  assert.notEqual(attributeFrom('a').id, attributeFrom('a').id);
});

test('a method is typed with or without what it receives and returns', () => {
  const read = text => { const { visibility, name, parameters, returnType } = methodFrom(text); return [visibility, name, parameters, returnType]; };
  assert.deepEqual(read('emprestar'), ['+', 'emprestar', '', '']);
  assert.deepEqual(read('-calcular(dias: int, taxa: double): double'), ['-', 'calcular', 'dias: int, taxa: double', 'double']);
  assert.deepEqual(read('devolver() void'), ['+', 'devolver', '', 'void']);
  assert.deepEqual(read('total: double'), ['+', 'total', '', 'double']);
});
