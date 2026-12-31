import test from 'node:test';
import assert from 'node:assert/strict';
import { conceptualOf, withBothDrawings } from './conceptualModel.ts';

const node = (label, extra = {}) => ({ id: `n-${label}`, type: 'uml_class', label, x: 0, y: 0, width: 160, height: 60, attributes: [], methods: [], ...extra });
const line = (source, target) => ({ id: `${source}-${target}`, type: 'association', sourceNodeId: `n-${source}`, targetNodeId: `n-${target}` });
const attribute = name => ({ id: name, visibility: '-', name, type: 'String' });
const labels = diagram => diagram.nodes.map(({ label }) => label);

test('a drawing that was still the conceptual model becomes the first version, and the class diagram starts empty', () => {
  const old = { classDiagram: { nodes: [node('Aluno'), node('Obra')], edges: [line('Aluno', 'Obra')], isConceptual: true } };
  const { conceptualModel, classDiagram } = withBothDrawings(old);
  assert.deepEqual([labels(conceptualModel), conceptualModel.edges.length, conceptualModel.isConceptual], [['Aluno', 'Obra'], 1, true]);
  assert.deepEqual(classDiagram, { nodes: [], edges: [] });
});

test('the members hidden by the old conceptual mode stay in the class diagram', () => {
  const old = { classDiagram: { nodes: [node('Aluno', { attributes: [attribute('nome')] }), node('Obra')], edges: [], isConceptual: true } };
  const { conceptualModel, classDiagram } = withBothDrawings(old);
  assert.deepEqual(conceptualModel.nodes[0].attributes, []);
  assert.equal(classDiagram.nodes[0].attributes[0].name, 'nome');
  assert.equal('isConceptual' in classDiagram, false);
});

test('a class diagram without a conceptual model stays as it is, and says how the concepts are linked', () => {
  const project = { classDiagram: { nodes: [node('Aluno')], edges: [] } };
  const opened = withBothDrawings(project);
  assert.deepEqual(opened.classDiagram, project.classDiagram);
  assert.deepEqual(opened.conceptualModel, { nodes: [], edges: [], isConceptual: true });
  assert.equal(conceptualOf(opened), opened.classDiagram);
});

test('opening again changes nothing, and a file without the diagrams opens', () => {
  const once = withBothDrawings({ classDiagram: { nodes: [node('Aluno')], edges: [], isConceptual: true } });
  assert.deepEqual(withBothDrawings(once), once);
  assert.equal(conceptualOf(once), once.conceptualModel);
  assert.deepEqual(withBothDrawings({}), { conceptualModel: { nodes: [], edges: [], isConceptual: true }, classDiagram: { nodes: [], edges: [] } });
});
