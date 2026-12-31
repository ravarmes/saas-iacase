import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addContext,
  codeNameOf,
  colorOfContext,
  contextIssues,
  contextOptions,
  EMPTY_DOMAIN_MODEL,
  followConceptTerms,
  followContextNames,
  glossaryIssues,
  isFinalState,
  mapIssues,
  newRelation,
  paintByContext,
  relationHints,
  removeContext,
  removeState,
  removeSubdomain,
  renameContext,
  situationsToBring,
  stateIssues,
  suggestAttributeName,
  suggestCodeName,
  termsFromConcepts,
  unregisteredContexts,
  withDomainLists
} from './domainModel.ts';

const context = (id, name, extra = {}) => ({ id, name, ...extra });
const modelOf = extra => ({ ...EMPTY_DOMAIN_MODEL, ...extra });
const concept = (name, contextName, extra = {}) => ({ id: `c-${name}`, name, category: 'Cadastro', description: '', context: contextName, ...extra });
const node = (label, contextName, extra = {}) => ({ id: `n-${label}`, type: 'uml_class', x: 0, y: 0, width: 160, height: 120, label, context: contextName, ...extra });
const projectOf = extra => ({ domainConcepts: [], useCases: [], classDiagram: { nodes: [], edges: [] }, ...extra });
const circulation = context('ci', 'Circulação', { color: '#fed7aa' });
const catalog = context('ac', 'Acervo', { color: '#bbf7d0' });

test('a file with only some of the lists opens', () => {
  assert.equal(withDomainLists(undefined), undefined);
  assert.deepEqual(withDomainLists({ stateMachines: [{ id: 'm', entity: 'Pedido' }] }), modelOf({ stateMachines: [{ id: 'm', entity: 'Pedido', states: [], transitions: [] }] }));
});

test('an item without a required text opens with it empty', () => {
  const model = withDomainLists({
    contexts: [{ id: 'c' }],
    glossary: [{ id: 't', context: 'Acervo' }],
    stateMachines: [{ id: 'm', states: [{ id: 's' }], transitions: [{ id: 't1', from: null, to: 's' }] }]
  });
  assert.deepEqual([model.contexts[0].name, model.glossary[0].term, model.stateMachines[0].entity, model.stateMachines[0].states[0].name], ['', '', '', '']);
  assert.deepEqual(model.stateMachines[0].transitions, [{ id: 't1', from: undefined, to: 's', event: '' }]);
  const project = projectOf({ domainModel: model });
  assert.deepEqual(contextOptions(project), ['Acervo']);
  assert.doesNotThrow(() => [contextIssues(project), stateIssues(model.stateMachines[0]), glossaryIssues(project), mapIssues(model)]);
});

test('two contexts with one name, from an imported file, are offered once, and renaming one leaves the references', () => {
  const twins = modelOf({ contexts: [context('a', 'Acervo'), context('b', 'acervo')] });
  const project = projectOf({ domainConcepts: [concept('Obra', 'Acervo')], domainModel: twins });
  assert.deepEqual(contextOptions(project), ['Acervo']);
  assert.deepEqual(followContextNames(project, renameContext(twins, 'b', 'Catálogo')), {});
});

test('lists the contexts typed before the registry, once each', () => {
  const project = projectOf({
    domainConcepts: [concept('Obra', 'Acervo'), concept('Aluno', ' circulação ')],
    useCases: [{ context: 'Circulação' }, { context: '' }],
    domainModel: modelOf({ contexts: [catalog] })
  });
  assert.deepEqual(unregisteredContexts(project), ['circulação']);
  assert.deepEqual(contextOptions(project), ['Acervo', 'circulação']);
});

test('a new context takes the colour its classes already have, and otherwise a free one', () => {
  const project = projectOf({ domainConcepts: [concept('Empréstimo', 'Circulação')], classDiagram: { nodes: [node('Emprestimo', undefined, { fillColor: '#FED7AA' })], edges: [] } });
  const model = addContext(EMPTY_DOMAIN_MODEL, ' Circulação ', project);
  assert.equal(model.contexts[0].name, 'Circulação');
  assert.equal(model.contexts[0].color, '#fed7aa');
  assert.equal(addContext(model, 'CIRCULAÇÃO', project), model);
  assert.equal(addContext(model, '  '), model);
  assert.notEqual(addContext(model, 'Acervo').contexts[1].color, '#fed7aa');
});

test('a renamed context takes along whoever points to it', () => {
  const before = modelOf({ contexts: [circulation, catalog], glossary: [{ id: 't', term: 'Aluno', context: 'Circulação' }] });
  const project = projectOf({
    domainModel: before,
    domainConcepts: [concept('Aluno', 'circulação'), concept('Obra', 'Acervo')],
    useCases: [{ id: 'u', context: 'Circulação' }],
    classDiagram: { nodes: [node('Aluno', 'Circulação')], edges: [], isConceptual: true }
  });
  const after = renameContext(before, 'ci', 'Balcão');
  const followed = followContextNames(project, after);
  assert.deepEqual(followed.domainConcepts.map(item => item.context), ['Balcão', 'Acervo']);
  assert.equal(followed.domainConcepts[1], project.domainConcepts[1]);
  assert.equal(followed.useCases[0].context, 'Balcão');
  assert.equal(followed.classDiagram.nodes[0].context, 'Balcão');
  assert.equal(followed.classDiagram.isConceptual, true);
  assert.equal(followed.domainModel.glossary[0].context, 'Balcão');
  assert.deepEqual(followContextNames(project, before), {});
  assert.equal(renameContext(before, 'ci', 'acervo'), before);
  assert.equal(renameContext(before, 'ci', ' '), before);
});

test('the subdomain that was born with the context keeps its name, until somebody gives it another', () => {
  const subdomains = [{ id: 's1', name: 'Circulação', type: 'Principal' }, { id: 's2', name: 'Guardar os livros' }];
  const contexts = [{ ...circulation, subdomainId: 's1' }, { ...catalog, subdomainId: 's2' }];
  const model = modelOf({ contexts, subdomains });
  assert.deepEqual(renameContext(model, 'ci', 'Balcão').subdomains[0], { id: 's1', name: 'Balcão', type: 'Principal' });
  assert.equal(renameContext(model, 'ac', 'Estante').subdomains[1].name, 'Guardar os livros');
  const shared = { ...model, contexts: contexts.map(item => ({ ...item, subdomainId: 's1' })) };
  assert.equal(renameContext(shared, 'ci', 'Balcão').subdomains[0].name, 'Circulação', 'it serves another context too');
});

test('a report has its own context, which counts as in use and follows a new name', () => {
  const report = { id: 'RF1', name: 'Multas do mês', actor: '', purpose: '', reportKey: 'k', context: 'Circulação' };
  const requirementsDoc = { functionalCategories: [{ id: 'c', name: 'Relatórios', description: '', requirements: [report, { ...report, id: 'RF2', context: undefined }] }] };
  const before = modelOf({ contexts: [circulation] });
  const project = projectOf({ domainModel: before, requirementsDoc });
  assert.ok(!contextIssues(project).some(issue => /ainda\.$/.test(issue)));
  assert.deepEqual(unregisteredContexts({ ...project, domainModel: modelOf({}) }), ['Circulação']);
  const followed = followContextNames(project, renameContext(before, 'ci', 'Balcão'));
  assert.deepEqual(followed.requirementsDoc.functionalCategories[0].requirements.map(r => r.context), ['Balcão', undefined]);
});

test('two contexts can swap names in one change', () => {
  const before = modelOf({ contexts: [circulation, catalog] });
  const swapped = modelOf({ contexts: [{ ...circulation, name: 'Acervo' }, { ...catalog, name: 'Circulação' }] });
  const project = projectOf({ domainModel: before, domainConcepts: [concept('Aluno', 'Circulação'), concept('Obra', 'Acervo')] });
  assert.deepEqual(followContextNames(project, swapped).domainConcepts.map(item => item.context), ['Acervo', 'Circulação']);
});

test('deleting a context or a subdomain leaves nothing pointing to it', () => {
  const model = modelOf({
    subdomains: [{ id: 's', name: 'Balcão' }],
    contexts: [{ ...circulation, subdomainId: 's' }, catalog],
    relations: [{ id: 'r', supplierId: 'ac', consumerId: 'ci' }]
  });
  assert.deepEqual(removeContext(model, 'ac').relations, []);
  assert.equal(removeSubdomain(model, 's').contexts[0].subdomainId, undefined);
});

test('classes are painted for drawing only, and only by a registered context', () => {
  const diagram = { nodes: [node('Aluno', 'Circulação', { fillColor: '#000000' }), node('Nota', undefined, { fillColor: '#111111' })], edges: [] };
  const model = modelOf({ contexts: [circulation] });
  assert.deepEqual(paintByContext(diagram, model).nodes.map(item => item.fillColor), ['#fed7aa', '#111111']);
  assert.equal(diagram.nodes[0].fillColor, '#000000');
  assert.equal(paintByContext(diagram, undefined), diagram);
  assert.equal(colorOfContext(modelOf({ contexts: [context('x', 'X', { color: 'red"/><script>' })] }), 'X'), undefined);
});

test('says what is missing in the contexts', () => {
  assert.deepEqual(contextIssues(projectOf({})), []);
  const issues = contextIssues(
    projectOf({
      domainConcepts: [concept('Aluno', 'Circulação'), concept('Obra')],
      domainModel: modelOf({ subdomains: [{ id: 's', name: 'Compras', type: 'De suporte', justification: 'x' }], contexts: [{ ...circulation, subdomainId: 's', owns: 'o aluno' }] })
    })
  );
  assert.deepEqual(issues, [
    'Falta o contexto de Obra: ponha num grupo, no passo 1, e dê nome a ele, no passo 3.',
    'Escreva o que Circulação não possui: é isso que marca a fronteira.',
    'Nenhum subdomínio é o principal: em qual deles está o que diferencia este sistema?'
  ]);
});

test('a report says its own context, because no concept says it', () => {
  const report = (name, more) => ({ id: name, name, actor: '', purpose: '', ...more });
  const issues = contextIssues(
    projectOf({
      requirementsDoc: { functionalCategories: [{ id: 'r', name: 'Relatórios', requirements: [report('Atrasos'), report('Multas', { context: 'Circulação' }), report('Perdas', { postponed: true })] }] },
      domainModel: modelOf({ contexts: [{ ...circulation, owns: 'x', doesNotOwn: 'y' }] })
    })
  );
  assert.equal(issues.filter(issue => /relatório/.test(issue)).join(), 'Diga o contexto do relatório Atrasos, em Classes e relatórios.');
});

test('two contexts of the team start as customer and supplier', () => {
  const model = modelOf({ contexts: [circulation, catalog], externalSystems: [{ id: 'em', name: 'E-mail' }] });
  assert.equal(newRelation(model, 'ac', 'ci').teams, 'Cliente e fornecedor');
  assert.equal(newRelation(model, 'ci', 'em').teams, undefined);
});

test('suggests to the map only what the classes show', () => {
  const classDiagram = {
    nodes: [
      node('Emprestimo', 'Circulação', { attributes: [{ name: 'obraId' }, { name: 'obraIdeal' }] }),
      node('Obra', 'Acervo'),
      node('Pedido', 'Aquisição'),
      node('Item', 'Aquisição')
    ],
    edges: [
      { id: 'e1', sourceNodeId: 'n-Obra', targetNodeId: 'n-Item', type: 'association', sourceMultiplicity: '1', targetMultiplicity: '*' },
      { id: 'e2', sourceNodeId: 'n-Pedido', targetNodeId: 'n-Item', type: 'association' }
    ]
  };
  const domainModel = modelOf({ contexts: [circulation, catalog, context('aq', 'Aquisição')] });
  assert.deepEqual(relationHints({ domainModel, classDiagram }), [
    { supplierId: 'ac', consumerId: 'ci', evidence: 'Emprestimo guarda obraId' },
    { supplierId: 'ac', consumerId: 'aq', evidence: 'há uma linha entre Obra e Item' }
  ]);
  const known = { ...domainModel, relations: [{ id: 'r', supplierId: 'ci', consumerId: 'ac' }] };
  assert.deepEqual(relationHints({ domainModel: known, classDiagram }).map(hint => hint.consumerId), ['aq']);
});

test('says what is missing in the map', () => {
  const model = modelOf({
    contexts: [circulation, catalog, context('av', 'Avisos')],
    externalSystems: [{ id: 'em', name: 'E-mail' }],
    relations: [
      { id: 'r1', supplierId: 'ac', consumerId: 'ci', teams: 'Conformista', form: 'Camada anticorrupção', passes: 'título' },
      { id: 'r2', supplierId: 'ci', consumerId: 'ac' },
      { id: 'r3', supplierId: 'em', consumerId: 'ci', form: 'Camada anticorrupção', passes: 'entrega' }
    ].map(relation => (relation.id === 'r1' ? { ...relation, channel: 'Pergunta' } : relation))
  });
  const issues = mapIssues(model);
  assert.equal(issues.length, 5);
  assert.match(issues[0], /^Acervo → Circulação: o conformista aceita/);
  assert.match(issues[1], /^Circulação → Acervo: diga como os times/);
  assert.match(issues[2], /diga o que passa/);
  assert.match(issues[3], /^Circulação → Acervo: diga se é pergunta/);
  assert.match(issues[4], /^Avisos não se liga a ninguém/);
  assert.match(mapIssues({ ...model, relations: [] }).at(-1), /^Ligue E-mail/);
});

test('says when the contexts end up asking each other in a circle', () => {
  const arrow = (supplierId, consumerId, channel) => ({ id: `${supplierId}-${consumerId}`, supplierId, consumerId, channel, teams: 'Parceria', passes: 'dados' });
  const issuesOf = (...relations) =>
    mapIssues(modelOf({ contexts: [context('of', 'Oficina'), context('es', 'Estoque'), context('fi', 'Financeiro')], relations }))
      .filter(issue => !/não se liga|diga se é pergunta/.test(issue));

  // A notice goes along with the question or against it: who tells declares the interface, and the other implements it.
  assert.deepEqual(issuesOf(arrow('es', 'of', 'Pergunta'), arrow('of', 'es', 'Aviso')), []);
  assert.deepEqual(issuesOf({ ...arrow('es', 'of', 'Pergunta'), id: 'ask' }, arrow('es', 'of', 'Aviso')), []);
  assert.deepEqual(issuesOf(arrow('es', 'of', 'Aviso'), arrow('of', 'es', 'Aviso')), []);
  assert.deepEqual(issuesOf(arrow('es', 'of', 'Pergunta'), arrow('of', 'es', 'Pergunta')), [
    'Oficina e Estoque perguntam um ao outro, e assim nenhum dos dois módulos funciona sozinho. Troque uma das perguntas por um aviso, ou reveja a fronteira no passo 2.'
  ]);
  assert.deepEqual(issuesOf(arrow('es', 'of', 'Pergunta'), arrow('fi', 'es', 'Pergunta'), arrow('of', 'fi', 'Pergunta')), [
    'As perguntas dão a volta em Oficina → Estoque → Financeiro → Oficina, e assim nenhum desses módulos funciona sozinho. Troque uma das perguntas por um aviso, ou reveja a fronteira no passo 2.'
  ]);
  // An arrow that does not say how it goes, or that ends in an external system, closes no circle.
  assert.deepEqual(issuesOf(arrow('es', 'of', 'Pergunta'), arrow('of', 'es')), []);
  assert.deepEqual(issuesOf(arrow('of', 'of', 'Pergunta')), []);
});

test('names for the code', () => {
  assert.equal(suggestCodeName('Código de barras'), 'CodigoDeBarras');
  assert.equal(suggestCodeName('E-mail'), 'Email');
  assert.equal(suggestCodeName('ISBN'), 'Isbn');
  assert.equal(suggestCodeName('  '), '');
  assert.equal(suggestAttributeName('Data prevista'), 'dataPrevista');
  const domainModel = modelOf({ glossary: [{ id: 't', term: 'aquisição de exemplares', codeName: 'Pedido' }] });
  assert.equal(codeNameOf({ name: 'Aquisição de exemplares' }, domainModel), 'Pedido');
  assert.equal(codeNameOf({ name: 'Empréstimo' }, undefined), 'Emprestimo');
});

test('the glossary starts from the concepts and never repeats one', () => {
  const domainConcepts = [concept('Aluno', 'Circulação', { description: 'Quem empresta.' }), concept('Obra', 'Acervo')];
  const domainModel = modelOf({ glossary: [{ id: 't', term: 'obra' }] });
  const terms = termsFromConcepts({ domainConcepts, domainModel });
  assert.deepEqual(terms.map(({ term, context: name, meaning, codeName }) => [term, name, meaning, codeName]), [['Aluno', 'Circulação', 'Quem empresta.', 'Aluno']]);
});

test('one word has one meaning in each context', () => {
  const term = (id, name, contextName, codeName) => ({ id, term: name, context: contextName, meaning: 'm', codeName });
  const glossaryOf = glossary => glossaryIssues({ domainConcepts: [], domainModel: modelOf({ glossary }) });
  assert.deepEqual(glossaryOf([term('1', 'Item', 'Aquisição', 'ItemDoPedido'), term('2', 'Item', 'Acervo', 'ItemDoAcervo')]), []);
  assert.match(glossaryOf([term('1', 'Item', 'Acervo', 'A'), term('2', 'item', 'acervo', 'B')])[0], /mais de uma vez em Acervo/);
  assert.match(glossaryOf([term('1', 'Obra', 'Acervo', 'Obra'), term('2', 'Livro', 'Acervo', 'Obra')])[0], /Obra e Livro têm o mesmo nome no código em Acervo/);
  assert.match(glossaryOf([term('1', 'Empréstimo', 'Circulação', 'Empréstimo')])[0], /não leva acento/);
  assert.deepEqual(glossaryIssues({ domainConcepts: [concept('Obra')], domainModel: undefined }), []);
});

const machine = {
  id: 'm',
  entity: 'Pedido',
  states: [{ id: 'a', name: 'aberto' }, { id: 'e', name: 'enviado' }, { id: 'x', name: 'encerrado' }],
  transitions: [
    { id: '1', to: 'a', event: 'abrir pedido' },
    { id: '2', from: 'a', to: 'e', event: 'enviar' },
    { id: '3', from: 'e', to: 'e', event: 'receber', condition: 'falta exemplar' },
    { id: '4', from: 'e', to: 'x', event: 'receber', condition: 'nada falta', rules: 'RN-14' }
  ]
};

test('the situations already written in the fields come to the drawing', () => {
  const field = (name, type, options) => ({ id: name, name, type, options, required: true, readOnly: false });
  const requirementsDoc = {
    functionalCategories: [
      { id: 'p', name: 'Processos', requirements: [], conceptFields: { 'Ordem de Serviço': [field('Tipo', 'select', 'revisão, conserto'), field('Situação', 'select', 'Aberta, Em conserto, Aberta, , Entregue')] } }
    ]
  };
  assert.deepEqual(situationsToBring({ requirementsDoc }, { entity: 'OrdemDeServico', states: [{ id: '1', name: 'em conserto' }] }), ['Aberta', 'Entregue']);
  assert.deepEqual(situationsToBring({ requirementsDoc }, { entity: 'Carro', states: [] }), []);
  assert.deepEqual(situationsToBring({ requirementsDoc: undefined }, { entity: 'Carro', states: [] }), []);
});

test('a state without a way out is final, and a loose one is not', () => {
  assert.equal(isFinalState(machine, 'x'), true);
  assert.equal(isFinalState(machine, 'e'), false);
  assert.equal(isFinalState({ ...machine, states: [...machine.states, { id: 'z', name: 'z' }] }, 'z'), false);
  assert.deepEqual(removeState(machine, 'e').transitions.map(({ id }) => id), ['1', '2'].slice(0, 1));
});

test('says what is missing in the states', () => {
  const doc = { businessRules: [{ id: 'RN-14', statement: 's' }] };
  assert.deepEqual(stateIssues(machine, doc), []);
  assert.match(stateIssues({ ...machine, states: [], transitions: [] })[0], /Escreva os estados/);
  const loose = { ...machine, states: [...machine.states, { id: 'c', name: 'cancelado' }] };
  assert.deepEqual(stateIssues(loose, doc), ['Nenhum caminho chega a cancelado.']);
  const ambiguous = { ...machine, transitions: machine.transitions.map(item => ({ ...item, condition: undefined, rules: 'RN-99' })) };
  const issues = stateIssues(ambiguous, doc);
  assert.match(issues[0], /De enviado, "receber" leva a mais de um lugar/);
  assert.match(issues[1], /RN-99 não está nas Regras de Negócio/);
  assert.match(stateIssues({ ...machine, transitions: machine.transitions.slice(1) }, doc)[0], /sai do início/);
});

test('a renamed concept takes along its term and its states', () => {
  const before = [concept('Obra', 'Acervo'), concept('Livro', 'Acervo')];
  const model = modelOf({ glossary: [{ id: 't', term: 'obra' }], stateMachines: [{ id: 'm', entity: 'Obra', states: [], transitions: [] }] });
  const after = [{ ...before[0], name: 'Título' }, before[1]];
  const followed = followConceptTerms(model, before, after);
  assert.equal(followed.glossary[0].term, 'Título');
  assert.equal(followed.stateMachines[0].entity, 'Título');
  assert.equal(followConceptTerms(model, before, before), model);
  assert.equal(followConceptTerms(undefined, before, after), undefined);
});

