import type { ConceptField, FunctionalRequirement, Project, ScheduleTask, StateMachine, UseCase } from '../types/project';

import { computeSchedule, formatDependencyLabel, formatHours, hoursPerDayOf, hoursPerWeekOf } from './scheduleEngine';
import { computeHierarchicalStepLabels, primaryActorOf, secondaryActorsOf } from '../utils/useCaseUtils';
import { effortOf, unassignedNote } from '../utils/taskAssignment';
import { ruleUsage, scopeOfSupplementary } from '../utils/businessRules';
import { cleanGiven, cleanThen, cleanWhen, criterionLabel, describeOrigin, givenKeyword } from '../utils/acceptanceCriteria';
import { toSvgPoints } from '../utils/classDiagramGeometry';
import { getClassFillTextColors } from '../utils/classColors';
import { paintByContext } from '../utils/domainModel';
import { EXPORT_FONT_FAMILY } from '../utils/classBoxLayout';
import { classDrawing, paintedClasses } from '../utils/mermaid/classText';
import { mapDrawing } from '../utils/mermaid/contextMapText';
import { databaseDrawing } from '../utils/mermaid/databaseText';
import type { MermaidDrawing } from '../utils/mermaid/mermaidText';
import { stateDrawing } from '../utils/mermaid/stateText';
import { drawingOfUseCases } from '../utils/mermaid/useCaseText';
import { escapeXML } from '../utils/svgText';
import { renderMermaid, sourceOf } from './mermaidRenderer';
import {
  OBJECT_HEADER_HEIGHT,
  OBJECT_SLOT_HEIGHT,
  buildClassModel,
  computeObjectDiagramLayout,
  fitSlotText
} from '../utils/objectDiagram';
import {
  groupRequirementsByConcept,
  inputTypeOf,
  isReportCategory,
  reportTotal,
  resolveClientDescription,
  resolveUserDescription
} from '../utils/requirementsUtils';

// Helper to force explicit filename & extension download across all browsers
export const downloadFile = (data: Blob | string, fileName: string, mimeType: string = 'text/plain') => {
  const blob = typeof data === 'string' ? new Blob([data], { type: mimeType }) : data;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 1000);
};

// Helper to open a browser print window for pixel-perfect PDF export matching HTML layout
export const printHTMLDocument = (htmlContent: string) => {
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(htmlContent);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
  }
};

// ==========================================
// PRINT PAGINATION (PDF via browser print)
// ==========================================
// The PDF is the browser printing the very same HTML we export, so pagination is
// controlled purely by CSS. A4 portrait with 15mm margins leaves ~247mm of usable
// height (~933px at 96dpi); we budget conservatively so a block flagged as atomic
// really does fit on one page.
const PRINT_PAGE_BUDGET_PX = 880;
// Vertical cost of a subsection heading (2.x.y) glued on top of its table.
const HEADING_BLOCK_PX = 38;

const FULL_WIDTH_FIELD_TYPES = ['multi-select', 'multi-select-detail', 'textarea', 'image'];

const countListItems = (field: ConceptField): number =>
  (field.options || '')
    .split(field.type === 'multi-select-detail' ? /[;\n]/ : /[,;\n]/)
    .map(part => part.trim())
    .filter(Boolean).length;

// Rendered height of one form field (label + control) at print width.
const estimateFieldHeight = (field: ConceptField): number => {
  const LABEL = 24;
  switch (field.type) {
    case 'textarea':
      return LABEL + 74;
    case 'image':
      return LABEL + 84;
    case 'multi-select':
    case 'multi-select-detail':
      return LABEL + 80 + Math.max(48, countListItems(field) * 20);
    default:
      return LABEL + 40;
  }
};

// CRUD prototype: the grid resolves to two columns at print width (~180mm), so
// half-width fields share a row and full-width ones take a row of their own.
// Blocks taller than a page must stay breakable: forcing `break-inside: avoid`
// on them would push the block to a fresh page AND still split it there.
const estimateFormPrototypeHeight = (fields: ConceptField[]): number => {
  const GAP = 16;
  const CHROME = 40 /* card padding */ + 56 /* title bar */ + 78 /* action bar */;
  const rows: number[] = [];
  let pendingHalf: number | null = null;

  fields.forEach(field => {
    const height = estimateFieldHeight(field);
    if (FULL_WIDTH_FIELD_TYPES.includes(field.type)) {
      if (pendingHalf !== null) { rows.push(pendingHalf); pendingHalf = null; }
      rows.push(height);
    } else if (pendingHalf === null) {
      pendingHalf = height;
    } else {
      rows.push(Math.max(pendingHalf, height));
      pendingHalf = null;
    }
  });
  if (pendingHalf !== null) rows.push(pendingHalf);

  return CHROME + rows.reduce((acc, height) => acc + height + GAP, 0);
};

// Report prototype: filter grid (3 per row) + 3 sample rows + one line per total.
const estimateReportPrototypeHeight = (filterCount: number, totalCount: number): number => {
  const CHROME = 40 /* card padding */ + 62 /* title bar */;
  const filtersBlock = filterCount > 0 ? 62 + Math.ceil(filterCount / 3) * 62 + 40 : 0;
  const columnsBlock = 30 + 42 + 3 * 36 + 16;
  const totalsBlock = totalCount > 0 ? 30 + totalCount * 48 : 0;
  return CHROME + filtersBlock + columnsBlock + totalsBlock;
};

/** The rules and the non-functional requirements a requirement points to; the statements are in their own sections. */
const requirementLinksText = (requirement: FunctionalRequirement): string =>
  [
    requirement.businessRuleIds?.length && `<strong>Regras:</strong> ${requirement.businessRuleIds.join(', ')}`,
    requirement.supplementaryIds?.length && `<strong>RNF:</strong> ${requirement.supplementaryIds.join(', ')}`
  ]
    .filter(Boolean)
    .join(' &nbsp;·&nbsp; ');

// Requirements table: the "Proposito" column drives the height of each row.
const estimateRequirementsTableHeight = (requirements: FunctionalRequirement[]): number => {
  const HEADER = 44;
  return HEADER + requirements.reduce((acc, requirement) => {
    const purposeLines = Math.max(1, Math.ceil((requirement.purpose || '').length / 50));
    const notes = requirement.nonFunctionalNotes || '';
    const notesHeight = notes ? 26 + Math.max(1, Math.ceil(notes.length / 60)) * 17 : 0;
    const linksHeight = requirementLinksText(requirement) ? 23 : 0;
    return acc + 20 + purposeLines * 19 + notesHeight + linksHeight;
  }, 0);
};

// ==========================================
// 1. DOCUMENTO DE REQUISITOS (HTML & PDF)
// ==========================================
export const getRequirementsHTMLContent = (project: Project): string => {
  const doc = project.requirementsDoc;
  // Stakeholder fields mirror the project record, exactly like Section 1 on screen.
  const clientDescription = resolveClientDescription(project) || 'Não informado no cadastro do projeto.';
  const userDescription = resolveUserDescription(project) || 'Não informado no cadastro do projeto.';
  const companyLogo = project.companyLogoUrl ? `<img src="${project.companyLogoUrl}" style="max-height: 96px; max-width: 260px; object-fit: contain;" />` : '';
  const clientLogo = project.clientLogoUrl ? `<img src="${project.clientLogoUrl}" style="max-height: 96px; max-width: 260px; object-fit: contain;" />` : '';

  let htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Documento de Requisitos - ${project.name}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { width: 100%; margin: 0; padding: 20px 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; background: #f8fafc; }
    .container { max-width: 960px; margin: 0 auto; background: #ffffff; padding: 36px 40px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.06); box-sizing: border-box; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
    .logos { display: flex; gap: 20px; align-items: center; }
    h1 { color: #0f172a; margin: 0 0 8px 0; font-size: 26px; }
    h2 { color: #0284c7; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 32px; font-size: 20px; }
    h3 { color: #334155; margin-top: 24px; font-size: 16px; }
    .meta { font-size: 14px; color: #64748b; margin-bottom: 20px; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 20px; font-size: 13.5px; box-sizing: border-box; }
    th { background: #f1f5f9; color: #334155; font-weight: 600; text-align: left; padding: 10px 12px; border: 1px solid #cbd5e1; box-sizing: border-box; }
    td { padding: 10px 12px; border: 1px solid #cbd5e1; vertical-align: top; box-sizing: border-box; word-break: break-word; }
    tr:nth-child(even) { background: #f8fafc; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #e0f2fe; color: #0369a1; }
    /* Atomic print blocks: tables and prototypes small enough to fit one page
       (see the estimate helpers in exportService) are never cut in half. */
    .keep-together { break-inside: avoid; page-break-inside: avoid; }
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 15mm;
    }
    @media print {
      html, body { margin: 0; padding: 0; background: #fff; width: 100%; }
      .container { box-shadow: none; padding: 0 1px; margin: 0 auto; width: 100%; max-width: 100%; border: none; }
      table { width: 100%; box-sizing: border-box; }
      /* Keep the shaded headers, badges and prototype chrome the client sees on screen. */
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      /* A heading never dangles alone at the bottom of a page. */
      h1, h2, h3, h4, h5 { break-after: avoid; page-break-after: avoid; break-inside: avoid; }
      /* Long tables (section 3) stay readable: rows are atomic and the header repeats. */
      thead { display: table-header-group; }
      tr, td, th { break-inside: avoid; page-break-inside: avoid; }
      /* A prototype taller than one page still keeps each field and its footer intact. */
      .prototype-card { box-shadow: none; }
      .field-group, .prototype-actions, .report-block { break-inside: avoid; page-break-inside: avoid; }
      p, li { orphans: 3; widows: 3; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>Documento de Requisitos</h1>
        <div class="meta">
          <strong>Projeto:</strong> ${project.name}<br>
          <strong>Cliente:</strong> ${project.client || 'N/A'} | <strong>Responsável:</strong> ${project.responsible || 'N/A'}<br>
          <strong>Data:</strong> ${new Date().toLocaleDateString('pt-BR')}
        </div>
      </div>
      <div class="logos">
        ${companyLogo}
        ${clientLogo}
      </div>
    </div>

    <h2>1. Visão Geral do Produto & Partes Interessadas</h2>
    <p><strong>Visão Geral:</strong> ${doc.generalVision || 'N/A'}</p>
    <p><strong>Descrição do Cliente:</strong> ${clientDescription}</p>
    <p><strong>Descrição dos Usuários:</strong> ${userDescription}</p>

    <h2>2. Requisitos Funcionais & Formulários Protótipo HTML</h2>
`;

  doc.functionalCategories.forEach((cat, catIdx) => {
    const isReport = isReportCategory(cat.name);

    htmlContent += `<h3>2.${catIdx + 1} ${cat.name}</h3>`;
    if (cat.description) htmlContent += `<p style="font-size:14px; color:#64748b;">${cat.description}</p>`;

    // Same grouping used on screen, so the document mirrors the tool 1:1.
    groupRequirementsByConcept(cat).forEach((group, conceptIdx) => {
      const conceptName = group.title;
      const reqs = group.requirements;
      // Heading and table travel as one print block whenever the pair fits a page.
      const tableBlockFits = estimateRequirementsTableHeight(reqs) + HEADING_BLOCK_PX <= PRINT_PAGE_BUDGET_PX;
      htmlContent += `<div class="req-block${tableBlockFits ? ' keep-together' : ''}">`;
      htmlContent += `<h4 style="margin-top:16px; margin-bottom:8px; color:#0369a1;">2.${catIdx + 1}.${conceptIdx + 1} ${conceptName}</h4>`;

      htmlContent += `<table>
        <thead>
          <tr>
            <th style="width: 80px;">ID</th>
            <th style="width: 150px;">Nome do Requisito</th>
            <th style="width: 118px;">Ator(es)</th>
            <th>Propósito / Explicação</th>
          </tr>
        </thead>
        <tbody>`;
      reqs.forEach(r => {
        const rnfNote = r.nonFunctionalNotes ? `<br><div style="margin-top: 6px; padding: 6px 10px; background: #fff7ed; border-left: 3px solid #f97316; border-radius: 4px; font-size: 11.5px; color: #c2410c;"><strong>⚠️ RNF / Regras de Negócio:</strong><br>${r.nonFunctionalNotes.replace(/\n/g, '<br>')}</div>` : '';
        const links = requirementLinksText(r);
        const linksNote = links ? `<div style="margin-top: 6px; font-size: 12px; color: #c2410c;">${links}</div>` : '';
        htmlContent += `<tr>
          <td><strong>${r.id}</strong></td>
          <td>${r.name}${r.postponed ? '<br><em style="font-size: 12px; color: #b45309;">Fica para depois</em>' : ''}</td>
          <td>${r.actor}</td>
          <td>${r.purpose}${linksNote}${rnfNote}</td>
        </tr>`;
      });
      htmlContent += `</tbody></table></div>`;

      const fields = cat.conceptFields?.[group.key] || [];
      if (fields.length > 0) {
        if (isReport) {
          const filterFields = fields.filter(f => f.reportUsage === 'filter');
          const columnFields = fields.filter(f => !f.reportUsage || f.reportUsage === 'column');
          const totalFields = fields.filter(f => f.reportUsage === 'totalization');

          const filtersHTML = filterFields.length > 0 ? filterFields.map(f => {
            const nameLower = f.name.toLowerCase();
            let defaultVal = '';
            if (f.type === 'date') {
              if (nameLower.includes('início') || nameLower.includes('inicio')) defaultVal = '2026-01-01';
              else if (nameLower.includes('término') || nameLower.includes('termino') || nameLower.includes('fim')) defaultVal = '2026-12-31';
              else defaultVal = '2026-01-01';
            }
            return `
            <div class="field-group" style="display: flex; flex-direction: column; gap: 4px;">
              <label style="font-weight: 600; font-size: 12px; color: #475569;">Filtro: ${f.name}</label>
              <input type="${inputTypeOf(f.type)}" value="${defaultVal}" placeholder="Informe ${f.name}..." style="padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 12.5px; background: #fff;" />
            </div>
          `;
          }).join('') : `<div style="font-size: 12px; color: #94a3b8;">Sem filtros especificados.</div>`;

          const displayCols = columnFields.length > 0 ? columnFields : fields;
          const headersHTML = displayCols.map(f =>
            `<th style="padding: 8px 10px; text-align: left; font-size: 12.5px; color: #334155; border-bottom: 2px solid #cbd5e1; background: #f8fafc;">${f.name}</th>`
          ).join('');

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
              return `<td style="padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12.5px; color: #1e293b;">${val}</td>`;
            }).join('');
            return `<tr>${cols}</tr>`;
          }).join('');

          const totalsHTML = totalFields.map(f => `<div style="background: #f3e8ff; border: 1px solid #d8b4fe; padding: 8px 14px; border-radius: 6px; display: flex; align-items: center; justify-content: space-between; margin-top: 6px;">
                <span style="font-size: 12.5px; font-weight: 600; color: #6b21a8;">${f.name}:</span>
                <strong style="font-size: 14px; color: #7c3aed;">${reportTotal(f)}</strong>
              </div>`).join('');

          const reportFitsPage = estimateReportPrototypeHeight(filterFields.length, totalFields.length) <= PRINT_PAGE_BUDGET_PX;
          htmlContent += `
          <div class="prototype-card${reportFitsPage ? ' keep-together' : ''}" style="margin-top: 16px; margin-bottom: 24px; background: #ffffff; padding: 20px; border-radius: 10px; border: 1px solid #d8b4fe; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
            <div style="border-bottom: 2px solid #8b5cf6; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center;">
              <div>
                <h4 style="margin: 0; color: #0f172a; font-size: 16px; font-weight: 700;">Relatório: ${conceptName}</h4>
                <span style="font-size: 11px; color: #64748b;">Especificação Visual de Filtros, Colunas e Totalizações</span>
              </div>
              <span style="font-size: 11px; background: #f3e8ff; color: #7c3aed; padding: 3px 8px; border-radius: 4px; font-weight: 700;">Protótipo de Relatório</span>
            </div>

            ${filterFields.length > 0 ? `
            <div class="report-block" style="background: #f8fafc; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0; margin-bottom: 16px;">
              <h5 style="margin: 0 0 10px 0; font-size: 13px; color: #475569; font-weight: 700;">🔍 Filtros de Pesquisa / Seleção</h5>
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-bottom: 10px;">
                ${filtersHTML}
              </div>
              <div style="display: flex; justify-content: flex-end;">
                <button type="button" style="background: #8b5cf6; color: #ffffff; padding: 6px 14px; border-radius: 4px; border: none; font-size: 12px; font-weight: 600;">Gerar Relatório</button>
              </div>
            </div>` : ''}

            <div class="report-block" style="margin-bottom: 16px;">
              <h5 style="margin: 0 0 8px 0; font-size: 13px; color: #475569; font-weight: 700;">📋 Colunas de Exibição no Relatório</h5>
              <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; margin: 0;">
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

            ${totalFields.length > 0 ? `
            <div class="report-block">
              <h5 style="margin: 0 0 8px 0; font-size: 13px; color: #475569; font-weight: 700;">📊 Totalizações & Sumários</h5>
              ${totalsHTML}
            </div>` : ''}
          </div>`;
        } else {
          // Standard CRUD Form Prototype
          const fieldsHTML = fields.map(f => {
            const reqBadge = f.required ? `<span style="color: #ef4444; font-weight: bold;"> *</span>` : '';
            const readOnlyLabel = f.readOnly ? `<span style="font-size: 11px; color: #94a3b8; font-weight: normal; margin-left: 4px;">(Somente Leitura)</span>` : '';
            const readOnlyAttr = f.readOnly ? 'readonly disabled' : '';

            let inputElement = '';
            if (f.type === 'select' || f.type === 'select-filter') {
              const isFilterOnly = f.type === 'select-filter';
              const opts = (f.options || 'Opção 1, Opção 2')
                .split(/[,;\n]/)
                .map((o: string) => o.trim())
                .filter(Boolean)
                .map((o: string) => `<option value="${o}">${o}</option>`)
                .join('');
              inputElement = `<select ${readOnlyAttr} style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid ${isFilterOnly ? '#7dd3fc' : '#cbd5e1'}; font-size: 13.5px; background: ${isFilterOnly ? '#f0f9ff' : '#fff'}; color: #334155;">
                <option value="">-- Selecione ${f.name}${isFilterOnly ? ' (Filtro)' : ''} --</option>
                ${opts}
              </select>`;
            } else if (f.type === 'multi-select') {
              const rawOptions = f.options || '';
              const parsedItems = rawOptions
                .split(/[,;\n]/)
                .map((s: string) => s.trim())
                .filter(Boolean);

              const optsHTML = parsedItems.length > 0
                ? parsedItems.map((o: string) => `<option value="${o}">${o}</option>`).join('\n                ')
                : `<option value="">Opção 1</option>`;

              const listItemsHTML = parsedItems.length > 0
                ? parsedItems.map((item: string) => `<div>${item}</div>`).join('\n                  ')
                : `<div style="color: #94a3b8; font-style: italic;">(Nenhum item adicionado à lista)</div>`;

              inputElement = `<div style="border: 1px solid #cbd5e1; padding: 10px; border-radius: 6px; background: #f8fafc; display: flex; flex-direction: column; gap: 8px; width: 100%; box-sizing: border-box;">
                <div style="display: flex; gap: 6px; align-items: center; width: 100%; box-sizing: border-box;">
                  <select style="flex: 1; min-width: 0; padding: 6px 10px; border-radius: 4px; border: 1px solid #cbd5e1; font-size: 13px; background: #fff; box-sizing: border-box;">
                    <option value="">Selecione ${f.name}...</option>
                    ${optsHTML}
                  </select>
                  <button type="button" style="width: 28px; height: 28px; min-width: 28px; flex-shrink: 0; border-radius: 50%; border: 2px solid #0f172a; background: #ffffff; font-size: 16px; font-weight: bold; cursor: pointer;">+</button>
                </div>
                <div style="border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 10px; background: #ffffff; min-height: 48px; font-size: 12.5px; color: #334155; line-height: 1.5; width: 100%; box-sizing: border-box;">
                  ${listItemsHTML}
                </div>
              </div>`;
            } else if (f.type === 'multi-select-detail') {
              const rawOptions = f.options || '';
              const rawPairs = rawOptions
                .split(/[;\n]/)
                .map((s: string) => s.trim())
                .filter(Boolean);

              const selectOptionsList: string[] = [];
              const listDisplayItems: string[] = [];

              if (rawPairs.length > 0) {
                rawPairs.forEach((pair: string) => {
                  const parts = pair.split(',').map((p: string) => p.trim());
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
                ? selectOptionsList.map((o: string) => `<option value="${o}">${o}</option>`).join('\n                ')
                : `<option value="">Opção 1</option>`;

              const listItemsHTML = listDisplayItems.length > 0
                ? listDisplayItems.map((item: string) => `<div>${item}</div>`).join('\n                  ')
                : `<div style="color: #94a3b8; font-style: italic;">(Nenhum item adicionado à lista)</div>`;

              inputElement = `<div style="border: 1px solid #cbd5e1; padding: 10px; border-radius: 6px; background: #f8fafc; display: flex; flex-direction: column; gap: 8px; width: 100%; box-sizing: border-box;">
                <div style="display: flex; gap: 6px; align-items: center; width: 100%; box-sizing: border-box; flex-wrap: wrap;">
                  <select style="flex: 1 1 150px; min-width: 120px; padding: 6px 10px; border-radius: 4px; border: 1px solid #cbd5e1; font-size: 13px; background: #fff; box-sizing: border-box;">
                    <option value="">Selecione ${f.name}...</option>
                    ${optsHTML}
                  </select>
                  <input type="text" placeholder="Texto adicional" style="flex: 1 1 130px; min-width: 110px; padding: 6px 10px; border-radius: 4px; border: 1px solid #cbd5e1; font-size: 13px; background: #fff; box-sizing: border-box;" />
                  <button type="button" style="width: 28px; height: 28px; min-width: 28px; flex-shrink: 0; border-radius: 50%; border: 2px solid #0f172a; background: #ffffff; font-size: 16px; font-weight: bold; cursor: pointer;">+</button>
                </div>
                <div style="border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 10px; background: #ffffff; min-height: 48px; font-size: 12.5px; color: #334155; line-height: 1.5; width: 100%; box-sizing: border-box;">
                  ${listItemsHTML}
                </div>
              </div>`;
            } else if (f.type === 'image') {
              inputElement = `<div style="border: 2px dashed #cbd5e1; padding: 14px; border-radius: 6px; text-align: center; background: #f8fafc; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 100%; box-sizing: border-box;">
                <div style="font-size: 26px; color: #475569;">📷</div>
                <span style="font-size: 12.5px; font-weight: 600; color: #475569;">Upload de Imagem (${f.name})</span>
              </div>`;
            } else if (f.type === 'textarea') {
              inputElement = `<textarea rows="3" ${readOnlyAttr} placeholder="Informe ${f.name}..." style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13.5px; font-family: inherit; box-sizing: border-box; color: #334155;"></textarea>`;
            } else if (f.type === 'boolean') {
              inputElement = `<label style="display: flex; align-items: center; gap: 8px; font-size: 13.5px; cursor: pointer; color: #334155;">
                <input type="checkbox" ${readOnlyAttr} style="width: 16px; height: 16px;" />
                <span>Confirmar / Ativar ${f.name}</span>
              </label>`;
            } else {
              inputElement = `<input type="${f.type}" ${readOnlyAttr} placeholder="Informe ${f.name}" style="width: 100%; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13.5px; box-sizing: border-box; color: #334155;" />`;
            }

            const isFullWidth = f.type === 'multi-select' || f.type === 'multi-select-detail' || f.type === 'textarea' || f.type === 'image';
            const gridColStyle = isFullWidth ? 'grid-column: 1 / -1;' : '';

            return `<div class="field-group" style="display: flex; flex-direction: column; gap: 6px; ${gridColStyle}">
              <label style="font-weight: 600; font-size: 13px; color: #334155;">
                ${f.name}${reqBadge}${readOnlyLabel}
              </label>
              ${inputElement}
            </div>`;
          }).join('');

          const formFitsPage = estimateFormPrototypeHeight(fields) <= PRINT_PAGE_BUDGET_PX;
          htmlContent += `<div class="prototype-card${formFitsPage ? ' keep-together' : ''}" style="margin-top: 16px; margin-bottom: 24px; background: #ffffff; padding: 20px; border-radius: 10px; border: 1px solid #cbd5e1; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
            <div style="border-bottom: 2px solid #3b82f6; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center;">
              <h4 style="margin: 0; color: #0f172a; font-size: 16px; font-weight: 700;">Formulário: Cadastro de ${conceptName}</h4>
              <span style="font-size: 11px; background: #eff6ff; color: #1d4ed8; padding: 3px 8px; border-radius: 4px; font-weight: 600;">Protótipo HTML</span>
            </div>

            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px;">
              ${fieldsHTML}
            </div>

            <div class="prototype-actions" style="margin-top: 20px; padding-top: 14px; border-top: 1px solid #f1f5f9; display: flex; gap: 10px; justify-content: flex-end;">
              <button type="button" style="background: #f1f5f9; color: #475569; padding: 8px 16px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 13px; font-weight: 600; cursor: pointer;">Cancelar</button>
              <button type="button" style="background: #3b82f6; color: #ffffff; padding: 8px 18px; border-radius: 6px; border: none; font-size: 13px; font-weight: 600; cursor: pointer; box-shadow: 0 2px 4px rgba(59,130,246,0.3);">Salvar ${conceptName}</button>
            </div>
          </div>`;
        }
      }
    });
  });

  htmlContent += `
    <h2>3. Requisitos Não Funcionais / Suplementares</h2>
    <table>
      <thead>
        <tr>
          <th style="width: 80px;">ID</th>
          <th style="width: 140px;">Categoria</th>
          <th>Descrição do Requisito</th>
        </tr>
      </thead>
      <tbody>`;
  doc.supplementaryRequirements.forEach(rnf => {
    const measure = rnf.measure?.trim() ? `<div style="margin-top: 4px; font-size: 12px; color: #64748b;"><strong>Como se confere:</strong> ${escapeXML(rnf.measure.trim())}</div>` : '';
    const scope = scopeOfSupplementary(doc, rnf);
    const appliesTo = scope ? `<div style="margin-top: 4px; font-size: 12px; color: #64748b;"><strong>Vale para:</strong> ${escapeXML(scope)}</div>` : '';
    htmlContent += `<tr>
      <td><strong>${rnf.id}</strong></td>
      <td>${rnf.category}</td>
      <td>${rnf.description}${measure}${appliesTo}</td>
    </tr>`;
  });
  htmlContent += `</tbody></table>`;

  const rules = doc.businessRules || [];
  if (rules.length > 0) {
    const usage = ruleUsage(doc, []);
    htmlContent += `
    <h2>4. Regras de Negócio</h2>
    <table>
      <thead>
        <tr>
          <th style="width: 80px;">ID</th>
          <th style="width: 140px;">Tipo</th>
          <th>Regra</th>
          <th style="width: 130px;">Requisitos</th>
        </tr>
      </thead>
      <tbody>${rules
        .map(rule => `<tr>
      <td><strong>${rule.id}</strong></td>
      <td>${escapeXML(rule.type || '-')}</td>
      <td>${escapeXML(rule.statement)}${rule.source ? `<div style="margin-top: 4px; font-size: 12px; color: #64748b;">Origem: ${escapeXML(rule.source)}</div>` : ''}</td>
      <td>${usage.get(rule.id)?.requirements.join(', ') || '-'}</td>
    </tr>`)
        .join('')}</tbody></table>`;
  }

  htmlContent += `

    <div class="keep-together">
    <h2>${rules.length > 0 ? 5 : 4}. Aprovadores & Assinaturas dos Representantes</h2>
    <p style="font-size: 13.5px; color: #475569; margin-bottom: 40px;">
      Por estarem de acordo com as especificações de requisitos funcionais e não-funcionais descritos neste documento, as partes firmam o seu aceite oficial.
    </p>

    <div class="keep-together" style="margin-top: 60px; margin-bottom: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px;">
      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.client || 'Cliente / Contratante'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratante</span>
      </div>

      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.responsible || 'Gerente de Projeto / Contratada'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratada</span>
      </div>
    </div>
    </div>
  </div>
</body>
</html>`;

  return htmlContent;
};

export const exportRequirementsToHTML = (project: Project) => {
  const htmlContent = getRequirementsHTMLContent(project);
  downloadFile(htmlContent, `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_requisitos.html`, 'text/html;charset=utf-8');
};

export const exportRequirementsToPDF = (project: Project) => {
  const htmlContent = getRequirementsHTMLContent(project);
  printHTMLDocument(htmlContent);
};

// ==========================================
// 2. DOCUMENTO DE CASOS DE USO (HTML & PDF)
// ==========================================
/** One condition per line. Projects from before the criteria field still keep numbered criteria ([1.1], [1.2]...) here. */
const conditionLines = (conditions?: string[]) =>
  (conditions || []).map(condition => `<div style="margin: 2px 0 6px;">${condition}</div>`).join('');

/** The criteria table. Empty for use cases without criteria, whose documents must render as they always did. */
const criteriaTable = (uc: UseCase): string => {
  const criteria = uc.acceptanceCriteria || [];
  if (criteria.length === 0) return '';
  const rows = criteria.map(criterion => `
          <tr>
            <td style="font-weight: 700; white-space: nowrap;">${criterionLabel(uc, criterion)}</td>
            <td>${escapeXML(describeOrigin(uc, criterion.origin) || 'Não informado')}</td>
            <td><strong>${givenKeyword(criterion.given)}</strong> ${escapeXML(cleanGiven(criterion.given))}, <strong>quando</strong> ${escapeXML(cleanWhen(criterion.when))}, <strong>então</strong> ${escapeXML(cleanThen(criterion.then))}.</td>
            <td>${escapeXML(criterion.rules || '-')}</td>
          </tr>`).join('');
  return `
        <h4 style="margin-top: 16px; margin-bottom: 8px; color: #15803d;">Critérios de Aceite</h4>
        <table>
          <thead>
            <tr>
              <th style="width: 58px;">Nº</th>
              <th style="width: 160px;">Verifica</th>
              <th>Critério</th>
              <th style="width: 78px;">Regra</th>
            </tr>
          </thead>
          <tbody>${rows}
          </tbody>
        </table>`;
};

export const getUseCasesHTMLContent = (project: Project): string => {
  const useCases = project.useCases || [];
  const companyLogo = project.companyLogoUrl ? `<img src="${project.companyLogoUrl}" style="max-height: 96px; max-width: 260px; object-fit: contain;" />` : '';
  const clientLogo = project.clientLogoUrl ? `<img src="${project.clientLogoUrl}" style="max-height: 96px; max-width: 260px; object-fit: contain;" />` : '';

  let htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Documento de Casos de Uso - ${project.name}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { width: 100%; margin: 0; padding: 20px 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; background: #f8fafc; }
    .container { max-width: 960px; margin: 0 auto; background: #ffffff; padding: 36px 40px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.06); box-sizing: border-box; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
    .logos { display: flex; gap: 20px; align-items: center; }
    h1 { color: #0f172a; margin: 0 0 8px 0; font-size: 26px; }
    h2 { color: #0284c7; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 32px; font-size: 20px; }
    h3 { color: #0f172a; margin-top: 24px; font-size: 17px; font-weight: 700; }
    .meta { font-size: 14px; color: #64748b; margin-bottom: 20px; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 20px; font-size: 13.5px; box-sizing: border-box; }
    th { background: #f1f5f9; color: #334155; font-weight: 600; text-align: left; padding: 10px 12px; border: 1px solid #cbd5e1; box-sizing: border-box; }
    td { padding: 10px 12px; border: 1px solid #cbd5e1; vertical-align: top; box-sizing: border-box; word-break: break-word; }
    tr:nth-child(even) { background: #f8fafc; }
    .uc-card {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 30px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.03);
      box-sizing: border-box;
      page-break-before: always;
      break-before: page;
    }
    .uc-title { font-size: 18px; font-weight: 700; color: #0369a1; margin: 0 0 12px 0; border-bottom: 2px solid #38bdf8; padding-bottom: 8px; }
    .flow-list { list-style: none; padding-left: 0; margin: 8px 0; }
    .flow-step { padding: 8px 12px; margin-bottom: 6px; background: #f8fafc; border-left: 4px solid #3b82f6; border-radius: 4px; font-size: 13.5px; }
    .alt-flow { background: #fff7ed; border-left-color: #f97316; }
    .signature-block {
      page-break-before: always;
      break-before: page;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 15mm;
    }
    @media print {
      html, body { margin: 0; padding: 0; background: #fff; width: 100%; }
      .container { box-shadow: none; padding: 0 1px; margin: 0 auto; width: 100%; max-width: 100%; border: none; }
      table { width: 100%; box-sizing: border-box; }
      .uc-card {
        page-break-before: always;
        break-before: page;
        margin-bottom: 20px;
      }
      /* Section 2 opens the page of its first use case instead of dangling on the summary's page. */
      .details-heading { page-break-before: always; break-before: page; }
      .details-heading + .uc-card { page-break-before: auto; break-before: auto; }
      /* A row, a step or an alternative flow is never cut in half. */
      tr, .flow-step, .alt-block { page-break-inside: avoid; break-inside: avoid; }
      .signature-block {
        page-break-before: always;
        break-before: page;
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>Documento de Especificação de Casos de Uso (DCU)</h1>
        <div class="meta">
          <strong>Projeto:</strong> ${project.name}<br>
          <strong>Cliente:</strong> ${project.client || 'N/A'} | <strong>Responsável:</strong> ${project.responsible || 'N/A'}<br>
          <strong>Data:</strong> ${new Date().toLocaleDateString('pt-BR')}
        </div>
      </div>
      <div class="logos">
        ${companyLogo}
        ${clientLogo}
      </div>
    </div>

    <h2>1. Sumário de Casos de Uso</h2>
    <table>
      <thead>
        <tr>
          <th style="width: 80px;">Código</th>
          <th style="width: 125px;">Nome do Caso de Uso</th>
          <th style="width: 95px;">Elaborado por</th>
          <th style="width: 112px;">Ator Primário</th>
          <th style="width: 112px;">Atores Secundários</th>
          <th>Descrição Sintética</th>
        </tr>
      </thead>
      <tbody>`;

  useCases.forEach(uc => {
    htmlContent += `<tr>
      <td><strong>${uc.id}</strong></td>
      <td>${uc.name}</td>
      <td><strong>${uc.author || project.responsible || 'N/A'}</strong></td>
      <td>${primaryActorOf(uc) || 'N/A'}</td>
      <td>${secondaryActorsOf(uc) || '-'}</td>
      <td>${uc.summary || 'N/A'}</td>
    </tr>`;
  });

  htmlContent += `</tbody></table>

    <h2 class="details-heading">2. Detalhamento das Especificações de Casos de Uso</h2>
`;

  useCases.forEach(uc => {
    const computedMain = computeHierarchicalStepLabels(uc.mainFlow);
    const mainFlowHTML = computedMain.map(step => `
      <li class="flow-step" style="${(step.level || 0) > 0 ? `margin-left: ${(step.level || 0) * 20}px; list-style-type: circle;` : ''}">
        <strong>Passo ${step.displayLabel}:</strong> ${step.action}
      </li>
    `).join('');

    let altFlowsHTML = '';
    if (uc.alternativeFlows && uc.alternativeFlows.length > 0) {
      altFlowsHTML = uc.alternativeFlows.map(alt => {
        const altCode = alt.code || `${alt.refStepNumber || 1}a`;
        const refStep = alt.refStepNumber || 1;
        const computedAlt = computeHierarchicalStepLabels(alt.steps, altCode);
        const stepsStr = computedAlt.map(s => `
          <li class="flow-step alt-flow" style="${(s.level || 0) > 0 ? `margin-left: ${(s.level || 0) * 20}px;` : ''}">
            <strong>Passo ${s.displayLabel}:</strong> ${s.action}
          </li>
        `).join('');
        const conditionText = (alt as any).condition;
        return `
          <div class="alt-block" style="margin-top:12px; margin-bottom:12px; background: #fff7ed; border-left: 4px solid #f97316; padding: 12px; border-radius: 6px;">
            <h5 style="margin: 0 0 6px 0; color: #c2410c; font-size: 14px; font-weight: 700;">
              Fluxo Alternativo ${altCode}: ${alt.title}
              <span style="font-size: 12px; font-weight: 600; color: #ea580c; background: #ffedd5; padding: 2px 8px; border-radius: 4px; margin-left: 8px;">
                Relacionado ao Passo ${refStep} do Fluxo Principal
              </span>
            </h5>
            ${conditionText ? `<p style="font-size:12px; color:#ea580c; margin: 0 0 6px 0;"><em>Condição de Entrada: ${conditionText}</em></p>` : ''}
            <ul class="flow-list">${stepsStr}</ul>
          </div>
        `;
      }).join('');
    } else {
      altFlowsHTML = `<p style="font-size:13px; color:#64748b;">Nenhum fluxo alternativo ou de exceção especificado.</p>`;
    }

    htmlContent += `
      <div class="uc-card">
        <div class="uc-title">${uc.id} - ${uc.name}</div>
        
        <table>
          <tr>
            <td style="width: 25%; font-weight: 600; background: #f1f5f9;">Elaborado por</td>
            <td style="width: 75%; font-weight: 600; color: #0284c7;">${uc.author || project.responsible || 'N/A'}</td>
          </tr>
${uc.context?.trim() ? `          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Contexto</td>
            <td>${escapeXML(uc.context.trim())}</td>
          </tr>
` : ''}          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Ator Primário</td>
            <td>${primaryActorOf(uc) || 'N/A'}</td>
          </tr>
          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Atores Secundários</td>
            <td>${secondaryActorsOf(uc) || 'Nenhum'}</td>
          </tr>
          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Pré-condições</td>
            <td>${conditionLines(uc.preConditions) || 'Nenhuma pré-condição cadastrada.'}</td>
          </tr>
          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Pós-condições</td>
            <td>${conditionLines(uc.postConditions) || 'Nenhuma pós-condição cadastrada.'}</td>
          </tr>
          <tr>
            <td style="font-weight: 600; background: #f1f5f9;">Requisitos Associados</td>
            <td>${uc.linkedRequirementIds?.join(', ') || 'Nenhum'}</td>
          </tr>
        </table>

        <h4 style="margin-top: 16px; margin-bottom: 8px; color: #1e3a8a;">Fluxo Principal de Execução</h4>
        <ul class="flow-list">${mainFlowHTML}</ul>

        <h4 style="margin-top: 16px; margin-bottom: 8px; color: #c2410c;">Fluxos Alternativos & Exceções</h4>
        ${altFlowsHTML}
${criteriaTable(uc)}
      </div>
    `;
  });

  htmlContent += `
    <div class="signature-block">
      <h2>Aprovadores & Assinaturas dos Representantes</h2>
      <p style="font-size: 13.5px; color: #475569; margin-bottom: 40px;">
        Por estarem de acordo com as especificações comportamentais e detalhamento dos fluxos descritos neste Documento de Casos de Uso, as partes firmam o seu aceite oficial.
      </p>

      <div style="margin-top: 60px; margin-bottom: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px; page-break-inside: avoid;">
      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.client || 'Cliente / Contratante'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratante</span>
      </div>

      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.responsible || 'Gerente de Projeto / Contratada'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratada</span>
      </div>
    </div>
  </div>
</div>
</body>
</html>`;

  return htmlContent;
};

export const exportUseCasesToHTML = (project: Project) => {
  const htmlContent = getUseCasesHTMLContent(project);
  downloadFile(htmlContent, `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_casos_de_uso.html`, 'text/html;charset=utf-8');
};

export const exportUseCasesToPDF = (project: Project) => {
  const htmlContent = getUseCasesHTMLContent(project);
  printHTMLDocument(htmlContent);
};

// Exports always reflect the CPM engine, never a re-implemented date calculation
const getProjectSchedule = (project: Project) =>
  computeSchedule(project.scheduleTasks || [], { projectStart: project.startDate, hoursPerDay: hoursPerDayOf(project), levelResources: true });

// ==========================================
// 3. CRONOGRAMA, TAREFAS & CUSTOS (HTML, PDF & CSV)
// ==========================================
export const getScheduleHTMLContent = (project: Project): string => {
  const tasks = project.scheduleTasks || [];
  const resources = project.resources || [];
  const schedule = getProjectSchedule(project);

  const companyLogo = project.companyLogoUrl ? `<img src="${project.companyLogoUrl}" style="max-height: 70px; max-width: 180px; object-fit: contain; flex-shrink: 0;" />` : '';
  const clientLogo = project.clientLogoUrl ? `<img src="${project.clientLogoUrl}" style="max-height: 70px; max-width: 180px; object-fit: contain; flex-shrink: 0;" />` : '';

  // Calculations
  const calculateTaskCost = (task: ScheduleTask): number => {
    const assignedRes = resources.filter(r => task.assignedResourceIds?.includes(r.id));
    if (assignedRes.length === 0) return 0;
    const combinedRate = assignedRes.reduce((acc, r) => acc + r.hourlyRate, 0);
    return combinedRate * (task.durationHours || 8);
  };

  const totalProjectCost = tasks.reduce((acc, t) => acc + calculateTaskCost(t), 0);
  const withoutOwner = unassignedNote(tasks, resources);
  const totalProjectHours = tasks.reduce((acc, t) => acc + effortOf(t, resources), 0);

  // Resource cost breakdown
  const resourceBreakdown = resources.map(res => {
    const resTasks = tasks.filter(t => t.assignedResourceIds?.includes(res.id));
    const allocatedHours = resTasks.reduce((acc, t) => acc + (t.durationHours || 8), 0);
    const totalCost = allocatedHours * res.hourlyRate;
    return {
      resource: res,
      allocatedHours,
      totalCost
    };
  });

  const formatBRL = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  let htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Relatório de Cronograma & Custos - ${project.name}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { width: 100%; margin: 0; padding: 20px 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; background: #f8fafc; }
    .container { max-width: 980px; margin: 0 auto; background: #ffffff; padding: 36px 40px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.06); box-sizing: border-box; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 24px; gap: 16px; }
    .header-info { flex: 1; min-width: 0; }
    .logos { display: flex; gap: 16px; align-items: center; flex-shrink: 0; }
    h1 { color: #0f172a; margin: 0 0 8px 0; font-size: 22px; white-space: nowrap; }
    h2 { color: #0284c7; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 32px; font-size: 19px; }
    .meta { font-size: 14px; color: #64748b; margin-bottom: 20px; line-height: 1.6; }
    
    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 28px; }
    .card-stat { padding: 20px; border-radius: 10px; border: 1px solid #e2e8f0; box-sizing: border-box; }
    .stat-cost { background: linear-gradient(135deg, #ecfdf5, #d1fae5); border-color: #a7f3d0; }
    .stat-time { background: linear-gradient(135deg, #f0f9ff, #e0f2fe); border-color: #bae6fd; }
    .stat-title { font-size: 13px; font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.5px; }
    .stat-value { font-size: 28px; font-weight: 800; margin-top: 6px; }
    .cost-val { color: #059669; }
    .time-val { color: #0284c7; }

    table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 24px; font-size: 13.5px; box-sizing: border-box; }
    th { background: #f1f5f9; color: #334155; font-weight: 600; text-align: left; padding: 10px 12px; border: 1px solid #cbd5e1; box-sizing: border-box; }
    td { padding: 10px 12px; border: 1px solid #cbd5e1; vertical-align: middle; box-sizing: border-box; word-break: break-word; }
    tr:nth-child(even) { background: #f8fafc; }
    
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11.5px; font-weight: 600; }
    .badge-concluido { background: #dcfce7; color: #15803d; }
    .badge-andamento { background: #e0e7ff; color: #4338ca; }
    .badge-pendente { background: #fef3c7; color: #b45309; }
    .badge-atrasado { background: #fee2e2; color: #b91c1c; }

    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 15mm;
    }
    @media print {
      html, body { margin: 0; padding: 0; background: #fff; width: 100%; }
      .container { box-shadow: none; padding: 0 1px; margin: 0 auto; width: 100%; max-width: 100%; border: none; }
      table { width: 100%; box-sizing: border-box; }
      h1 { font-size: 21px; white-space: nowrap; }
      tr { page-break-inside: avoid; break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-info">
        <h1>Relatório de Cronograma, Tarefas & Custos</h1>
        <div class="meta">
          <strong>Projeto:</strong> ${project.name}<br>
          <strong>Cliente:</strong> ${project.client || 'N/A'} | <strong>Responsável:</strong> ${project.responsible || 'N/A'}<br>
          <strong>Data Início Projeto:</strong> ${project.startDate || 'N/A'} | <strong>Data Término Projeto:</strong> ${project.endDate || 'N/A'}<br>
          <strong>Data de Emissão:</strong> ${new Date().toLocaleDateString('pt-BR')}
        </div>
      </div>
      <div class="logos">
        ${companyLogo}
        ${clientLogo}
      </div>
    </div>

    <!-- Summary Cards (Matching Anexo 2) -->
    <div class="summary-grid">
      <div class="card-stat stat-cost">
        <div class="stat-title">💲 Custo Total Estimado do Projeto</div>
        <div class="stat-value cost-val">${formatBRL(totalProjectCost)}</div>
      </div>
      <div class="card-stat stat-time">
        <div class="stat-title">⏱️ Horas de Trabalho Estimadas</div>
        <div class="stat-value time-val">${formatHours(totalProjectHours)} horas</div>
        <div style="font-size: 13px; color: #475569; margin-top: 4px;">De ${schedule.projectStart} a ${schedule.projectFinish}, com ${formatHours(hoursPerWeekOf(project))} horas por semana de cada pessoa</div>
      </div>
    </div>
    ${withoutOwner ? `<p style="color: #b45309; font-weight: 600;">${withoutOwner}</p>` : ''}

    <!-- Table 1: Cost Breakdown by Resource (Matching Anexo 2) -->
    <h2>Detalhamento de Custo por Recurso (Pessoa)</h2>
    <table>
      <thead>
        <tr>
          <th>Nome do Recurso</th>
          <th>Função / Cargo</th>
          <th>Valor / Hora (R$)</th>
          <th>Total Horas Alocadas</th>
          <th>Custo Total (R$)</th>
        </tr>
      </thead>
      <tbody>`;

  resourceBreakdown.forEach(item => {
    htmlContent += `<tr>
      <td><strong>${item.resource.name}</strong></td>
      <td>${item.resource.role || 'Desenvolvedor'}</td>
      <td>${formatBRL(item.resource.hourlyRate)}</td>
      <td>${item.allocatedHours}h</td>
      <td><strong style="color: #059669;">${formatBRL(item.totalCost)}</strong></td>
    </tr>`;
  });

  htmlContent += `</tbody></table>

    <!-- Table 2: Detailed Task Schedule with Cost & Hours -->
    <h2>Detalhamento de Custo e Tempo por Atividade / Tarefa do Projeto</h2>
    <p style="font-size: 11px; color: #64748b;">
      Datas calculadas pelo método do caminho crítico (CPM). Prazo do projeto:
      <strong>${schedule.projectStart}</strong> a <strong>${schedule.projectFinish}</strong>
      (${schedule.totalWorkingDays} dias úteis). Tarefas em <strong style="color:#dc2626;">vermelho</strong> estão no caminho crítico.
    </p>
    <table>
      <thead>
        <tr>
          <th style="width: 45px; text-align: center;">ID</th>
          <th style="width: 28%;">Nome da Atividade</th>
          <th>Recursos Alocados</th>
          <th style="width: 80px; text-align: center;">Predec.</th>
          <th style="width: 90px; text-align: center;">Data Início</th>
          <th style="width: 90px; text-align: center;">Data Término</th>
          <th style="width: 65px; text-align: center;">Horas</th>
          <th style="width: 100px; text-align: right;">Custo Estimado</th>
        </tr>
      </thead>
      <tbody>`;

  tasks.forEach(t => {
    const assignedNames = resources
      .filter(r => t.assignedResourceIds?.includes(r.id))
      .map(r => r.name)
      .join(', ') || 'Nenhum';

    const tHours = t.durationHours || 8;
    const tCost = calculateTaskCost(t);
    const computed = schedule.byId[t.id];
    const predecessors = computed && computed.links.length > 0
      ? computed.links.map(l => formatDependencyLabel(l, l.taskId)).join(', ')
      : '-';

    htmlContent += `<tr${computed?.isCritical ? ' style="color:#dc2626;"' : ''}>
      <td style="text-align: center; white-space: nowrap;"><strong>${t.id}</strong></td>
      <td><strong>${t.name}</strong></td>
      <td>${assignedNames}</td>
      <td style="text-align: center; white-space: nowrap;">${predecessors}</td>
      <td style="text-align: center; white-space: nowrap;">${computed?.start || t.startDate || '-'}</td>
      <td style="text-align: center; white-space: nowrap;">${computed?.finish || t.endDate || '-'}</td>
      <td style="text-align: center; white-space: nowrap;">${tHours}h</td>
      <td style="text-align: right; white-space: nowrap;"><strong style="color: #059669;">${formatBRL(tCost)}</strong></td>
    </tr>`;
  });

  htmlContent += `</tbody></table>

    <h2>Aprovadores & Assinaturas dos Representantes</h2>
    <p style="font-size: 13.5px; color: #475569; margin-bottom: 40px;">
      Por estarem de acordo com as estimativas de tempo, planejamento de recursos e planejamento financeiro detalhados neste Cronograma do Projeto, as partes firmam o seu aceite oficial.
    </p>

    <div style="margin-top: 60px; margin-bottom: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px; page-break-inside: avoid;">
      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.client || 'Cliente / Contratante'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratante</span>
      </div>

      <div style="text-align: center;">
        <div style="border-bottom: 1.5px solid #334155; margin-bottom: 10px; height: 40px;"></div>
        <strong style="display: block; color: #0f172a; font-size: 14px;">${project.responsible || 'Gerente de Projeto / Contratada'}</strong>
        <span style="font-size: 12.5px; color: #64748b; font-weight: 600;">Representante da Contratada</span>
      </div>
    </div>
  </div>
</body>
</html>`;

  return htmlContent;
};

export const exportScheduleToHTML = (project: Project) => {
  const htmlContent = getScheduleHTMLContent(project);
  downloadFile(htmlContent, `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_cronograma.html`, 'text/html;charset=utf-8');
};

export const exportScheduleToPDF = (project: Project) => {
  const htmlContent = getScheduleHTMLContent(project);
  printHTMLDocument(htmlContent);
};

export const exportScheduleToCSV = (project: Project) => {
  const tasks = project.scheduleTasks || [];
  const resources = project.resources || [];
  const schedule = getProjectSchedule(project);
  let csv =
    'ID,Nome da Atividade,Recursos Alocados,Predecessoras,Data Inicio,Data Termino,Duracao Horas,Duracao Dias,Folga Total (dias),Caminho Critico,Prioridade,Status,Custo Estimado (R$)\n';

  tasks.forEach(t => {
    const assignedNames = resources
      .filter(r => t.assignedResourceIds?.includes(r.id))
      .map(r => r.name)
      .join('; ') || 'Nenhum';

    const assignedRes = resources.filter(r => t.assignedResourceIds?.includes(r.id));
    const combinedRate = assignedRes.reduce((acc, r) => acc + r.hourlyRate, 0);
    const tHours = t.durationHours || 8;
    const tCost = combinedRate * tHours;
    const computed = schedule.byId[t.id];
    const predecessors = computed ? computed.links.map(l => formatDependencyLabel(l, l.taskId)).join('; ') : '';

    csv += `"${t.id}","${t.name}","${assignedNames}","${predecessors}","${computed?.start || t.startDate}","${computed?.finish || t.endDate || ''}",${tHours},${computed?.durationDays ?? ''},${computed?.totalSlackDays ?? ''},"${computed?.isCritical ? 'Sim' : 'Nao'}","${t.priority}","${t.status}",${tCost}\n`;
  });

  downloadFile(csv, `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_cronograma.csv`, 'text/csv;charset=utf-8');
};

// ==========================================
// 4. DIAGRAMA DE CLASSES UML (PNG)
// ==========================================
export const exportClassDiagramToPNG = (project: Project, part: 'conceptualModel' | 'classDiagram') => {
  const diagram = project[part];
  if (!diagram?.nodes.length) {
    alert('O diagrama está vazio. Adicione classes antes de exportar.');
    return;
  }
  const [title, suffix] = part === 'conceptualModel' ? ['Modelo Conceitual', 'modelo_conceitual'] : ['Diagrama de Classes', 'diagrama_de_classes'];
  downloadDrawing(classDrawing(paintedClasses(diagram, project.domainModel)), `${title} - ${project.name}`, fileNameOf(project, suffix));
};

export const exportDatabaseModelToPNG = (project: Project) => {
  if (!project.databaseModel?.tables.length) {
    alert('Ainda não há tabelas para exportar.');
    return;
  }
  downloadDrawing(databaseDrawing(project.databaseModel, project.domainModel), `Modelo do Banco - ${project.name}`, fileNameOf(project, 'modelo_do_banco'));
};

/** Rasterizes an SVG at 2x and downloads it as PNG (the SVG itself if the browser can't rasterize it). */
const downloadSvgAsPng = (svg: string, width: number, height: number, fileName: string) => {
  const downloadSvg = () => {
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = svgUrl;
    anchor.download = `${fileName}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(svgUrl);
  };
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        downloadSvg();
        return;
      }
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      const anchor = document.createElement('a');
      anchor.href = canvas.toDataURL('image/png');
      anchor.download = `${fileName}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch (e) {
      console.error('Erro na renderização do Canvas:', e);
      downloadSvg();
    }
  };
  img.onerror = err => {
    console.error('Erro ao carregar SVG para exportação PNG:', err);
    downloadSvg();
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/'/g, '%27').replace(/"/g, '%22')}`;
};

// ==========================================
// 4.1 DIAGRAMA DE OBJETOS UML (PNG)
// ==========================================
export const exportObjectDiagramToPNG = (project: Project) => {
  const data = project.objectDiagram;
  if (!data || data.objects.length === 0) {
    alert('O Diagrama de Objetos está vazio. Gere ou adicione objetos antes de exportar.');
    return;
  }

  // Same boxes, lines and labels as the editor.
  const model = buildClassModel(paintByContext(project.classDiagram, project.domainModel));
  const layout = computeObjectDiagramLayout(model, data);
  const bounds = layout.bounds!;
  const font = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"`;

  const padding = 60;
  const topTitleHeight = 70;
  const startX = Math.floor(bounds.left - padding);
  const startY = Math.floor(bounds.top - padding - topTitleHeight);
  const width = Math.ceil(Math.max(900, bounds.right - bounds.left + padding * 2));
  const height = Math.ceil(Math.max(650, bounds.bottom - bounds.top + padding * 2 + topTitleHeight));

  let linksStr = '';
  let labelsStr = '';
  data.links.forEach(link => {
    const geometry = layout.geometries.get(link.id);
    if (!geometry) return;
    const dash = layout.validLinks.has(link.id) ? '' : 'stroke-dasharray="6 4"';
    linksStr += `<polyline points="${toSvgPoints(geometry)}" fill="none" stroke-linejoin="round" stroke="#334155" stroke-width="1.6" ${dash} />`;
    const label = layout.labels.get(link.id);
    if (label) {
      const { placement, text } = label;
      labelsStr += `<text x="${placement.x}" y="${placement.y}" text-anchor="${placement.anchor}" fill="#1e293b" font-size="11" ${font} stroke="#f8fafc" stroke-width="3" paint-order="stroke">${escapeXML(text)}</text>`;
    }
  });

  let objectsStr = '';
  data.objects.forEach(object => {
    const box = layout.boxes.get(object.id);
    if (!box) return;
    // Inherited from the class, exactly as on screen (see describeObject).
    const textFill = box.fillColor ? getClassFillTextColors(box.fillColor).text : '#1e293b';
    const titleFill = box.fillColor ? textFill : '#0f172a';
    const slots = box.slots
      .map(
        (slot, i) =>
          `<text x="12" y="${OBJECT_HEADER_HEIGHT + 15 + i * OBJECT_SLOT_HEIGHT}" fill="${textFill}" font-size="11" ${font}>${escapeXML(fitSlotText(slot.text, box.width))}</text>`
      )
      .join('');
    objectsStr += `
      <g transform="translate(${object.x}, ${object.y})">
        <rect width="${box.width}" height="${box.height}" fill="${box.fillColor ?? '#ffffff'}" stroke="#334155" stroke-width="1.3" rx="2" ${box.hasClass ? '' : 'stroke-dasharray="5 4"'} />
        <text x="${box.width / 2}" y="17" fill="${titleFill}" font-size="12" font-weight="600" text-anchor="middle" text-decoration="underline" ${font}>${escapeXML(box.title)}</text>
        <line x1="0" y1="${OBJECT_HEADER_HEIGHT}" x2="${box.width}" y2="${OBJECT_HEADER_HEIGHT}" stroke="#334155" stroke-width="1" />
        ${slots}
      </g>`;
  });

  const fullSvgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${startX} ${startY} ${width} ${height}">
    <rect x="${startX}" y="${startY}" width="${width}" height="${height}" fill="#f8fafc" />
    <g transform="translate(${startX + 30}, ${startY + 40})">
      <text fill="#0f172a" font-size="20" font-weight="bold" ${font}>Diagrama de Objetos UML - ${escapeXML(project.name)}</text>
      <text y="20" fill="#64748b" font-size="12" ${font}>Data de Emissão: ${new Date().toLocaleDateString('pt-BR')} | VargasCode CASE</text>
    </g>
    ${linksStr}
    ${objectsStr}
    ${labelsStr}
  </svg>`;

  downloadSvgAsPng(fullSvgStr, width, height, `${project.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_diagrama_objetos`);
};

const fileNameOf = (project: Project, suffix: string): string =>
  [project.name, suffix].map(part => part.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_')).join('_');

const TITLE_HEIGHT = 56;
const MARGIN = 28;

/** The picture of the screen, with a title. */
const downloadDrawing = async (drawing: MermaidDrawing, title: string, fileName: string) => {
  try {
    const picture = await renderMermaid(sourceOf(drawing));
    // The title is measured by the number of letters: a short diagram still fits a long name
    const width = Math.ceil(Math.max(picture.width, title.length * 11) + MARGIN * 2);
    const height = Math.ceil(picture.height + TITLE_HEIGHT + MARGIN * 2);
    const inner = picture.svg.replace(/^<svg([^>]*)>/, (_, attributes: string) => {
      // The style stays: Mermaid keeps the colours there, as variables, and without them every box is black
      const kept = attributes.replace(/\s(?:width|height)="[^"]*"/g, '');
      return `<svg${kept} x="${MARGIN}" y="${TITLE_HEIGHT + MARGIN}" width="${picture.width}" height="${picture.height}">`;
    });
    downloadSvgAsPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="${width}" height="${height}" fill="#f8fafc" />
        <text x="${MARGIN}" y="${MARGIN + 18}" fill="#0f172a" font-size="20" font-weight="bold" font-family="${EXPORT_FONT_FAMILY}">${escapeXML(title)}</text>
        ${inner}
      </svg>`,
      width,
      height,
      fileName
    );
  } catch (error) {
    console.error('Erro ao desenhar o diagrama para o PNG:', error);
    alert('Não foi possível gerar a imagem deste diagrama.');
  }
};

export const exportContextMapToPNG = (project: Project) => {
  const model = project.domainModel;
  if (!model || model.contexts.length === 0) {
    alert('O mapa de contexto está vazio. Defina os contextos no Modelo de Domínio antes de exportar.');
    return;
  }
  downloadDrawing(mapDrawing(model), `Mapa de Contexto - ${project.name}`, fileNameOf(project, 'mapa_de_contexto'));
};

export const exportStateMachineToPNG = (project: Project, machine: StateMachine) => {
  if (machine.states.length === 0) {
    alert('Esta entidade ainda não tem estados.');
    return;
  }
  downloadDrawing(stateDrawing(machine), `Estados de ${machine.entity} - ${project.name}`, fileNameOf(project, `estados_${machine.entity}`));
};

// ==========================================
// 5. DIAGRAMA DE CASOS DE USO (PNG)
// ==========================================
export const exportUseCaseDiagramToPNG = (project: Project) => {
  if (!project.useCaseDiagram?.nodes.length) {
    alert('O Diagrama de Casos de Uso está vazio. Adicione elementos no diagrama antes de exportar.');
    return;
  }
  downloadDrawing(drawingOfUseCases(project.useCaseDiagram), `Diagrama de Casos de Uso - ${project.name}`, fileNameOf(project, 'diagrama_de_casos_de_uso'));
};
