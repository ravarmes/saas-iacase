import React from 'react';
import { useProject } from '../../context/ProjectContext';
import { requirementIdsOfTask } from '../../utils/requirementPlan';
import { Link2, CheckCircle2, AlertCircle, FileText, Layers, Clock } from 'lucide-react';

export const TraceabilityView: React.FC = () => {
  const { activeProject } = useProject();

  if (!activeProject) return null;

  const reqs = activeProject.requirementsDoc?.functionalCategories.flatMap(c => c.requirements) || [];
  const useCases = activeProject.useCases || [];
  const ucNodes = activeProject.useCaseDiagram?.nodes || [];
  const tasks = activeProject.scheduleTasks || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '3rem' }}>
      {/* Banner */}
      <div className="banner-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderLeftColor: 'var(--accent-purple)' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
            <Link2 size={22} color="var(--accent-purple)" />
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
              Matriz de Rastreabilidade Integrada
            </h2>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Matriz cruzada para verificação de cobertura: Requisitos &lt;--&gt; Casos de Uso &lt;--&gt; Diagramas &lt;--&gt; Cronograma.
          </p>
        </div>
      </div>

      {/* Coverage Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', color: '#818cf8' }}>
            <FileText size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total Requisitos</span>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{reqs.length}</h3>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ background: 'rgba(6, 182, 212, 0.15)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', color: '#38bdf8' }}>
            <Layers size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total Casos de Uso</span>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{useCases.length}</h3>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ background: 'rgba(16, 185, 129, 0.15)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', color: '#34d399' }}>
            <Clock size={24} />
          </div>
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Tarefas Cronograma</span>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{tasks.length}</h3>
          </div>
        </div>
      </div>

      {/* Cross Matrix Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1rem 1.25rem', background: 'var(--bg-tertiary)', borderBottom: '1px solid var(--border-color)' }}>
          <strong style={{ fontSize: '1rem' }}>Matriz de Cobertura de Engenharia</strong>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-primary)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ padding: '0.75rem 1rem', width: '90px' }}>ID RF</th>
              <th style={{ padding: '0.75rem 1rem' }}>Requisito Funcional</th>
              <th style={{ padding: '0.75rem 1rem' }}>Caso de Uso Especificado</th>
              <th style={{ padding: '0.75rem 1rem' }}>Elemento no Diagrama UML</th>
              <th style={{ padding: '0.75rem 1rem' }}>Tarefa no Cronograma</th>
              <th style={{ padding: '0.75rem 1rem', width: '100px', textAlign: 'center' }}>Status Cobertura</th>
            </tr>
          </thead>
          <tbody>
            {reqs.map(req => {
              // Find linked use cases
              const linkedUCs = useCases.filter(uc => uc.linkedRequirementIds?.includes(req.id));
              // Find diagram node
              const linkedNodes = ucNodes.filter(n => linkedUCs.some(uc => uc.id === n.linkedEntityId));
              // Find schedule task
              const linkedTasks = tasks.filter(t => requirementIdsOfTask(t).includes(req.id));

              const isCovered = linkedUCs.length > 0 && linkedTasks.length > 0;

              return (
                <tr key={req.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <span className="badge badge-purple" style={{ fontFamily: 'var(--font-mono)' }}>
                      {req.id}
                    </span>
                  </td>

                  <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>
                    {req.name}
                  </td>

                  <td style={{ padding: '0.75rem 1rem' }}>
                    {linkedUCs.length > 0 ? (
                      linkedUCs.map(uc => (
                        <span key={uc.id} className="badge badge-primary" style={{ marginRight: '0.35rem' }}>
                          {uc.id} - {uc.name}
                        </span>
                      ))
                    ) : (
                      <span style={{ color: 'var(--accent-warning)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                        Sem UC vinculado
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '0.75rem 1rem' }}>
                    {linkedNodes.length > 0 ? (
                      linkedNodes.map(n => (
                        <span key={n.id} className="badge badge-purple" style={{ marginRight: '0.35rem' }}>
                          {n.label}
                        </span>
                      ))
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        N/A
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '0.75rem 1rem' }}>
                    {linkedTasks.length > 0 ? (
                      linkedTasks.map(t => (
                        <span key={t.id} className="badge badge-success" style={{ marginRight: '0.35rem' }}>
                          {activeProject.resources.filter(r => t.assignedResourceIds?.includes(r.id)).map(r => r.name).join(', ') || 'Alocado'} ({t.status})
                        </span>
                      ))
                    ) : (
                      <span style={{ color: 'var(--accent-danger)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                        Sem tarefa agendada
                      </span>
                    )}
                  </td>

                  <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                    {req.postponed ? (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>Fica para depois</span>
                    ) : isCovered ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--accent-success)', fontSize: '0.8rem', fontWeight: 600 }}>
                        <CheckCircle2 size={16} />
                        <span>Coberto</span>
                      </div>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--accent-warning)', fontSize: '0.8rem', fontWeight: 600 }}>
                        <AlertCircle size={16} />
                        <span>Parcial</span>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
