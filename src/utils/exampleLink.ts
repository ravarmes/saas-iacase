import type { ActiveView } from '../context/ProjectContext';

/**
 * ?exemplo=modelo-conceitual opens the library example on one screen: the guides of the process show, in the tool, what each
 * activity leaves. It is a visit. The person may have their own project open in another tab, so nothing here is kept in the
 * browser: the last tab to write would erase the work of the other one.
 */
export interface ExamplePlace {
  view: ActiveView;
  /** For the Modelo de Domínio, which is one screen with several tabs. */
  tab?: 'map' | 'glossary' | 'states';
  /** The id of the card, on a long screen. */
  section?: string;
}

/** The names are in the guides: changing one breaks the links there. */
export const EXAMPLE_PLACES: Record<string, ExamplePlace> = {
  'descricao-do-sistema': { view: 'system-description' },
  'conceitos-de-dominio': { view: 'domain-concepts' },
  'modelo-conceitual': { view: 'conceptual-model' },
  requisitos: { view: 'requirements' },
  'requisitos-nao-funcionais': { view: 'requirements', section: 'requisitos-nao-funcionais' },
  'regras-de-negocio': { view: 'requirements', section: 'regras-de-negocio' },
  'mapa-de-contexto': { view: 'domain-model', tab: 'map' },
  'linguagem-ubiqua': { view: 'domain-model', tab: 'glossary' },
  estados: { view: 'domain-model', tab: 'states' },
  cronograma: { view: 'schedule' },
  'casos-de-uso': { view: 'usecases' },
  'diagrama-de-casos-de-uso': { view: 'uc-diagram' },
  'diagrama-de-classes': { view: 'class-diagram' },
  'modelo-do-banco': { view: 'database-model' }
};

/** Null when the address is not of the example. */
export const readExampleLink = (search: string): ExamplePlace | null => {
  const name = new URLSearchParams(search).get('exemplo');
  if (name === null) return null;
  return Object.hasOwn(EXAMPLE_PLACES, name) ? EXAMPLE_PLACES[name] : EXAMPLE_PLACES['descricao-do-sistema'];
};
