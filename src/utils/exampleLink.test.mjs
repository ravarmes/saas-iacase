import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ACTIVITIES_OF_VIEW } from './activities.ts';
import { EXAMPLE_PLACES, readExampleLink } from './exampleLink.ts';

test('an address without the example opens the tool as always', () => {
  for (const search of ['', '?', '?repo=dono/repositorio', '?exemplos=requisitos']) assert.equal(readExampleLink(search), null);
});

test('the address says the screen, and the part of it when the screen has more than one', () => {
  assert.deepEqual(readExampleLink('?exemplo=modelo-conceitual'), { view: 'conceptual-model' });
  assert.deepEqual(readExampleLink('?exemplo=estados'), { view: 'domain-model', tab: 'states' });
  assert.deepEqual(readExampleLink('?exemplo=regras-de-negocio'), { view: 'requirements', section: 'regras-de-negocio' });
});

test('a name nobody knows, or none, still opens the example, on its first screen', () => {
  for (const search of ['?exemplo', '?exemplo=', '?exemplo=nada', '?exemplo=constructor', '?exemplo=__proto__']) assert.deepEqual(readExampleLink(search), { view: 'system-description' });
});

test('every screen of the process has an address', () => {
  const reached = new Set(Object.values(EXAMPLE_PLACES).map(({ view }) => view));
  assert.deepEqual([...reached].sort(), Object.keys(ACTIVITIES_OF_VIEW).sort());
});

test('the sections and the tabs of the addresses exist on the screens', () => {
  const read = name => readFileSync(new URL(`../components/views/${name}.tsx`, import.meta.url), 'utf8');
  const requirements = read('RequirementsView') + read('BusinessRulesCard');
  const domainModel = read('DomainModelView');
  for (const { section, tab } of Object.values(EXAMPLE_PLACES)) {
    if (section) assert.ok(requirements.includes(`id="${section}"`), section);
    if (tab) assert.ok(domainModel.includes(`id: '${tab}'`), tab);
  }
});
