import React, { useState, useEffect } from 'react';
import { useProject } from '../../context/ProjectContext';
import type {
  FunctionalRequirementCategory,
  FunctionalRequirement,
  RequirementsDocument,
  SupplementaryRequirement,
  RNFCategory,
  ConceptField,
  DomainConcept,
  DomainConceptCategory
} from '../../types/project';
import {
  FileText,
  Plus,
  Trash2,
  Edit2,
  Check,
  ChevronDown,
  ChevronRight,
  User,
  Tag,
  BookOpen,
  FolderPlus,
  Sparkles,
  ShieldAlert,
  Edit3,
  Layers,
  FileImage,
  ClipboardPaste,
  FolderTree,
  Table,
  Code,
  Copy,
  Eye,
  Network
} from 'lucide-react';
import { AddNamesForm } from '../common/AddNamesForm';
import { BufferedTextArea, BufferedTextInput } from '../common/BufferedTextInput';
import { ClassPlanDialog } from '../common/ClassPlanDialog';
import { FieldTableDialog } from '../common/FieldTableDialog';
import { IssueList } from '../common/IssueList';
import { LinkPicker } from '../common/LinkPicker';
import { QuickRule, type RuleText } from '../common/RuleFields';
import { ConceptPlanDialog } from '../common/ConceptPlanDialog';
import { RequirementPicker } from '../common/RequirementPicker';
import { RulePicker } from '../common/RulePicker';
import { BusinessRulesCard } from './BusinessRulesCard';
import {
  addBusinessRule,
  findSupplementaryIssues,
  linkedRequirementIds,
  nextRuleId,
  nextSupplementaryId,
  notesToRules,
  removeSupplementary,
  requirementsWith,
  saveSupplementary,
  type LinkChange
} from '../../utils/businessRules';
import { FIELD_TYPES } from '../../utils/fieldTable';
import { splitNames } from '../../utils/nameList';
import {
  addConceptFields,
  changeConceptField,
  createReportKey,
  groupRequirementsByConcept,
  inputTypeOf,
  isReportCategory,
  placeInConceptGroup,
  reportTotal,
  resolveClientDescription,
  resolveUserDescription,
  saveRequirement,
  UNNUMBERED
} from '../../utils/requirementsUtils';
import {
  CONCEPT_OPERATIONS,
  conceptCategoryOf,
  conceptsWithoutRequirements,
  generateConceptRequirements,
  isOutOfNumber,
  keepsNumbers,
  newConceptRequirements,
  nextRequirementId
} from '../../utils/requirementPlan';

const EMPTY_CLIENT_HINT =
  'Nenhum cliente ou organização foi informado no cadastro do projeto. Para preencher esta informação, acesse o "Gerenciador de Projetos" e clique em "Editar Projeto".';
const EMPTY_USERS_HINT =
  'Nenhum usuário ou ator foi informado no cadastro do projeto. Para preencher esta informação, acesse o "Gerenciador de Projetos" e clique em "Editar Projeto" no campo "Usuários do Sistema".';

const ACTOR_SEPARATOR = ' / ';

/**
 * Actors are stored as a single ' / '-separated string (ex: "Gerente / Funcionário").
 * The suggestion buttons append to that list instead of replacing it, so several
 * users can be stacked into "Ator Principal"; clicking an actor already in the
 * list removes it, making the buttons behave as toggles.
 */
const toggleActor = (current: string, user: string): string => {
  const actors = (current || '')
    .split('/')
    .map(a => a.trim())
    .filter(Boolean);

  const index = actors.findIndex(a => a.toLowerCase() === user.trim().toLowerCase());
  if (index >= 0) {
    actors.splice(index, 1);
  } else {
    actors.push(user.trim());
  }
  return actors.join(ACTOR_SEPARATOR);
};

const hasActor = (current: string, user: string): boolean =>
  (current || '')
    .split('/')
    .map(a => a.trim().toLowerCase())
    .includes(user.trim().toLowerCase());

const CONCEPT_KINDS: { kind: DomainConceptCategory; label: string; hint: string }[] = [
  { kind: 'Cadastro', label: 'Cadastro', hint: 'algo que o sistema guarda, como Aluno' },
  { kind: 'Processo', label: 'Processo', hint: 'algo que acontece, como Empréstimo' }
];

interface RequirementLink {
  id: string;
  text: string;
  badge: string;
}

/** The rules and the non-functional requirements a requirement points to, for its line in the table. */
const requirementLinks = (doc: RequirementsDocument, req: FunctionalRequirement): RequirementLink[] => [
  ...(req.businessRuleIds || []).map(id => ({
    id,
    text: doc.businessRules?.find(rule => rule.id === id)?.statement || 'Não está nas Regras de Negócio',
    badge: 'badge-warning'
  })),
  ...(req.supplementaryIds || []).map(id => ({
    id,
    text: doc.supplementaryRequirements.find(rnf => rnf.id === id)?.name || 'Não está nos Requisitos Não Funcionais',
    badge: 'badge-danger'
  }))
];

const batchButtonLabel = (categoryName: string): string =>
  conceptCategoryOf(categoryName) === 'Processo' ? '+ Gerar Requisitos' : '+ Gerar CRUD';

export const RequirementsView: React.FC = () => {
  const { activeProject, updateRequirementsDoc } = useProject();

  // Dictionary that is receiving a pasted table
  const [pastingFields, setPastingFields] = useState<{ categoryId: string; groupKey: string } | null>(null);
  if (!activeProject) return null;

  const doc = activeProject.requirementsDoc;

  // Category Accordion Collapse States
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    'cat-01': true,
    'cat-02': true,
    'cat-03': true,
    'cat-04': true
  });

  // Category Renaming State
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // New Category Input
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategoryInput, setShowAddCategoryInput] = useState(false);

  // Single Requirement Edit Modal
  // `opened` is the item as it was when the editor opened, and null for a new one: only what changed since then is saved
  const [editingRF, setEditingRF] = useState<{ categoryId: string; opened: FunctionalRequirement | null; req: FunctionalRequirement } | null>(null);
  const [ruleDraft, setRuleDraft] = useState<RuleText | null>(null);
  const [editingRNF, setEditingRNF] = useState<{ opened: SupplementaryRequirement | null; rnf: SupplementaryRequirement; links: LinkChange[] } | null>(null);
  // Concept whose fields are being taken to the class diagram
  const [classPlanConcept, setClassPlanConcept] = useState<string | null>(null);

  // Batch CRUD Concept Generator Modal State
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [isConceptPlanOpen, setIsConceptPlanOpen] = useState(false);
  const [batchCategoryId, setBatchCategoryId] = useState(doc.functionalCategories[0]?.id || 'cat-01');
  const [batchConceptName, setBatchConceptName] = useState('');
  const [batchActor, setBatchActor] = useState('');
  const [batchKind, setBatchKind] = useState<DomainConceptCategory>('Cadastro');
  const [batchVerbs, setBatchVerbs] = useState<string[]>([]);

  // Concept Fields Table & HTML Prototype Toggle States
  const [expandedConceptFields, setExpandedConceptFields] = useState<Record<string, boolean>>({});
  const [expandedHTMLPrototypes, setExpandedHTMLPrototypes] = useState<Record<string, boolean>>({});
  const [activeProtoTab, setActiveProtoTab] = useState<Record<string, 'preview' | 'code'>>({});

  const isDomainConcept = (name: string): boolean =>
    (activeProject.domainConcepts || []).some(concept => concept.name.trim().toLowerCase() === name.trim().toLowerCase());

  const linksOf = (req: FunctionalRequirement) => requirementLinks(doc, req);

  const toggleConceptFields = (key: string) => {
    setExpandedConceptFields(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleHTMLPrototype = (key: string) => {
    setExpandedHTMLPrototypes(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // `groupKey` addresses the dictionary entry: the concept name for regular
  // subsubsections, the `reportKey` for reports that own their subsection.
  const handleAddFields = (catId: string, groupKey: string, names?: string[]) =>
    updateRequirementsDoc(current => addConceptFields(current, catId, groupKey, names));

  const handleAddSampleReportFields = (catId: string, groupKey: string) => {
    if (!doc) return;
    const sampleFields: ConceptField[] = [
      { id: `fld_${Date.now()}_1`, name: 'Aluno', type: 'text', required: false, readOnly: false, reportUsage: 'filter' },
      { id: `fld_${Date.now()}_2`, name: 'Período', type: 'text', required: false, readOnly: false, reportUsage: 'filter' },
      { id: `fld_${Date.now()}_4`, name: 'Aluno', type: 'text', required: true, readOnly: true, reportUsage: 'column' },
      { id: `fld_${Date.now()}_5`, name: 'Empréstimos', type: 'number', required: true, readOnly: true, reportUsage: 'column' },
      { id: `fld_${Date.now()}_6`, name: 'Total Geral', type: 'number', required: true, readOnly: true, reportUsage: 'totalization', options: '42' }
    ];

    const updatedCategories = doc.functionalCategories.map(cat => {
      if (cat.id !== catId) return cat;
      const conceptFieldsMap = { ...(cat.conceptFields || {}) };
      conceptFieldsMap[groupKey] = sampleFields;
      return { ...cat, conceptFields: conceptFieldsMap };
    });

    updateRequirementsDoc({ ...doc, functionalCategories: updatedCategories });
  };

  const handleUpdateConceptField = (catId: string, groupKey: string, fieldId: string, updates: Partial<ConceptField>) => {
    updateRequirementsDoc(current => changeConceptField(current, catId, groupKey, fieldId, updates));
  };

  const handleDeleteConceptField = (catId: string, groupKey: string, fieldId: string) => {
    if (!doc) return;
    const updatedCategories = doc.functionalCategories.map(cat => {
      if (cat.id !== catId) return cat;
      const fields = cat.conceptFields?.[groupKey] || [];
      const updatedFields = fields.filter(f => f.id !== fieldId);
      return {
        ...cat,
        conceptFields: { ...(cat.conceptFields || {}), [groupKey]: updatedFields }
      };
    });

    updateRequirementsDoc({ ...doc, functionalCategories: updatedCategories });
  };

  const generateHTMLFormPrototype = (conceptName: string, fields: ConceptField[], isReport: boolean = false): string => {
    if (fields.length === 0) {
      return `<div style="padding: 1rem; color: #64748b;">Nenhum campo cadastrado no dicionário. Clique em <strong>"+ Adicionar Campo"</strong> para montar ${isReport ? 'o relatório' : 'o formulário'}.</div>`;
    }

    if (isReport) {
      const filterFields = fields.filter(f => f.reportUsage === 'filter');
      const columnFields = fields.filter(f => !f.reportUsage || f.reportUsage === 'column');
      const totalFields = fields.filter(f => f.reportUsage === 'totalization');

      const filterSectionHTML = filterFields.length > 0 ? `
  <div style="background: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
    <h4 style="margin: 0 0 12px 0; font-size: 13.5px; color: #475569; font-weight: 700; display: flex; align-items: center; gap: 6px;">
      🔍 Filtros de Pesquisa / Seleção
    </h4>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 12px;">
${filterFields.map(f => {
        const nameLower = f.name.toLowerCase();
        let defaultVal = '';
        if (f.type === 'date') {
          if (nameLower.includes('início') || nameLower.includes('inicio')) defaultVal = '2026-01-01';
          else if (nameLower.includes('término') || nameLower.includes('termino') || nameLower.includes('fim')) defaultVal = '2026-12-31';
          else defaultVal = '2026-01-01';
        }
        return `  <div style="display: flex; flex-direction: column; gap: 4px;">
    <label style="font-weight: 600; font-size: 12.5px; color: #475569;">Filtro: ${f.name}</label>
    <input type="${inputTypeOf(f.type)}" value="${defaultVal}" placeholder="Informe ${f.name}..." style="padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13px;" />
  </div>`;
      }).join('\n')}
    </div>
    <div style="display: flex; justify-content: flex-end;">
      <button type="button" style="background: #8b5cf6; color: #ffffff; padding: 7px 16px; border-radius: 6px; border: none; font-size: 13px; font-weight: 600; cursor: pointer;">Gerar Relatório</button>
    </div>
  </div>` : '';

      const displayCols = columnFields.length > 0 ? columnFields : fields;
      const headersHTML = displayCols.map(f =>
        `<th style="padding: 10px 12px; text-align: left; font-size: 13px; color: #334155; border-bottom: 2px solid #cbd5e1; background: #f8fafc;">${f.name}</th>`
      ).join('\n        ');

      const sampleRowsHTML = [0, 1, 2].map(rowIdx => {
        const rowNum = rowIdx + 1;
        const cols = displayCols.map(f => {
          let val = '';
          if (f.options && f.options.trim() !== '') {
            const parts = f.options.split(',').map(s => s.trim());
            val = parts[rowIdx] !== undefined && parts[rowIdx] !== '' ? parts[rowIdx] : `#Item ${rowNum}`;
          } else {
            val = `#Item ${rowNum}`;
          }
          return `<td style="padding: 10px 12px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #1e293b;">${val}</td>`;
        }).join('\n        ');
        return `      <tr>\n        ${cols}\n      </tr>`;
      }).join('\n');

      const totalsHTML = totalFields.length > 0 ? totalFields.map(f => {
        return `  <div style="background: #f3e8ff; border: 1px solid #d8b4fe; padding: 10px 16px; border-radius: 8px; display: flex; align-items: center; justify-content: space-between;">
    <span style="font-size: 13px; font-weight: 600; color: #6b21a8;">${f.name}:</span>
    <strong style="font-size: 16px; color: #7c3aed;">${reportTotal(f)}</strong>
  </div>`;
      }).join('\n') : '';

      return `<div class="case-report-prototype" style="background: #ffffff; padding: 24px; border-radius: 10px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.04); font-family: system-ui, -apple-system, sans-serif;">
  <div style="border-bottom: 2px solid #8b5cf6; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
    <div>
      <h3 style="margin: 0; color: #0f172a; font-size: 18px; font-weight: 700;">Relatório: ${conceptName}</h3>
      <span style="font-size: 12px; color: #64748b;">Especificação Visual de Filtros, Colunas e Totalizações</span>
    </div>
    <span style="font-size: 12px; background: #f3e8ff; color: #7c3aed; padding: 4px 10px; border-radius: 4px; font-weight: 700;">Protótipo de Relatório</span>
  </div>

  ${filterSectionHTML}

  <div style="margin-bottom: 20px; overflow-x: auto;">
    <h4 style="margin: 0 0 10px 0; font-size: 13.5px; color: #475569; font-weight: 700; display: flex; align-items: center; gap: 6px;">
      📋 Colunas de Exibição no Relatório
    </h4>
    <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0;">
      <thead>
        <tr>
        ${headersHTML}
        </tr>
      </thead>
      <tbody>
${sampleRowsHTML}
      </tbody>
    </table>
  </div>

  ${totalFields.length > 0 ? `<div>
    <h4 style="margin: 0 0 10px 0; font-size: 13.5px; color: #475569; font-weight: 700; display: flex; align-items: center; gap: 6px;">
      📊 Totalizações & Sumários
    </h4>
    <div style="display: flex; flex-direction: column; gap: 8px;">
${totalsHTML}
    </div>
  </div>` : ''}
</div>`;
    }

    const fieldsHTML = fields.map(f => {
      const reqBadge = f.required ? `<span style="color: #ef4444; font-weight: bold;"> *</span>` : '';
      const reqAttr = f.required ? 'required' : '';
      const readOnlyAttr = f.readOnly ? 'readonly disabled' : '';

      let inputElement = '';
      if (f.type === 'select' || f.type === 'select-filter') {
        const isFilterOnly = f.type === 'select-filter';
        const opts = (f.options || 'Opção 1, Opção 2')
          .split(/[,;\n]/)
          .map(o => o.trim())
          .filter(Boolean)
          .map(o => `<option value="${o}">${o}</option>`)
          .join('\n          ');
        inputElement = `<select name="${f.name.toLowerCase().replace(/\s+/g, '_')}" ${reqAttr} ${readOnlyAttr} style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid ${isFilterOnly ? '#7dd3fc' : '#cbd5e1'}; font-size: 14px; background: ${isFilterOnly ? '#f0f9ff' : '#fff'}; font-weight: ${isFilterOnly ? '500' : 'normal'};">
          <option value="">-- Selecione ${f.name}${isFilterOnly ? ' (Filtro)' : ''} --</option>
          ${opts}
        </select>`;
      } else if (f.type === 'multi-select') {
        const rawOptions = f.options || '';
        const parsedItems = rawOptions
          .split(/[,;\n]/)
          .map(s => s.trim())
          .filter(Boolean);

        const optsHTML = parsedItems.length > 0
          ? parsedItems.map(o => `<option value="${o}">${o}</option>`).join('\n          ')
          : `<option value="">Opção 1</option>`;

        const listItemsHTML = parsedItems.length > 0
          ? parsedItems.map(item => `<div>${item}</div>`).join('\n            ')
          : `<div style="color: #94a3b8; font-style: italic;">(Nenhum item adicionado à lista)</div>`;

        inputElement = `<div style="border: 1px solid #cbd5e1; padding: 12px; border-radius: 8px; background: #f8fafc; display: flex; flex-direction: column; gap: 10px; width: 100%; box-sizing: border-box;">
          <div style="display: flex; gap: 8px; align-items: center; width: 100%; box-sizing: border-box;">
            <select style="flex: 1; min-width: 0; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13.5px; background: #fff; box-sizing: border-box;">
              <option value="">Selecione ${f.name}...</option>
              ${optsHTML}
            </select>
            <button type="button" title="Adicionar" style="width: 32px; height: 32px; min-width: 32px; flex-shrink: 0; border-radius: 50%; border: 2px solid #0f172a; background: #ffffff; font-size: 18px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; line-height: 1; color: #0f172a;">+</button>
          </div>
          <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; background: #ffffff; min-height: 54px; font-size: 13px; color: #334155; line-height: 1.6; width: 100%; box-sizing: border-box;">
            ${listItemsHTML}
          </div>
        </div>`;
      } else if (f.type === 'multi-select-detail') {
        const rawOptions = f.options || '';
        const rawPairs = rawOptions
          .split(/[;\n]/)
          .map(s => s.trim())
          .filter(Boolean);

        const selectOptionsList: string[] = [];
        const listDisplayItems: string[] = [];

        if (rawPairs.length > 0) {
          rawPairs.forEach(pair => {
            const parts = pair.split(',').map(p => p.trim());
            if (parts.length >= 2) {
              if (!selectOptionsList.includes(parts[0])) selectOptionsList.push(parts[0]);
              listDisplayItems.push(`${parts[0]}, ${parts.slice(1).join(', ')}`);
            } else {
              if (!selectOptionsList.includes(pair)) selectOptionsList.push(pair);
              listDisplayItems.push(pair);
            }
          });
        }

        const optsHTML = selectOptionsList.length > 0
          ? selectOptionsList.map(o => `<option value="${o}">${o}</option>`).join('\n          ')
          : `<option value="">Opção 1</option>`;

        const listItemsHTML = listDisplayItems.length > 0
          ? listDisplayItems.map(item => `<div>${item}</div>`).join('\n            ')
          : `<div style="color: #94a3b8; font-style: italic;">(Nenhum item adicionado à lista)</div>`;

        inputElement = `<div style="border: 1px solid #cbd5e1; padding: 12px; border-radius: 8px; background: #f8fafc; display: flex; flex-direction: column; gap: 10px; width: 100%; box-sizing: border-box;">
          <div style="display: flex; gap: 8px; align-items: center; width: 100%; box-sizing: border-box; flex-wrap: wrap;">
            <select style="flex: 1 1 160px; min-width: 130px; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13.5px; background: #fff; box-sizing: border-box;">
              <option value="">Selecione ${f.name}...</option>
              ${optsHTML}
            </select>
            <input type="text" placeholder="Texto adicional" style="flex: 1 1 140px; min-width: 120px; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13.5px; background: #fff; box-sizing: border-box;" />
            <button type="button" title="Adicionar" style="width: 32px; height: 32px; min-width: 32px; flex-shrink: 0; border-radius: 50%; border: 2px solid #0f172a; background: #ffffff; font-size: 18px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; line-height: 1; color: #0f172a;">+</button>
          </div>
          <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; background: #ffffff; min-height: 54px; font-size: 13px; color: #334155; line-height: 1.6; width: 100%; box-sizing: border-box;">
            ${listItemsHTML}
          </div>
        </div>`;
      } else if (f.type === 'image') {
        inputElement = `<div style="border: 2px dashed #cbd5e1; padding: 16px; border-radius: 8px; text-align: center; background: #f8fafc; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: 100%; box-sizing: border-box;">
          <div style="font-size: 32px; color: #475569;">📷</div>
          <span style="font-size: 13px; font-weight: 600; color: #475569;">Upload de Imagem (${f.name})</span>
          <span style="font-size: 11px; color: #94a3b8;">Clique para selecionar arquivo de foto/imagem</span>
        </div>`;
      } else if (f.type === 'textarea') {
        inputElement = `<textarea name="${f.name.toLowerCase().replace(/\s+/g, '_')}" rows="3" ${reqAttr} ${readOnlyAttr} placeholder="Digite ${f.name}..." style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 14px; font-family: inherit; box-sizing: border-box;"></textarea>`;
      } else if (f.type === 'boolean') {
        inputElement = `<label style="display: flex; align-items: center; gap: 8px; font-size: 14px; cursor: pointer;">
          <input type="checkbox" name="${f.name.toLowerCase().replace(/\s+/g, '_')}" ${readOnlyAttr} style="width: 16px; height: 16px;" />
          <span>Confirmar / Ativar ${f.name}</span>
        </label>`;
      } else {
        inputElement = `<input type="${inputTypeOf(f.type)}" name="${f.name.toLowerCase().replace(/\s+/g, '_')}" ${reqAttr} ${readOnlyAttr} placeholder="Informe ${f.name}" style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 14px; box-sizing: border-box;" />`;
      }

      const isFullWidth = f.type === 'multi-select' || f.type === 'multi-select-detail' || f.type === 'textarea' || f.type === 'image';
      const gridColStyle = isFullWidth ? 'grid-column: 1 / -1;' : '';

      return `  <div style="display: flex; flex-direction: column; gap: 6px; ${gridColStyle}">
    <label style="font-weight: 600; font-size: 13.5px; color: #334155;">
      ${f.name}${reqBadge} ${f.readOnly ? '<span style="font-size:11px; color:#94a3b8; font-weight:normal;">(Somente Leitura)</span>' : ''}
    </label>
    ${inputElement}
  </div>`;
    }).join('\n\n');

    const formTitle = (conceptName === 'Entrar no Sistema' || conceptName === 'Autenticação')
      ? 'Entrar no Sistema'
      : `Formulário: Cadastro de ${conceptName}`;

    const submitBtnText = (conceptName === 'Entrar no Sistema' || conceptName === 'Autenticação')
      ? 'Entrar'
      : `Salvar ${conceptName}`;

    return `<form class="case-form-prototype" style="background: #ffffff; padding: 24px; border-radius: 10px; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.04); font-family: system-ui, -apple-system, sans-serif;">
  <div style="border-bottom: 2px solid #3b82f6; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
    <h3 style="margin: 0; color: #0f172a; font-size: 18px; font-weight: 700;">${formTitle}</h3>
    <span style="font-size: 12px; background: #eff6ff; color: #1d4ed8; padding: 3px 8px; border-radius: 4px; font-weight: 600;">Protótipo HTML</span>
  </div>

  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
${fieldsHTML}
  </div>

  <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f1f5f9; display: flex; gap: 12px; justify-content: flex-end;">
    <button type="button" style="background: #f1f5f9; color: #475569; padding: 9px 18px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 14px; font-weight: 600; cursor: pointer;">Cancelar</button>
    <button type="submit" style="background: #3b82f6; color: #ffffff; padding: 9px 20px; border-radius: 6px; border: none; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 2px 4px rgba(59,130,246,0.3);">${submitBtnText}</button>
  </div>
</form>`;
  };

  const toggleCategory = (id: string) => {
    setOpenCategories(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Add Category (Subseção)
  const handleAddCategory = () => {
    const names = splitNames(newCategoryName);
    if (names.length === 0) return;
    const added = names.map((name, index): FunctionalRequirementCategory => ({
      id: `cat-${Date.now()}-${index}`,
      name,
      description: 'Subseção de requisitos funcionais',
      requirements: []
    }));
    updateRequirementsDoc(current => ({ ...current, functionalCategories: [...current.functionalCategories, ...added] }));
    setNewCategoryName('');
    setShowAddCategoryInput(false);
  };

  // Rename Category
  const handleSaveCategoryName = (catId: string) => {
    if (!editingCategoryName.trim()) return;
    const updatedCategories = doc.functionalCategories.map(cat =>
      cat.id === catId ? { ...cat, name: editingCategoryName.trim() } : cat
    );
    updateRequirementsDoc({ ...doc, functionalCategories: updatedCategories });
    setEditingCategoryId(null);
  };

  // Delete Category
  const handleDeleteCategory = (catId: string) => {
    if (confirm('Deseja excluir esta subseção e todos os seus requisitos?')) {
      updateRequirementsDoc({
        ...doc,
        functionalCategories: doc.functionalCategories.filter(c => c.id !== catId)
      });
    }
  };

  // A document from before the automatic numbering, or imported, may be out of sequence. Saving it numbers it.
  const isWrongNumbered = isOutOfNumber(activeProject);
  useEffect(() => {
    if (isWrongNumbered) updateRequirementsDoc(current => ({ ...current }));
  }, [isWrongNumbered]);

  // Default actor of the generated requirements: the first user registered in the project
  const defaultActor = activeProject.team?.[0]?.trim() || '';

  const chooseBatchCategory = (categoryId: string) => {
    setBatchCategoryId(categoryId);
    const category = doc.functionalCategories.find(c => c.id === categoryId);
    chooseBatchKind(conceptCategoryOf(category?.name || '') ?? 'Cadastro');
  };

  const chooseBatchKind = (kind: DomainConceptCategory) => {
    setBatchKind(kind);
    setBatchVerbs(CONCEPT_OPERATIONS[kind].map(operation => operation.verb));
  };

  const openBatchModal = (categoryId: string | undefined = doc.functionalCategories[0]?.id) => {
    chooseBatchCategory(categoryId || '');
    if (!batchActor.trim()) setBatchActor(defaultActor);
    setShowBatchModal(true);
  };

  // Batch Requirement Generation Handler
  const handleGenerateBatchCRUD = () => {
    const concepts = splitNames(batchConceptName);
    if (concepts.length === 0) {
      alert('Informe o nome do conceito, ou de vários separados por vírgula (ex.: Aluno, Obra).');
      return;
    }

    const operations = CONCEPT_OPERATIONS[batchKind].filter(operation => batchVerbs.includes(operation.verb));
    if (operations.length === 0) {
      alert('Marque ao menos uma operação.');
      return;
    }

    // The screen prototype is not attached here: it comes from the concept's field
    // dictionary, through "Gerar Protótipo HTML".
    const generatedReqs = concepts.flatMap(concept => newConceptRequirements(concept, operations, batchActor));

    updateRequirementsDoc({
      ...doc,
      functionalCategories: doc.functionalCategories.map(cat =>
        cat.id === batchCategoryId ? { ...cat, requirements: generatedReqs.reduce(placeInConceptGroup, cat.requirements) } : cat
      )
    });

    // Reset Batch Modal
    setBatchConceptName('');
    setShowBatchModal(false);
  };

  const handleGenerateRequirementsFromDomainConcepts = () => {
    const domainConcepts = activeProject.domainConcepts || [];
    if (domainConcepts.length === 0) {
      alert('Nenhum conceito do domínio cadastrado. Adicione conceitos na opção "Conceitos do Domínio".');
      return;
    }

    if (conceptsWithoutRequirements(doc.functionalCategories, domainConcepts).length === 0) {
      alert('Todos os conceitos já têm requisitos. Para acrescentar uma operação a um deles, use "Criar Conceito em Lote".');
      return;
    }
    setIsConceptPlanOpen(true);
  };

  const handleCreateConceptRequirements = (isWanted: (concept: DomainConcept, verb: string) => boolean) => {
    updateRequirementsDoc(current => ({
      ...current,
      functionalCategories: generateConceptRequirements(current.functionalCategories, activeProject.domainConcepts || [], defaultActor, isWanted).categories
    }));
    setIsConceptPlanOpen(false);
  };

  // Add / Edit Single Functional Requirement
  const openRF = (categoryId: string, opened: FunctionalRequirement | null, req: FunctionalRequirement) => {
    setRuleDraft(null);
    setEditingRF({ categoryId, opened, req });
  };

  const handleSaveRF = () => {
    if (!editingRF) return;
    const { categoryId, opened, req } = editingRF;
    // A rule still being written is saved with the requirement: closing the editor would lose it
    const save = (current: RequirementsDocument): RequirementsDocument | undefined => {
      const statement = ruleDraft?.statement.trim();
      if (!statement) return saveRequirement(current, categoryId, opened, req);
      const businessRuleIds = [...(req.businessRuleIds || []), nextRuleId(current, activeProject)];
      return saveRequirement(addBusinessRule(current, activeProject, { ...ruleDraft, statement }, []), categoryId, opened, { ...req, businessRuleIds });
    };
    if (!save(doc)) {
      alert(
        opened && doc.functionalCategories.some(cat => cat.id === categoryId)
          ? 'Um colega excluiu este requisito enquanto você o editava. Se ele ainda vale, salve outra vez: ele entra como requisito novo.'
          : 'Um colega excluiu a subseção deste requisito enquanto você o editava. Copie o que escreveu e adicione o requisito em outra subseção.'
      );
      setEditingRF({ ...editingRF, opened: null });
      return;
    }
    updateRequirementsDoc(current => save(current) ?? current);
    setEditingRF(null);
  };

  const handleDeleteRF = (categoryId: string, reqId: string) => {
    const name = doc.functionalCategories.flatMap(cat => cat.requirements).find(req => req.id === reqId)?.name;
    if (confirm(`Excluir o requisito ${[reqId, name].filter(Boolean).join(' ')}?`)) {
      const updatedCategories = doc.functionalCategories.map(cat => {
        if (cat.id === categoryId) {
          return {
            ...cat,
            requirements: cat.requirements.filter(r => r.id !== reqId)
          };
        }
        return cat;
      });
      updateRequirementsDoc({
        ...doc,
        functionalCategories: updatedCategories
      });
    }
  };

  /** Links or unlinks a rule or a non-functional requirement in the requirement that is open in the modal. */
  const toggleLink = (key: 'businessRuleIds' | 'supplementaryIds', id: string, isLinked: boolean) =>
    setEditingRF(current => {
      if (!current) return current;
      const others = (current.req[key] || []).filter(other => other !== id);
      return { ...current, req: { ...current.req, [key]: isLinked ? [...others, id].sort() : others } };
    });

  const handleQuickRule = () => {
    if (!ruleDraft?.statement.trim()) return;
    const rule = { ...ruleDraft, statement: ruleDraft.statement.trim() };
    updateRequirementsDoc(current => addBusinessRule(current, activeProject, rule, []));
    toggleLink('businessRuleIds', nextRuleId(doc, activeProject), true);
    setRuleDraft(null);
  };

  /** The old field held rules and non-functional requirements together, and only a person can tell them apart. */
  const handleNotesToRules = () => {
    if (!editingRF?.opened) return;
    const { opened, req } = editingRF;
    const known = new Set((doc.businessRules || []).map(rule => rule.id));
    const created = (notesToRules(doc, opened, activeProject).businessRules || []).map(rule => rule.id).filter(id => !known.has(id));
    updateRequirementsDoc(current => notesToRules(current, opened, activeProject));
    setEditingRF({ ...editingRF, req: { ...req, nonFunctionalNotes: undefined, businessRuleIds: [...(req.businessRuleIds || []), ...created] } });
  };

  // Add / Edit Supplementary Requirement (RNF)
  const changeEditingRNF = (changes: Partial<SupplementaryRequirement>) =>
    setEditingRNF(current => current && { ...current, rnf: { ...current.rnf, ...changes } });

  const handleToggleRNFRequirement = (id: string, isLinked: boolean) => {
    const requirement = doc.functionalCategories.flatMap(category => category.requirements).find(req => req.id === id);
    if (requirement) setEditingRNF(current => current && { ...current, links: [...current.links, { requirement, isLinked }] });
  };

  const handleSaveRNF = () => {
    if (!editingRNF) return;
    const { opened, rnf, links } = editingRNF;
    if (opened && !doc.supplementaryRequirements.some(r => r.id === opened.id)) {
      alert(`Um colega excluiu o ${opened.id} enquanto você o editava. Se ele ainda vale, salve outra vez: ele entra como RNF novo, com outro número.`);
      setEditingRNF({ opened: null, rnf: { ...rnf, id: nextSupplementaryId(doc) }, links });
      return;
    }
    updateRequirementsDoc(current => saveSupplementary(current, opened, rnf, links));
    setEditingRNF(null);
  };

  const handleDeleteRNF = (rnfId: string) => {
    const name = doc.supplementaryRequirements.find(rnf => rnf.id === rnfId)?.name;
    if (confirm(`Excluir o requisito não funcional ${[rnfId, name].filter(Boolean).join(' ')}?`)) {
      updateRequirementsDoc(current => removeSupplementary(current, rnfId));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem', paddingBottom: '3rem' }}>
      {/* Header Banner */}
      <div className="banner-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
            <FileText size={22} color="var(--accent-primary)" />
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
              Documento de Requisitos (IEEE/RUP Standard)
            </h2>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Projeto: <strong>{activeProject.name}</strong> | Especificação com Subseções, Agrupamento por Conceito e Protótipos de Tela.
          </p>
        </div>

        {/* Global Quick Action Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button className="btn btn-generator" onClick={handleGenerateRequirementsFromDomainConcepts}>
            <Sparkles size={16} />
            <span>Gerar Requisitos por Conceitos</span>
          </button>
          <button className="btn btn-primary" onClick={() => openBatchModal()}>
            <Plus size={16} />
            <span>+ Criar Conceito em Lote (CRUD)</span>
          </button>
        </div>
      </div>

      {/* Section 1: Overview & Stakeholders */}
      <div className="card">
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <BookOpen size={18} />
          <span>1. Visão Geral do Produto/Serviço & Partes Interessadas</span>
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label">Visão Geral do Sistema</label>
            <BufferedTextArea
              key={activeProject.id}
              className="form-textarea"
              rows={3}
              value={doc.generalVision || ''}
              onCommit={generalVision => updateRequirementsDoc(current => ({ ...current, generalVision }))}
              placeholder="Descreva aqui os objetivos do sistema..."
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                <label className="form-label" style={{ margin: 0 }}>Descrição do Cliente</label>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>(Somente leitura - Definido no Projeto)</span>
              </div>
              <textarea
                className="form-textarea"
                rows={3}
                readOnly
                style={{ background: 'var(--bg-tertiary)', cursor: 'not-allowed', opacity: 0.95 }}
                value={resolveClientDescription(activeProject) || EMPTY_CLIENT_HINT}
              />
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                <label className="form-label" style={{ margin: 0 }}>Descrição dos Usuários (Atores)</label>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>(Somente leitura - Definido no Projeto)</span>
              </div>
              <textarea
                className="form-textarea"
                rows={3}
                readOnly
                style={{ background: 'var(--bg-tertiary)', cursor: 'not-allowed', opacity: 0.95 }}
                value={resolveUserDescription(activeProject) || EMPTY_USERS_HINT}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Functional Requirements */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Tag size={18} />
            <span>2. Requisitos Funcionais (Cadastros, Processos & Relatórios)</span>
          </h3>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn btn-primary btn-sm" onClick={() => openBatchModal()}>
              <Sparkles size={15} />
              <span>Gerar Conceito CRUD</span>
            </button>

            {!showAddCategoryInput ? (
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAddCategoryInput(true)}>
                <FolderPlus size={15} />
                <span>Nova Subseção</span>
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ width: '290px', padding: '0.3rem 0.5rem' }}
                  placeholder="Uma subseção, ou várias com vírgula"
                  value={newCategoryName}
                  onChange={e => setNewCategoryName(e.target.value)}
                />
                <button className="btn btn-primary btn-sm" onClick={handleAddCategory}>
                  <Check size={15} />
                </button>
                <button className="btn btn-outline btn-sm" onClick={() => setShowAddCategoryInput(false)}>
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {doc.functionalCategories.map((category, catIdx) => {
            const isOpen = openCategories[category.id] ?? true;
            const isEditingName = editingCategoryId === category.id;
            const isReportCat = isReportCategory(category.name);

            // Subsubsections: one per concept, and (for reports created from now
            // on) one per report requirement — see groupRequirementsByConcept.
            const conceptGroups = groupRequirementsByConcept(category);

            return (
              <div
                key={category.id}
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  background: 'var(--bg-secondary)'
                }}
              >
                {/* Category Header Bar (Subseção 2.1, 2.2, 2.3) */}
                <div
                  style={{
                    padding: '0.85rem 1.25rem',
                    background: 'var(--bg-tertiary)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    borderBottom: isOpen ? '1px solid var(--border-color)' : 'none'
                  }}
                  onClick={() => toggleCategory(category.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1 }} onClick={e => isEditingName && e.stopPropagation()}>
                    {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}

                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                      2.{catIdx + 1}
                    </span>

                    {isEditingName ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ padding: '0.2rem 0.5rem', fontWeight: 700, width: '280px' }}
                          value={editingCategoryName}
                          onChange={e => setEditingCategoryName(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && handleSaveCategoryName(category.id)}
                        />
                        <button className="btn btn-primary btn-sm" onClick={() => handleSaveCategoryName(category.id)}>
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>{category.name}</strong>
                        <button
                          className="btn btn-outline btn-sm"
                          style={{ padding: '0.15rem 0.35rem' }}
                          onClick={e => {
                            e.stopPropagation();
                            setEditingCategoryId(category.id);
                            setEditingCategoryName(category.name);
                          }}
                          title="Alterar nome da subseção"
                        >
                          <Edit3 size={13} />
                        </button>
                        <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                          {category.requirements.length} {category.requirements.length === 1 ? 'requisito' : 'requisitos'}
                        </span>
                      </>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }} onClick={e => e.stopPropagation()}>
                    {!isReportCat && (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => openBatchModal(category.id)}
                        title={`Criar em lote: ${CONCEPT_OPERATIONS[conceptCategoryOf(category.name) ?? 'Cadastro'].map(o => o.verb).join(', ')}`}
                      >
                        <Sparkles size={14} color="var(--accent-primary)" />
                        <span>{batchButtonLabel(category.name)}</span>
                      </button>
                    )}

                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        openRF(category.id, null, {
                          id: nextRequirementId(activeProject) ?? UNNUMBERED,
                          name: '',
                          actor: defaultActor,
                          purpose: '',
                          // Each new report owns its subsection (2.3.1, 2.3.2, ...)
                          // and its own field dictionary, keyed by `reportKey`.
                          subConcept: undefined,
                          reportKey: isReportCat ? createReportKey() : undefined,
                          linkedUseCaseIds: []
                        })
                      }
                    >
                      <Plus size={14} />
                      <span>{isReportCat ? 'Adicionar Relatório' : 'Adicionar Requisito'}</span>
                    </button>

                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '0.3rem' }}
                      onClick={() => handleDeleteCategory(category.id)}
                      title="Excluir subseção"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Subsubsections Grouped by Concept */}
                {isOpen && (
                  <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {category.requirements.length === 0 ? (
                      <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                        {isReportCat ? (
                          <span>Nenhum relatório cadastrado nesta subseção. Clique em <strong>"+ Adicionar Relatório"</strong> para especificar um relatório.</span>
                        ) : (
                          <span>Nenhum requisito nesta subseção. Clique em <strong>"{batchButtonLabel(category.name)}"</strong> para cadastrar um conceito.</span>
                        )}
                      </div>
                    ) : (
                      conceptGroups.map((group, conceptIdx) => {
                        // `group.key` addresses the stored data; `group.title` is
                        // what the reader sees (a report follows its RF name).
                        const groupKey = group.key;
                        const conceptName = group.title;
                        const reqs = group.requirements;
                        const wireframeUrl = category.conceptPrototypes?.[groupKey] || reqs.find(r => r.wireframeUrl)?.wireframeUrl;

                        const conceptKey = `${category.id}_${groupKey}`;
                        const conceptFields = category.conceptFields?.[groupKey] || [];
                        const isFieldsOpen = !!expandedConceptFields[conceptKey];
                        const isProtoOpen = !!expandedHTMLPrototypes[conceptKey];
                        const activeTab = activeProtoTab[conceptKey] || 'preview';
                        const generatedHTML = generateHTMLFormPrototype(conceptName, conceptFields, isReportCat);

                        return (
                          <div
                            key={groupKey}
                            style={{
                              border: '1px solid var(--border-color-light)',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--bg-primary)',
                              padding: '1rem'
                            }}
                          >
                            {/* Subsubsubsection Title (2.1.1 Gerente, 2.1.2 Cliente, 2.3.1 Relatório de Vendas) */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FolderTree size={16} color="var(--accent-primary)" />
                                <h4 style={{ fontSize: '1.025rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                                  <span style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', marginRight: '0.45rem' }}>
                                    2.{catIdx + 1}.{conceptIdx + 1}
                                  </span>
                                  {conceptName || (isReportCat ? 'Relatório sem nome' : 'Geral')}
                                </h4>
                                <span className="badge badge-purple" style={{ fontSize: '0.65rem' }}>
                                  {group.isOwnReport ? 'Relatório' : `${reqs.length} ${reqs.length === 1 ? 'requisito' : 'requisitos'}`}
                                </span>
                              </div>

                              {/* Concept Tools & Actions */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <button
                                  className={`btn btn-sm ${isFieldsOpen ? 'btn-primary' : 'btn-outline'}`}
                                  onClick={() => toggleConceptFields(conceptKey)}
                                  title="Editar Tabela de Campos e Dicionário deste Conceito / Relatório"
                                >
                                  <Table size={13} />
                                  <span>Dicionário de Campos ({conceptFields.length})</span>
                                </button>

                                <button
                                  className={`btn btn-sm ${isProtoOpen ? 'btn-primary' : 'btn-secondary'}`}
                                  onClick={() => toggleHTMLPrototype(conceptKey)}
                                  title="Gerar Protótipo Visual Automático"
                                >
                                  <Code size={13} />
                                  <span>{isReportCat ? 'Gerar Protótipo de Relatório' : 'Gerar Protótipo HTML'}</span>
                                </button>

                              </div>
                            </div>

                            {/* Prototype Screen Image Preview Card */}
                            {wireframeUrl && (
                              <div
                                style={{
                                  marginBottom: '1rem',
                                  padding: '0.75rem',
                                  background: 'var(--bg-secondary)',
                                  borderRadius: 'var(--radius-sm)',
                                  border: '1px solid var(--border-color)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '1rem'
                                }}
                              >
                                <div style={{ width: '120px', height: '80px', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--border-color)', background: '#000' }}>
                                  <img src={wireframeUrl} alt={`Protótipo ${conceptName}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                </div>
                                <div style={{ flex: 1 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--accent-primary)', fontWeight: 600, fontSize: '0.85rem' }}>
                                    <FileImage size={15} />
                                    <span>Protótipo de Tela / Interface Vinculada ({conceptName})</span>
                                  </div>
                                  <p style={{ fontSize: '0.775rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                                    Wireframe de referência da interface gráfica do usuário para {conceptName}.
                                  </p>
                                </div>
                              </div>
                            )}

                            {/* Drawer 1: Concept Fields Schema Editor */}
                            {isFieldsOpen && (
                              <div style={{ marginBottom: '1.25rem', padding: '1rem', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--accent-primary)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <Table size={16} color="var(--accent-primary)" />
                                    <h5 style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                                      {isReportCat ? `Dicionário de Campos do Relatório: ${conceptName}` : `Dicionário & Tabela de Campos: ${conceptName}`}
                                    </h5>
                                  </div>
                                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    {isReportCat && conceptFields.length === 0 && (
                                      <button className="btn btn-generator btn-sm" onClick={() => handleAddSampleReportFields(category.id, groupKey)}>
                                        <Sparkles size={13} />
                                        <span>+ Preencher Exemplo de Relatório</span>
                                      </button>
                                    )}
                                    {!isReportCat && conceptFields.length > 0 && isDomainConcept(conceptName) && (
                                      <button
                                        className="btn btn-outline btn-sm"
                                        onClick={() => setClassPlanConcept(conceptName)}
                                        title="Criar a classe do conceito, com estes campos como atributos"
                                      >
                                        <Network size={13} />
                                        <span>Levar para o Diagrama de Classes</span>
                                      </button>
                                    )}
                                    <button
                                      className="btn btn-outline btn-sm"
                                      onClick={() => setPastingFields({ categoryId: category.id, groupKey })}
                                      title="Trazer todos os campos de uma vez, da resposta de uma IA ou de uma planilha"
                                    >
                                      <ClipboardPaste size={13} />
                                      <span>Colar tabela</span>
                                    </button>
                                    {/* In a report the same name may be a filter and a column, so a repeated one is accepted */}
                                    <AddNamesForm
                                      button="Adicionar Campo"
                                      placeholder={isReportCat ? 'Ex.: Aluno, Período' : 'Ex.: Nome, CPF, E-mail'}
                                      label={`Novos campos de ${conceptName}`}
                                      existing={isReportCat ? undefined : conceptFields.map(field => field.name)}
                                      onAdd={names => handleAddFields(category.id, groupKey, names)}
                                      onAddBlank={() => handleAddFields(category.id, groupKey)}
                                      inputStyle={{ width: '230px', padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                                    />
                                  </div>
                                </div>

                                {conceptFields.length === 0 ? (
                                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                    {isReportCat
                                      ? 'Nenhum campo ou especificação definida para este relatório. Clique em "Colar tabela" para trazer todos de uma vez, com ou sem a ajuda de uma IA, ou em "+ Adicionar Campo" para especificar os Filtros, Colunas e Totalizações um a um.'
                                      : 'Nenhum campo definido para este conceito. Clique em "Colar tabela" para trazer todos de uma vez, com ou sem a ajuda de uma IA, ou em "+ Adicionar Campo" para criar um a um.'}
                                  </p>
                                ) : (
                                  <div style={{ overflowX: 'auto' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                                      <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                                          <th style={{ padding: '0.4rem 0.5rem' }}>Nome do Campo</th>
                                          {isReportCat && (
                                            <th style={{ padding: '0.4rem 0.5rem', width: '200px' }}>Função no Relatório</th>
                                          )}
                                          <th style={{ padding: '0.4rem 0.5rem', width: '270px' }}>Tipo de Dado</th>
                                          {!isReportCat && (
                                            <>
                                              <th style={{ padding: '0.4rem 0.5rem', width: '110px', textAlign: 'center' }}>Obrigatório?</th>
                                              <th style={{ padding: '0.4rem 0.5rem', width: '120px', textAlign: 'center' }}>Somente Leitura?</th>
                                            </>
                                          )}
                                          <th style={{ padding: '0.4rem 0.5rem' }}>{isReportCat ? 'Opções / Valores Exibição (vírgula)' : 'Opções (Dropdown)'}</th>
                                          <th style={{ padding: '0.4rem 0.5rem', width: '60px', textAlign: 'center' }}>Ações</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {conceptFields.map(f => (
                                          <tr key={f.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                                            <td style={{ padding: '0.4rem 0.5rem' }}>
                                              {/* Buffered: a collaborator's snapshot must not rewrite the caret */}
                                              <BufferedTextInput
                                                type="text"
                                                className="form-input"
                                                style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                                                value={f.name}
                                                onCommit={name => handleUpdateConceptField(category.id, groupKey, f.id, { name })}
                                              />
                                              {/* It goes to the requirements of the repository. Emptied, the line leaves only when the person leaves it */}
                                              {f.description !== undefined && (
                                                <BufferedTextInput
                                                  type="text"
                                                  className="form-input"
                                                  aria-label={`Observação de ${f.name}`}
                                                  placeholder="Observação"
                                                  style={{ padding: '0.15rem 0.5rem', fontSize: '0.75rem', marginTop: '0.25rem', color: 'var(--text-muted)' }}
                                                  value={f.description}
                                                  onCommit={description => handleUpdateConceptField(category.id, groupKey, f.id, { description })}
                                                  onBlur={e => {
                                                    if (!e.target.value.trim()) handleUpdateConceptField(category.id, groupKey, f.id, { description: undefined });
                                                  }}
                                                />
                                              )}
                                            </td>

                                            {isReportCat && (
                                              <td style={{ padding: '0.4rem 0.5rem' }}>
                                                <select
                                                  className="form-select"
                                                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-primary)' }}
                                                  value={f.reportUsage || 'column'}
                                                  onChange={e => handleUpdateConceptField(category.id, groupKey, f.id, { reportUsage: e.target.value as any })}
                                                >
                                                  <option value="filter">🔍 Filtro de Pesquisa</option>
                                                  <option value="column">📋 Campo de Exibição (Coluna)</option>
                                                  <option value="totalization">📊 Totalização (Sumário)</option>
                                                </select>
                                              </td>
                                            )}

                                            <td style={{ padding: '0.4rem 0.5rem' }}>
                                              <select
                                                className="form-select"
                                                style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                                                value={f.type}
                                                onChange={e => handleUpdateConceptField(category.id, groupKey, f.id, { type: e.target.value as any })}
                                              >
                                                {FIELD_TYPES.map(({ type, label, standard }) => (
                                                  <option key={type} value={type}>{`${label} · ${standard}`}</option>
                                                ))}
                                              </select>
                                            </td>

                                            {!isReportCat && (
                                              <>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                                                  <input
                                                    type="checkbox"
                                                    checked={f.required}
                                                    onChange={e => handleUpdateConceptField(category.id, groupKey, f.id, { required: e.target.checked })}
                                                  />
                                                </td>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                                                  <input
                                                    type="checkbox"
                                                    checked={f.readOnly}
                                                    onChange={e => handleUpdateConceptField(category.id, groupKey, f.id, { readOnly: e.target.checked })}
                                                  />
                                                </td>
                                              </>
                                            )}
                                             <td style={{ padding: '0.4rem 0.5rem' }}>
                                               {(f.type === 'select' || f.type === 'select-filter' || f.type === 'multi-select' || f.type === 'multi-select-detail' || f.reportUsage === 'totalization' || f.reportUsage === 'column') ? (
                                                 <BufferedTextInput
                                                   type="text"
                                                   className="form-input"
                                                   style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                                                   placeholder={
                                                     f.reportUsage === 'totalization'
                                                       ? "Valor Total (ex: R$ 1.500,00)"
                                                       : f.reportUsage === 'column'
                                                       ? "Valores Linha 1, Linha 2, Linha 3 (ex: #Item 1, #Item 2, #Item 3)"
                                                       : "Opção 1, Opção 2..."
                                                   }
                                                   value={f.options || ''}
                                                   onCommit={options => handleUpdateConceptField(category.id, groupKey, f.id, { options })}
                                                 />
                                               ) : (
                                                 <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>-</span>
                                               )}
                                             </td>
                                             <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                                               <button
                                                 className="btn btn-danger btn-sm"
                                                 style={{ padding: '0.2rem' }}
                                                 onClick={() => handleDeleteConceptField(category.id, groupKey, f.id)}
                                               >
                                                 <Trash2 size={13} />
                                               </button>
                                             </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Drawer 2: Live HTML Form Prototype Render */}
                            {isProtoOpen && (
                              <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#0f172a', color: '#f8fafc', borderRadius: 'var(--radius-sm)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', borderBottom: '1px solid #334155', paddingBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <Code size={16} color="#38bdf8" />
                                    <h5 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc' }}>
                                      Protótipo de Formulário HTML ({conceptName})
                                    </h5>
                                  </div>

                                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button
                                      className={`btn btn-sm ${activeTab === 'preview' ? 'btn-primary' : 'btn-outline'}`}
                                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                      onClick={() => setActiveProtoTab(prev => ({ ...prev, [conceptKey]: 'preview' }))}
                                    >
                                      <Eye size={12} />
                                      <span>Visualizar Form</span>
                                    </button>
                                    <button
                                      className={`btn btn-sm ${activeTab === 'code' ? 'btn-primary' : 'btn-outline'}`}
                                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                      onClick={() => setActiveProtoTab(prev => ({ ...prev, [conceptKey]: 'code' }))}
                                    >
                                      <Code size={12} />
                                      <span>Código HTML</span>
                                    </button>
                                    <button
                                      className="btn btn-secondary btn-sm"
                                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                      onClick={() => {
                                        navigator.clipboard.writeText(generatedHTML);
                                        alert('Código HTML do protótipo copiado para a área de transferência!');
                                      }}
                                    >
                                      <Copy size={12} />
                                      <span>Copiar HTML</span>
                                    </button>
                                  </div>
                                </div>

                                {activeTab === 'preview' ? (
                                  <div style={{ padding: '0.5rem', background: '#fff', borderRadius: '6px', overflowX: 'auto', color: '#1e293b' }}>
                                    <div dangerouslySetInnerHTML={{ __html: generatedHTML }} />
                                  </div>
                                ) : (
                                  <pre style={{ margin: 0, padding: '0.75rem', background: '#1e293b', borderRadius: '6px', fontSize: '0.775rem', fontFamily: 'monospace', overflowX: 'auto', color: '#7dd3fc', whiteSpace: 'pre-wrap' }}>
                                    {generatedHTML}
                                  </pre>
                                )}
                              </div>
                            )}

                            {/* Requirements Table for this concept */}
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                                  <th style={{ padding: '0.5rem 0.75rem', width: '90px' }}>ID</th>
                                  <th style={{ padding: '0.5rem 0.75rem' }}>Nome do Requisito</th>
                                  <th style={{ padding: '0.5rem 0.75rem', width: '150px' }}>Ator(es)</th>
                                  <th style={{ padding: '0.5rem 0.75rem' }}>Propósito / Explicação</th>
                                  <th style={{ padding: '0.5rem 0.75rem' }}>Regras e RNF</th>
                                  <th style={{ padding: '0.5rem 0.75rem', width: '80px', textAlign: 'center' }}>Ações</th>
                                </tr>
                              </thead>
                              <tbody>
                                {reqs.map(req => (
                                  <tr key={req.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                                    <td style={{ padding: '0.5rem 0.75rem' }}>
                                      <span className="badge badge-purple" style={{ fontFamily: 'var(--font-mono)' }}>
                                        {req.id}
                                      </span>
                                    </td>
                                    <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>
                                      {req.name}
                                      {req.postponed && <span className="badge badge-warning" style={{ display: 'table', marginTop: '0.3rem' }}>Fica para depois</span>}
                                    </td>
                                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-secondary)' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <User size={13} color="var(--accent-secondary)" />
                                        <span>{req.actor}</span>
                                      </div>
                                    </td>
                                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                                      {req.purpose}
                                    </td>
                                    <td style={{ padding: '0.5rem 0.75rem', color: 'var(--accent-warning)', fontSize: '0.8rem' }}>
                                      {linksOf(req).length > 0 && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                                          {linksOf(req).map(link => (
                                            <span key={link.id} className={`badge ${link.badge}`} style={{ fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }} title={link.text}>
                                              {link.id}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                      {req.nonFunctionalNotes && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: linksOf(req).length > 0 ? '0.35rem' : 0 }}>
                                          <ShieldAlert size={14} style={{ flexShrink: 0 }} />
                                          <span>{req.nonFunctionalNotes}</span>
                                        </div>
                                      )}
                                      {!req.nonFunctionalNotes && linksOf(req).length === 0 && (
                                        <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>-</span>
                                      )}
                                    </td>
                                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                      <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'center' }}>
                                        <button
                                          className="btn btn-outline btn-sm"
                                          style={{ padding: '0.25rem' }}
                                          onClick={() => openRF(category.id, req, req)}
                                          title="Editar Requisito"
                                        >
                                          <Edit2 size={13} />
                                        </button>
                                        <button
                                          className="btn btn-danger btn-sm"
                                          style={{ padding: '0.25rem' }}
                                          onClick={() => handleDeleteRF(category.id, req.id)}
                                          title="Excluir Requisito"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Supplementary / Non-Functional Requirements */}
      <div className="card" id="requisitos-nao-funcionais">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Layers size={18} />
            <span>3. Requisitos Não Funcionais / Suplementares (FURPS+)</span>
          </h3>

          <button
            className="btn btn-primary btn-sm"
            onClick={() =>
              setEditingRNF({
                opened: null,
                rnf: { id: nextSupplementaryId(doc), category: 'Segurança', name: '', description: '' },
                links: []
              })
            }
          >
            <Plus size={14} />
            <span>Adicionar RNF</span>
          </button>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ padding: '0.6rem 0.75rem', width: '90px' }}>ID</th>
              <th style={{ padding: '0.6rem 0.75rem', width: '150px' }}>Categoria</th>
              <th style={{ padding: '0.6rem 0.75rem' }}>Nome do Requisito</th>
              <th style={{ padding: '0.6rem 0.75rem' }}>Especificação / Detalhes</th>
              <th style={{ padding: '0.6rem 0.75rem', width: '190px' }}>Vale para</th>
              <th style={{ padding: '0.6rem 0.75rem', width: '80px', textAlign: 'center' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {doc.supplementaryRequirements.map(rnf => (
              <tr key={rnf.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                <td style={{ padding: '0.6rem 0.75rem' }}>
                  <span className="badge badge-warning" style={{ fontFamily: 'var(--font-mono)' }}>
                    {rnf.id}
                  </span>
                </td>
                <td style={{ padding: '0.6rem 0.75rem' }}>
                  <span className="badge badge-primary">{rnf.category}</span>
                </td>
                <td style={{ padding: '0.6rem 0.75rem', fontWeight: 600 }}>{rnf.name}</td>
                <td style={{ padding: '0.6rem 0.75rem', color: 'var(--text-secondary)' }}>
                  {rnf.description}
                  {rnf.measure && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Como se confere: {rnf.measure}</div>}
                </td>
                <td style={{ padding: '0.6rem 0.75rem' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {rnf.appliesToAll && <span className="badge badge-success">Todo o sistema</span>}
                    {requirementsWith(doc, rnf.id).map(id => (
                      <span key={id} className="badge badge-purple" style={{ fontFamily: 'var(--font-mono)' }}>{id}</span>
                    ))}
                    {!rnf.appliesToAll && requirementsWith(doc, rnf.id).length === 0 && <span style={{ color: 'var(--text-muted)' }}>-</span>}
                  </div>
                </td>
                <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                  <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'center' }}>
                    <button
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.25rem' }}
                      onClick={() => setEditingRNF({ opened: rnf, rnf, links: [] })}
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '0.25rem' }}
                      onClick={() => handleDeleteRNF(rnf.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <IssueList issues={findSupplementaryIssues(doc)} />
      </div>

      {/* Section 4: Business Rules */}
      <BusinessRulesCard project={activeProject} onChange={updateRequirementsDoc} />

      {classPlanConcept !== null && (
        <ClassPlanDialog project={activeProject} concept={classPlanConcept} onClose={() => setClassPlanConcept(null)} />
      )}

      {pastingFields && <FieldTableDialog project={activeProject} {...pastingFields} onClose={() => setPastingFields(null)} />}

      {/* --- MODAL 1: BATCH CRUD CONCEPT GENERATOR --- */}
      {showBatchModal && (
        <div className="modal-overlay" onClick={() => setShowBatchModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '640px' }}>
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles color="var(--accent-primary)" size={20} />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Gerar Requisitos em Lote por Conceito (CRUD)</h3>
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => setShowBatchModal(false)}>✕</button>
            </div>

            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label">Subseção de Requisitos Destino</label>
                <select
                  className="form-select"
                  value={batchCategoryId}
                  onChange={e => chooseBatchCategory(e.target.value)}
                >
                  {doc.functionalCategories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Nome do Conceito / Entidade *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Ex.: Aluno, Obra, Empréstimo"
                    value={batchConceptName}
                    onChange={e => setBatchConceptName(e.target.value)}
                  />
                  <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>Um, ou vários separados por vírgula. Cada um vira uma subsubseção</span>
                </div>

                <div className="form-group">
                  <label className="form-label">Ator Principal</label>
                  <input
                    type="text"
                    list="system-users-datalist"
                    className="form-input"
                    placeholder="Ex: Funcionário, Gerente..."
                    value={batchActor}
                    onChange={e => setBatchActor(e.target.value)}
                  />
                  {(activeProject.team || []).length > 0 && (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>Sugestões:</span>
                      {activeProject.team.map((user, idx) => {
                        const selected = hasActor(batchActor, user);
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={selected ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
                            style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem', height: 'auto' }}
                            onClick={() => setBatchActor(toggleActor(batchActor, user))}
                          >
                            {selected ? '−' : '+'} {user}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ marginBottom: '0.5rem' }}>Tipo do Conceito</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  {CONCEPT_KINDS.map(({ kind, label, hint }) => (
                    <label key={kind} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                      <input
                        type="radio"
                        name="batch-kind"
                        style={{ marginTop: '0.2rem' }}
                        checked={batchKind === kind}
                        onChange={() => chooseBatchKind(kind)}
                      />
                      <span><strong>{label}</strong>: {hint}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ marginBottom: '0.5rem' }}>Operações a Gerar Automaticamente:</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: 'var(--bg-tertiary)', padding: '0.85rem', borderRadius: 'var(--radius-sm)' }}>
                  {CONCEPT_OPERATIONS[batchKind].map(({ verb }) => (
                    <label key={verb} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                      <input
                        type="checkbox"
                        checked={batchVerbs.includes(verb)}
                        onChange={e => setBatchVerbs(e.target.checked ? [...batchVerbs, verb] : batchVerbs.filter(v => v !== verb))}
                      />
                      <span><strong>{verb}</strong> (Ex: {verb} {splitNames(batchConceptName)[0] || (batchKind === 'Processo' ? 'Empréstimo' : 'Aluno')})</span>
                    </label>
                  ))}
                </div>
                {batchKind === 'Processo' && (
                  <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                    Remover um evento é para o que foi cadastrado por engano: o registro sai das listas, e o histórico guarda quem
                    removeu e por quê. Depois de gerar, troque o verbo pelo que se diz no negócio: "Inserir Empréstimo" vira
                    "Emprestar exemplar".
                  </span>
                )}
              </div>

            </div>

            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
              <button className="btn btn-outline" onClick={() => setShowBatchModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleGenerateBatchCRUD}>
                <Sparkles size={16} />
                <span>Gerar Requisitos em Lote</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isConceptPlanOpen && (
        <ConceptPlanDialog
          concepts={conceptsWithoutRequirements(doc.functionalCategories, activeProject.domainConcepts || [])}
          onConfirm={handleCreateConceptRequirements}
          onClose={() => setIsConceptPlanOpen(false)}
        />
      )}

      {/* --- MODAL 2: EDIT SINGLE FUNCTIONAL REQUIREMENT --- */}
      {editingRF && (
        <div className="modal-overlay" onClick={() => setEditingRF(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {editingRF.opened ? 'Editar' : 'Novo'} {editingRF.req.reportKey ? 'Relatório' : 'Requisito Funcional'}
              </h3>
              <button className="btn btn-outline btn-sm" onClick={() => setEditingRF(null)}>✕</button>
            </div>

            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">ID</label>
                  <input
                    type="text"
                    className="form-input"
                    readOnly
                    title={
                      keepsNumbers(activeProject)
                        ? 'O número não muda mais: os casos de uso e as decisões podem citá-lo'
                        : 'A numeração segue a ordem do documento, até o primeiro caso de uso'
                    }
                    style={{ background: 'var(--bg-tertiary)', cursor: 'not-allowed' }}
                    value={editingRF.req.id === UNNUMBERED ? 'ao salvar' : editingRF.req.id}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">
                    {editingRF.req.reportKey ? 'Nome do Relatório *' : 'Nome do Requisito *'}
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={editingRF.req.reportKey ? 'Ex.: Obras mais emprestadas' : 'Ex.: Inserir Aluno'}
                    value={editingRF.req.name}
                    onChange={e => setEditingRF({ ...editingRF, req: { ...editingRF.req, name: e.target.value } })}
                  />
                  {editingRF.req.reportKey && (
                    <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>
                      Este nome titula a subseção própria do relatório e o seu Dicionário de Campos.
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Ator Principal</label>
                  <input
                    type="text"
                    list="system-users-datalist"
                    className="form-input"
                    placeholder="Ex: Funcionário / Gerente"
                    value={editingRF.req.actor}
                    onChange={e => setEditingRF({ ...editingRF, req: { ...editingRF.req, actor: e.target.value } })}
                  />
                  {(activeProject.team || []).length > 0 && (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>Sugestões:</span>
                      {activeProject.team.map((user, idx) => {
                        const selected = hasActor(editingRF.req.actor, user);
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={selected ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
                            style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem', height: 'auto' }}
                            onClick={() => setEditingRF({
                              ...editingRF,
                              req: { ...editingRF.req, actor: toggleActor(editingRF.req.actor, user) }
                            })}
                          >
                            {selected ? '−' : '+'} {user}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {/* Reports own their subsection, titled by the name above, so
                    there is no concept to group them under. */}
                {!editingRF.req.reportKey && (
                  <div className="form-group">
                    <label className="form-label">Conceito / Subsubseção</label>
                    <input
                      type="text"
                      className="form-input"
                      list="requirement-concepts-datalist"
                      placeholder="Ex.: Aluno"
                      value={editingRF.req.subConcept || ''}
                      onChange={e => setEditingRF({ ...editingRF, req: { ...editingRF.req, subConcept: e.target.value } })}
                    />
                    <datalist id="requirement-concepts-datalist">
                      {(activeProject.domainConcepts || []).map(concept => (
                        <option key={concept.id} value={concept.name} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Propósito / Explicação</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  value={editingRF.req.purpose}
                  onChange={e => setEditingRF({ ...editingRF, req: { ...editingRF.req, purpose: e.target.value } })}
                  placeholder="Detalhamento do que a funcionalidade faz..."
                />
              </div>

              <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.875rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editingRF.req.postponed || false}
                  onChange={e => setEditingRF({ ...editingRF, req: { ...editingRF.req, postponed: e.target.checked || undefined } })}
                  style={{ marginTop: '0.2rem' }}
                />
                <span>
                  <strong>Fica para depois.</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Continua no documento, e esta versão sai sem ele: ninguém pede tarefa nem caso de uso.
                  </span>
                </span>
              </label>

              <div className="form-group">
                <label className="form-label">Regras de negócio que ele segue</label>
                <RulePicker
                  rules={doc.businessRules}
                  value={editingRF.req.businessRuleIds || []}
                  onToggle={(id, isLinked) => toggleLink('businessRuleIds', id, isLinked)}
                  emptyText="Nenhuma regra na seção 4 ainda."
                />
                <QuickRule draft={ruleDraft} onChange={setRuleDraft} onAdd={handleQuickRule} />
              </div>

              <div className="form-group">
                <label className="form-label">Requisitos não funcionais que pesam nele</label>
                <LinkPicker
                  groups={[{ options: doc.supplementaryRequirements.map(rnf => ({ id: rnf.id, text: `${rnf.name || rnf.description}${rnf.appliesToAll ? ' (já vale para o sistema todo)' : ''}` })) }]}
                  value={editingRF.req.supplementaryIds || []}
                  onToggle={(id, isLinked) => toggleLink('supplementaryIds', id, isLinked)}
                  emptyText="Nenhum requisito não funcional na seção 3 ainda."
                  unknownTitle="Não está nos Requisitos Não Funcionais"
                  badgeClass="badge-danger"
                />
              </div>

              {editingRF.req.nonFunctionalNotes && (
                <div className="form-group" style={{ padding: '0.85rem', border: '1px solid var(--accent-warning)', borderRadius: 'var(--radius-sm)' }}>
                  <span className="form-label">Texto do campo antigo, que juntava RNF e regra</span>
                  <span style={{ fontSize: '0.85rem', whiteSpace: 'pre-line', lineHeight: 1.45 }}>{editingRF.req.nonFunctionalNotes}</span>
                  <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                    Se for regra de negócio, leve para a seção 4. Se for requisito não funcional, escreva-o na seção 3 e retire o texto daqui.
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleNotesToRules}>Transformar em regra de negócio</button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setEditingRF({ ...editingRF, req: { ...editingRF.req, nonFunctionalNotes: undefined } })}
                    >
                      Retirar o texto
                    </button>
                  </div>
                </div>
              )}

            </div>

            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
              <button className="btn btn-outline" onClick={() => setEditingRF(null)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSaveRF}>Salvar Requisito</button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL 3: EDIT RNF --- */}
      {editingRNF && (
        <div className="modal-overlay" onClick={() => setEditingRNF(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Editar Requisito Não Funcional (RNF)</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setEditingRNF(null)}>✕</button>
            </div>

            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">ID</label>
                  <input
                    type="text"
                    className="form-input"
                    readOnly
                    title="O número é dado pela ferramenta e não muda: os requisitos apontam para ele"
                    style={{ background: 'var(--bg-tertiary)', cursor: 'not-allowed' }}
                    value={editingRNF.rnf.id}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Categoria (FURPS+)</label>
                  <select
                    className="form-select"
                    value={editingRNF.rnf.category}
                    onChange={e => changeEditingRNF({ category: e.target.value as RNFCategory })}
                  >
                    <option value="Usabilidade">Usabilidade</option>
                    <option value="Confiabilidade">Confiabilidade</option>
                    <option value="Desempenho">Desempenho</option>
                    <option value="Configurabilidade">Configurabilidade</option>
                    <option value="Segurança">Segurança</option>
                    <option value="Implementação">Implementação</option>
                    <option value="Interface">Interface</option>
                    <option value="Empacotamento">Empacotamento</option>
                    <option value="Legal">Legal</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Nome do Requisito *</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingRNF.rnf.name}
                  onChange={e => changeEditingRNF({ name: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Especificação / Detalhes</label>
                <textarea
                  className="form-textarea"
                  rows={4}
                  value={editingRNF.rnf.description}
                  onChange={e => changeEditingRNF({ description: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Como se confere (a medida)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: 95% das buscas respondem em até 2 segundos, com 10 mil exemplares"
                  value={editingRNF.rnf.measure || ''}
                  onChange={e => changeEditingRNF({ measure: e.target.value || undefined })}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <span className="form-label">Vale para</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                  <input
                    type="checkbox"
                    checked={editingRNF.rnf.appliesToAll ?? false}
                    onChange={e => changeEditingRNF({ appliesToAll: e.target.checked || undefined })}
                  />
                  <span>Vale para o sistema todo</span>
                </label>
                {!editingRNF.rnf.appliesToAll && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>Ou só para estes requisitos funcionais:</p>
                    <RequirementPicker
                      requirementsDoc={doc}
                      value={linkedRequirementIds(doc, editingRNF.rnf.id, editingRNF.links, 'supplementaryIds')}
                      onToggle={handleToggleRNFRequirement}
                    />
                  </div>
                )}
              </div>
            </div>

            <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', background: 'var(--bg-tertiary)' }}>
              <button className="btn btn-outline" onClick={() => setEditingRNF(null)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSaveRNF}>Salvar RNF</button>
            </div>
          </div>
        </div>
      )}
      {/* System Users Datalist */}
      <datalist id="system-users-datalist">
        {(activeProject.team || []).map((user, idx) => (
          <option key={idx} value={user} />
        ))}
      </datalist>
    </div>
  );
};
