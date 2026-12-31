import type { BoundedContext, ContextRelation, DomainModel, ExternalSystem } from '../../types/project';
import { addContext, BOUNDARY_FORMS, colorOfContext, newId, renameContext, TEAM_RELATIONS } from '../domainModel.ts';
import { isFlowchart, readFlowchart } from './flowchart.ts';
import {
  escapeText,
  keysFor,
  lineCounter,
  matchBy,
  nameKey,
  type ApplyMode,
  type MermaidDrawing,
  type TextReading
} from './mermaidText.ts';

/** The context map as Mermaid text, and back. The arrow goes from who supplies the model to who uses it: full when who uses asks, dashed when who supplies notifies. */

const EXTERNAL = 'externo';

export const mapDrawing = (model: DomainModel): MermaidDrawing => {
  const boxes = [...model.contexts, ...model.externalSystems];
  const keys = keysFor(boxes);
  const typeOf = (context: BoundedContext) => model.subdomains.find(({ id }) => id === context.subdomainId)?.type;
  const box = (id: string, name: string, note: string | undefined): string => `  ${keys.get(id)}["${note ? `<b>${escapeText(name) || '?'}</b><br/>${note}` : escapeText(name) || '?'}"]`;
  const lines = [
    'flowchart LR',
    ...model.contexts.map(context => box(context.id, context.name, typeOf(context))),
    ...model.externalSystems.map(({ id, name }) => box(id, name, EXTERNAL))
  ];
  const nextKey = lineCounter();
  const linkIds: Record<string, string> = {};
  model.relations.forEach(({ id, supplierId, consumerId, channel, teams, form, passes }) => {
    const [supplier, consumer] = [keys.get(supplierId), keys.get(consumerId)];
    if (!supplier || !consumer) return;
    linkIds[nextKey(supplier, consumer)] = id;
    const label = [teams, form, passes && escapeText(passes)].filter(Boolean).join('<br/>');
    lines.push(`  ${supplier} ${channel === 'Aviso' ? '-.->' : '-->'}${label ? `|"${label}"|` : ''} ${consumer}`);
  });
  const style = [
    ...model.contexts.flatMap(({ id, name }) => {
      const fill = colorOfContext(model, name);
      return fill ? [`  style ${keys.get(id)} fill:${fill},stroke:#334155,color:#0f172a`] : [];
    }),
    ...model.externalSystems.map(({ id }) => `  style ${keys.get(id)} fill:#ffffff,stroke:#64748b,color:#0f172a,stroke-dasharray:6 4`)
  ];
  return { text: lines.join('\n'), style, nodeIds: Object.fromEntries([...keys].map(([id, key]) => [key, id])), linkIds };
};

export interface MapText {
  /** `isKeyOnly`: the text mentions the box and does not name it. */
  boxes: { key: string; name: string; isExternal: boolean; isKeyOnly?: boolean }[];
  relations: ({ supplier: string; consumer: string; isNotice: boolean } & Pick<ContextRelation, 'teams' | 'form' | 'passes'>)[];
}

/** "Cliente e fornecedor", "cliente/fornecedor" and "customer-supplier" are the same relation. */
const ALIASES: Record<string, string> = {
  clientefornecedor: 'Cliente e fornecedor',
  fornecedorcliente: 'Cliente e fornecedor',
  customersupplier: 'Cliente e fornecedor',
  conformist: 'Conformista',
  partnership: 'Parceria',
  sharedkernel: 'Kernel compartilhado',
  nucleocompartilhado: 'Kernel compartilhado',
  acl: 'Camada anticorrupção',
  anticorruptionlayer: 'Camada anticorrupção',
  publishedlanguage: 'Linguagem publicada',
  openhostservice: 'Serviço de host aberto',
  openhost: 'Serviço de host aberto'
};

const knownName = <T extends string>(options: { value: T }[], text: string): T | undefined => {
  const name = nameKey(ALIASES[nameKey(text)] ?? text);
  return options.find(({ value }) => nameKey(value) === name)?.value;
};

export const readMapText = (text: string): TextReading<MapText> => {
  if (!isFlowchart(text)) return { parsed: { boxes: [], relations: [] }, ignored: [], problem: 'O texto de um mapa de contexto começa com flowchart.' };
  const { nodes, links, groups, ignored } = readFlowchart(text);
  const isExternal = (words: string | undefined): boolean => /^extern|\bextern[oa]s?\b|\bexternal\b/i.test(words || '');
  const boxes = nodes.map(({ key, lines, className, group }) => {
    // "Financeiro (externo)" in one line, or the note in the second one
    const [first = key, ...notes] = lines;
    const inName = /^(.*?)\s*[([]\s*(?:sistema\s+)?extern[oa]\s*[)\]]$/i.exec(first);
    return { key, name: inName ? inName[1] : first, ...(lines.length === 0 && { isKeyOnly: true }), isExternal: !!inName || notes.some(isExternal) || isExternal(className) || isExternal(group && groups.get(group)) };
  });
  const known = new Set(boxes.map(({ key }) => key));
  const relations = links
    .filter(({ from, to }) => known.has(from) && known.has(to) && from !== to)
    .map(({ from, to, lines, isDashed }) => {
      // The kinds may come in one line: "Conformista, Linguagem publicada"
      const pieces = lines.flatMap(line => {
        const parts = line.split(/\s*[,;+·|]\s*/);
        return parts.every(part => knownName(TEAM_RELATIONS, part) || knownName(BOUNDARY_FORMS, part)) ? parts : [line];
      });
      const teams = pieces.map(piece => knownName(TEAM_RELATIONS, piece)).find(Boolean);
      const form = pieces.map(piece => knownName(BOUNDARY_FORMS, piece)).find(Boolean);
      const passes = pieces.filter(piece => !knownName(TEAM_RELATIONS, piece) && !knownName(BOUNDARY_FORMS, piece)).join(' ');
      return { supplier: from, consumer: to, isNotice: isDashed, teams, form, passes: passes || undefined };
    });
  return { parsed: { boxes, relations }, ignored };
};

/**
 * The map with what the text says. A context is recognised by its name, and keeps what it owns, its subdomain and its colour.
 * The ones in `lastingIds` stay even out of the text: concepts are in them, and only the steps take those away.
 */
export const applyMapText = (model: DomainModel, { boxes, relations }: MapText, mode: ApplyMode, lastingIds: string[] = []): DomainModel => {
  const today = readMapText(mapDrawing(model).text).parsed;
  const keys = keysFor([...model.contexts, ...model.externalSystems]);
  const isNamed = (box: MapText['boxes'][number], item: { id: string; name: string }): boolean => nameKey(box.name) === nameKey(item.name);
  const isKeyed = (box: MapText['boxes'][number], item: { id: string; name: string }): boolean => box.key === keys.get(item.id);
  const known = matchBy<MapText['boxes'][number], BoundedContext | ExternalSystem>(boxes, [...model.contexts, ...model.externalSystems], isNamed, isKeyed);

  const idOf = new Map<string, string>();
  let changed = model;
  boxes.forEach(box => {
    const match = known.get(box);
    if (match) {
      idOf.set(box.key, match.id);
      const isSaidToday = today.boxes.some(({ key, name }) => key === keys.get(match.id) && name === box.name);
      if (!box.isKeyOnly && !isSaidToday) {
        changed = renameContext(changed, match.id, box.name);
        changed = { ...changed, externalSystems: changed.externalSystems.map(system => (system.id === match.id && system.name !== box.name ? { ...system, name: box.name } : system)) };
      }
      return;
    }
    if (box.isExternal) {
      const system = { id: newId('ext'), name: box.name };
      changed = { ...changed, externalSystems: [...changed.externalSystems, system] };
      idOf.set(box.key, system.id);
      return;
    }
    changed = addContext(changed, box.name);
    idOf.set(box.key, changed.contexts.find(({ name }) => nameKey(name) === nameKey(box.name))!.id);
  });

  const wanted = relations.map(relation => ({ ...relation, supplierId: idOf.get(relation.supplier)!, consumerId: idOf.get(relation.consumer)! }));
  const drawn = model.relations.filter(({ supplierId, consumerId }) => keys.has(supplierId) && keys.has(consumerId));
  type Wanted = (typeof wanted)[number];
  // Between two contexts one link may ask and another notify: a line is recognised by what it says, and only then by its ends
  const isSamePair = (a: Wanted, b: ContextRelation): boolean => a.supplierId === b.supplierId && a.consumerId === b.consumerId;
  const isSameWay = (a: Wanted, b: ContextRelation): boolean => isSamePair(a, b) && a.isNotice === (b.channel === 'Aviso');
  const passesSameThing = (a: Wanted, b: ContextRelation): boolean => nameKey(a.passes || '') === nameKey(today.relations[drawn.indexOf(b)]?.passes || '');
  const lines = matchBy(
    wanted,
    model.relations,
    (a, b) => isSameWay(a, b) && passesSameThing(a, b),
    ...(mode === 'add'
      ? // Nothing leaves the map: what says something else is another link
        [(a: Wanted, b: ContextRelation) => isSameWay(a, b) && (!a.passes || !b.passes)]
      : [isSameWay, isSamePair, (a: Wanted, b: ContextRelation) => a.supplierId === b.consumerId && a.consumerId === b.supplierId])
  );
  const said = wanted.map((relation): ContextRelation => {
    const { supplierId, consumerId, isNotice, teams, form, passes } = relation;
    const before = lines.get(relation);
    // "Conformista" typed in what passes is read as the kind of the link: a line nobody touched is not read again
    const old = before && today.relations[drawn.indexOf(before)];
    if (old && supplierId === before.supplierId && old.isNotice === isNotice && old.teams === teams && old.form === form && old.passes === passes) return before;
    // A full arrow is also what most texts bring without thinking of it: it only says "asks" where the map had a notice
    const channel = isNotice ? 'Aviso' : before?.channel === 'Aviso' ? 'Pergunta' : before?.channel;
    // An arrow without a label says only who supplies whom
    const isSilent = !teams && !form && !passes;
    const typed = { teams, form, passes };
    // Only adding, what the text does not say stays as it was
    const said = mode === 'add' && before ? { teams: teams ?? before.teams, form: form ?? before.form, passes: passes ?? before.passes } : typed;
    return { ...(before ?? { id: newId('rel') }), supplierId, consumerId, ...(channel && { channel }), ...(!(isSilent && before) && said) };
  });
  const saidIds = new Set(said.map(({ id }) => id));
  if (mode === 'add') return { ...changed, relations: [...model.relations.filter(({ id }) => !saidIds.has(id)), ...said] };
  const kept = new Set(idOf.values());
  const isKept = ({ id }: { id: string }): boolean => kept.has(id);
  return { ...changed, contexts: changed.contexts.filter(context => isKept(context) || lastingIds.includes(context.id)), externalSystems: changed.externalSystems.filter(isKept), relations: said };
};

export const mapItems = ({ contexts, externalSystems, relations }: DomainModel) => ({ nodes: [...contexts, ...externalSystems].map(({ id, name }) => ({ id, name })), lines: relations });

