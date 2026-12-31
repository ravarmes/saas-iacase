import React from 'react';
import { useProject } from '../../context/ProjectContext';
import {
  exportRequirementsToHTML,
  exportRequirementsToPDF,
  exportUseCasesToHTML,
  exportUseCasesToPDF,
  exportScheduleToHTML,
  exportScheduleToPDF,
  exportScheduleToCSV,
  exportClassDiagramToPNG,
  exportContextMapToPNG,
  exportDatabaseModelToPNG,
  exportObjectDiagramToPNG,
  exportStateMachineToPNG,
  exportUseCaseDiagramToPNG
} from '../../services/exportService';
import { X, Download, FileText, FileSpreadsheet, Calendar, Network, GitFork, Map as MapIcon } from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const { activeProject } = useProject();

  if (!isOpen || !activeProject) return null;
  const { contexts = [], stateMachines = [] } = activeProject.domainModel || {};

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '640px', padding: '1.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Download size={22} color="var(--accent-primary)" />
            <h3 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
              Exportar Documentação & Artefatos
            </h3>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} style={{ padding: '0.25rem' }}>
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
          Projeto Selecionado: <strong>{activeProject.name}</strong>. Escolha os artefatos e os formatos de arquivo para download.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Option 1: Requirements Document */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: '#818cf8' }}>
                <FileText size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Documento de Requisitos</h4>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                  RFs, RNFs, Regras de Negócio e Formulários Protótipo HTML
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => exportRequirementsToHTML(activeProject)}
              >
                HTML (Web)
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => exportRequirementsToPDF(activeProject)}
              >
                PDF
              </button>
            </div>
          </div>

          {/* Option 2: Use Cases Document */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ background: 'rgba(6, 182, 212, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: '#38bdf8' }}>
                <FileSpreadsheet size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Documento de Casos de Uso</h4>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                  Especificações de DCUs com fluxos numerados e critérios de aceite
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => exportUseCasesToHTML(activeProject)}
              >
                HTML (Web)
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => exportUseCasesToPDF(activeProject)}
              >
                PDF
              </button>
            </div>
          </div>

          {/* Option 3: Use Case Diagram */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: '#34d399' }}>
                <GitFork size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Diagrama de Casos de Uso</h4>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                  Visualização de atores, casos de uso, fronteiras e relações
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => exportUseCaseDiagramToPNG(activeProject)}
                style={{ background: '#10b981', borderColor: '#10b981' }}
              >
                PNG (Imagem)
              </button>
            </div>
          </div>

          {/* The Domain Model only exists in projects that wrote one */}
          {(contexts.length > 0 || stateMachines.length > 0) && (
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: 'var(--accent-primary)' }}>
                  <MapIcon size={20} />
                </div>
                <div>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Modelo de Domínio</h4>
                  <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>Mapa de contexto e estados das entidades</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {contexts.length > 0 && (
                  <button className="btn btn-primary btn-sm" onClick={() => exportContextMapToPNG(activeProject)}>Mapa (PNG)</button>
                )}
                {stateMachines.filter(({ states }) => states.length > 0).map(machine => (
                  <button key={machine.id} className="btn btn-outline btn-sm" onClick={() => exportStateMachineToPNG(activeProject, machine)}>
                    {machine.entity} (PNG)
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Option 4: UML Class Diagram */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: '#34d399' }}>
                <Network size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Diagrama de Classes UML</h4>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                  Visualização de classes, atributos, métodos e associações
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => exportClassDiagramToPNG(activeProject, 'classDiagram')}
                style={{ background: '#10b981', borderColor: '#10b981' }}
              >
                PNG (Imagem)
              </button>
              {!!activeProject.databaseModel?.tables.length && (
                <button className="btn btn-outline btn-sm" onClick={() => exportDatabaseModelToPNG(activeProject)}>
                  Modelo do Banco (PNG)
                </button>
              )}
              {activeProject.conceptualModel.nodes.length > 0 && (
                <button className="btn btn-outline btn-sm" onClick={() => exportClassDiagramToPNG(activeProject, 'conceptualModel')}>
                  Modelo Conceitual (PNG)
                </button>
              )}
              {/* The object diagram only exists once opened from the class diagram */}
              {activeProject.objectDiagram && activeProject.objectDiagram.objects.length > 0 && (
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => exportObjectDiagramToPNG(activeProject)}
                  title="Diagrama de Objetos gerado a partir do Diagrama de Classes"
                >
                  Objetos (PNG)
                </button>
              )}
            </div>
          </div>

          {/* Option 5: Schedule / Tasks & Costs */}
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ background: 'rgba(245, 158, 11, 0.15)', padding: '0.6rem', borderRadius: 'var(--radius-sm)', color: '#fbbf24' }}>
                <Calendar size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Cronograma & Tarefas</h4>
                <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                  Relatório de custos, recursos e atividades
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => exportScheduleToHTML(activeProject)}
              >
                HTML (Web)
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => exportScheduleToPDF(activeProject)}
              >
                PDF
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => exportScheduleToCSV(activeProject)}
              >
                CSV (Excel)
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
          <button className="btn btn-outline" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
