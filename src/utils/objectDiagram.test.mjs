import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reverseEdge } from './classModel.ts';
import { buildClassModel, findMultiplicityIssues, generateObjectDiagram, reverseLinksOf } from './objectDiagram.ts';

const node = (label, x) => ({ id: `n-${label}`, type: 'uml_class', x, y: 0, width: 160, height: 120, label, attributes: [], methods: [] });
const nodes = [node('Emprestimo', 0), node('Exemplar', 400)];
const reference = { id: 'e', type: 'reference', sourceNodeId: 'n-Emprestimo', targetNodeId: 'n-Exemplar', sourceMultiplicity: '*', targetMultiplicity: '1' };

test('the dashed arrow links objects as an association does', () => {
  const { objects, links } = generateObjectDiagram({ nodes, edges: [reference] });
  assert.equal(links.length, 2);
  assert.ok(links.every(link => link.classEdgeId === 'e' && objects.find(({ id }) => id === link.sourceObjectId).classId === 'n-Emprestimo'));
});

test('the links of the objects turn with the line of the classes', () => {
  const data = generateObjectDiagram({ nodes, edges: [reference] });
  const reversed = buildClassModel({ nodes, edges: [reverseEdge(reference)] });
  assert.notDeepEqual(findMultiplicityIssues(reversed, data), []);
  assert.deepEqual(findMultiplicityIssues(reversed, reverseLinksOf(data, 'e')), []);
  assert.equal(reverseLinksOf(data, 'another'), data);
});
