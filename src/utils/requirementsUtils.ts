// Shared helpers for the Requirements Document: concept/report grouping and the
// stakeholder fields. The screen (RequirementsView) and the HTML/PDF export must
// read the document through the SAME helpers, otherwise they drift apart.

import type {
  ConceptField,
  FunctionalRequirement,
  FunctionalRequirementCategory,
  Project,
  RequirementsDocument
} from '../types/project';
import { changeById, mergeEdited } from './arrayUtils.ts';

/** What a new report field shows until the student writes it. A filter has nothing to show. */
export const SAMPLE_REPORT_VALUES: Partial<Record<NonNullable<ConceptField['reportUsage']>, string>> = {
  column: '#Item 1, #Item 2, #Item 3',
  totalization: 'R$ 1.500,00'
};

/** What a total shows in the report prototype, on the screen and in the documents: what the student wrote, or the sample. */
export const reportTotal = (field: ConceptField): string => field.options?.trim() || SAMPLE_REPORT_VALUES.totalization!;

/** A field that changes its use in the report gives back the sample of the old one: hidden, it would go to the documents. */
const withoutOldSample = (field: ConceptField, { reportUsage }: Partial<ConceptField>): Partial<ConceptField> =>
  reportUsage && Object.values(SAMPLE_REPORT_VALUES).includes(field.options ?? '') ? { options: SAMPLE_REPORT_VALUES[reportUsage] } : {};

const INPUT_TYPES: Partial<Record<ConceptField['type'], string>> = { number: 'number', date: 'date', datetime: 'datetime-local', email: 'email' };
/** What the prototype puts in the `type` of the input. The lists, the long text and the image are not inputs. */
export const inputTypeOf = (type: ConceptField['type']): string => INPUT_TYPES[type] ?? 'text';

/** Adds fields to a data dictionary, one for each name. Without names, a single one, to be named in its own line. */
export const addConceptFields = (doc: RequirementsDocument, categoryId: string, groupKey: string, names: string[] = []): RequirementsDocument => {
  const functionalCategories = changeById(doc.functionalCategories, categoryId, category => {
    const fields = category.conceptFields?.[groupKey] || [];
    const reportUsage = isReportCategory(category.name) ? 'column' : undefined;
    const added = (names.length > 0 ? names : [`Campo ${fields.length + 1}`]).map((name): ConceptField => ({
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      type: 'text',
      required: true,
      readOnly: false,
      reportUsage,
      options: reportUsage && SAMPLE_REPORT_VALUES[reportUsage]
    }));
    return { ...category, conceptFields: { ...category.conceptFields, [groupKey]: [...fields, ...added] } };
  });
  return functionalCategories === doc.functionalCategories ? doc : { ...doc, functionalCategories };
};

/** Changes one field of a data dictionary, or returns the SAME document when the field is not there (see `changeById`). */
export const changeConceptField = (
  doc: RequirementsDocument,
  categoryId: string,
  groupKey: string,
  fieldId: string,
  updates: Partial<ConceptField>
): RequirementsDocument => {
  const functionalCategories = changeById(doc.functionalCategories, categoryId, category => {
    const fields = category.conceptFields?.[groupKey] || [];
    const changed = changeById(fields, fieldId, field => ({ ...field, ...withoutOldSample(field, updates), ...updates }));
    return changed === fields ? category : { ...category, conceptFields: { ...category.conceptFields, [groupKey]: changed } };
  });
  return functionalCategories === doc.functionalCategories ? doc : { ...doc, functionalCategories };
};

/**
 * There is no category "type" flag in the model, so a report subsection is
 * detected by its name (accent-tolerant, as students rename it freely).
 */
export const isReportCategory = (categoryName: string): boolean => {
  const lower = (categoryName || '').toLowerCase();
  return lower.includes('relatór') || lower.includes('relator');
};

/**
 * Stable identity for a report requirement. It is the key of its own entry in
 * `conceptFields` / `conceptPrototypes`, so renaming the report never orphans
 * its field dictionary.
 */
export const createReportKey = (): string =>
  `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

export interface ConceptGroup {
  /** Key into `category.conceptFields` / `category.conceptPrototypes`. */
  key: string;
  /** Heading rendered in the UI and in the exported document. */
  title: string;
  /** True when the group is a single report requirement owning its dictionary. */
  isOwnReport: boolean;
  requirements: FunctionalRequirement[];
}

/**
 * Grouping key of a requirement inside its category.
 *
 * `reportKey` wins when present: report requirements created from now on get one
 * and therefore become a subsection of their own (2.3.1, 2.3.2, ...). Legacy
 * requirements have no `reportKey` and keep grouping by `subConcept`, so the
 * projects students already built (including one category per report) render
 * exactly as before.
 */
export const getConceptGroupKey = (req: FunctionalRequirement): string =>
  req.reportKey?.trim() || req.subConcept?.trim() || 'Geral';

/**
 * Adds a requirement at the end of its subsubsection, and not of the category: the document is numbered in the
 * order of the list, and a requirement of 2.2.1 numbered after those of 2.2.7 would be out of sequence.
 */
export const placeInConceptGroup = (list: FunctionalRequirement[], added: FunctionalRequirement): FunctionalRequirement[] => {
  const key = getConceptGroupKey(added);
  const last = list.map(getConceptGroupKey).lastIndexOf(key);
  return last < 0 ? [...list, added] : [...list.slice(0, last + 1), added, ...list.slice(last + 1)];
};

/**
 * The requirement an editor opened, in the document of now. A number changes when a colleague inserts or deletes a
 * requirement above it, so the number alone may already belong to another one. Undefined when it was deleted.
 */
export const findRequirementAgain = (doc: RequirementsDocument, opened: FunctionalRequirement): FunctionalRequirement | undefined => {
  const all = (doc.functionalCategories || []).flatMap(category => category.requirements || []);
  return (
    all.find(req => req.id === opened.id && req.name === opened.name) ??
    all.find(req => !!opened.name && req.name === opened.name) ??
    all.find(req => req.id === opened.id && !!opened.purpose && req.purpose === opened.purpose)
  );
};

/** Cut from this version with the client, or back in it. See `FunctionalRequirement.postponed`. */
export const postponeRequirements = (doc: RequirementsDocument, ids: string[], postponed = true): RequirementsDocument => ({
  ...doc,
  functionalCategories: doc.functionalCategories.map(category => ({
    ...category,
    requirements: category.requirements.map(req => (ids.includes(req.id) ? { ...req, postponed: postponed || undefined } : req))
  }))
});

/** The document gives the number (`renumberRequirements`), so a new requirement has none yet. */
export const UNNUMBERED = 'RF_TEMP';

/**
 * Saves the fields that were edited in a requirement, or adds a new one when none was opened. Undefined when a
 * colleague deleted the requirement, or its category, while it was being edited.
 */
export const saveRequirement = (
  doc: RequirementsDocument,
  categoryId: string,
  opened: FunctionalRequirement | null,
  edited: FunctionalRequirement
): RequirementsDocument | undefined => {
  const current = opened ? findRequirementAgain(doc, opened) : undefined;
  const home = doc.functionalCategories.find(category => (opened ? category.requirements.some(req => req === current) : category.id === categoryId));
  if (!home) return undefined;
  const saved = opened && current ? mergeEdited(opened, edited, current) : { ...edited, id: UNNUMBERED };
  const isInPlace = !!current && getConceptGroupKey(current) === getConceptGroupKey(saved);
  const requirements = isInPlace
    ? home.requirements.map(req => (req === current ? saved : req))
    : placeInConceptGroup(home.requirements.filter(req => req !== current), saved);
  return { ...doc, functionalCategories: doc.functionalCategories.map(category => (category === home ? { ...home, requirements } : category)) };
};

/** Groups a category's requirements into subsubsections, preserving row order. */
export const groupRequirementsByConcept = (
  category: FunctionalRequirementCategory
): ConceptGroup[] => {
  const groups: ConceptGroup[] = [];
  const indexByKey: Record<string, number> = {};

  (category.requirements || []).forEach(req => {
    const key = getConceptGroupKey(req);
    const existingIndex = indexByKey[key];

    if (existingIndex !== undefined) {
      groups[existingIndex].requirements.push(req);
      return;
    }

    const isOwnReport = !!req.reportKey?.trim();
    indexByKey[key] = groups.length;
    groups.push({
      key,
      // A self-titled report follows the requirement name as it is edited;
      // legacy groups are titled by the concept name used as key.
      title: isOwnReport ? (req.name?.trim() || 'Relatório') : key,
      isOwnReport,
      requirements: [req]
    });
  });

  return groups;
};

/**
 * "Descrição do Cliente" is a read-only mirror of the project record, as shown
 * in Section 1 of the screen. `requirementsDoc.clientDescription` is only a
 * fallback for documents written before the field became read-only.
 * Returns null when nothing was filled in, letting each caller pick its own
 * placeholder (an instruction on screen, a neutral label in the export).
 */
export const resolveClientDescription = (project: Project): string | null => {
  const fromProject = project.client?.trim();
  if (fromProject) return fromProject;
  return project.requirementsDoc?.clientDescription?.trim() || null;
};

/** Same contract as `resolveClientDescription`, for the system users (actors). */
export const resolveUserDescription = (project: Project): string | null => {
  const team = (project.team || []).map(user => user.trim()).filter(Boolean);
  if (team.length > 0) return team.join(', ');
  return project.requirementsDoc?.userDescription?.trim() || null;
};
