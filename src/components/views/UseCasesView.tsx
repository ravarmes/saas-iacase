import React, { useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { UseCase, AlternativeFlow, FlowStep } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { changeConditions, computeHierarchicalStepLabels, renumberUseCase, primaryActorOf, secondaryActorsOf, withActors, withPrimaryActor, type ConditionField } from '../../utils/useCaseUtils';
import { DEFAULT_FLOW_STEP, DEFAULT_FLOW_TITLE, moveLegacyCriteria, nextUseCaseNumber } from '../../utils/acceptanceCriteria';
import { addPlannedUseCases, planUseCases, requirementIdsOfUseCase } from '../../utils/requirementPlan';
import { BufferedTextArea } from '../common/BufferedTextInput';
import { GrowingInput } from '../common/GrowingInput';
import { ContextPicker } from '../common/ContextPicker';
import { RequirementPicker } from '../common/RequirementPicker';
import { SlicePlanDialog } from '../common/SlicePlanDialog';
import { AcceptanceCriteriaCard } from './AcceptanceCriteriaCard';
import {
  Plus,
  Trash2,
  ListOrdered,
  GitBranch,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Sparkles,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export const UseCasesView: React.FC = () => {
  const { activeProject, updateUseCases } = useProject();

  if (!activeProject) return null;

  const useCases = activeProject.useCases;
  const [selectedUseCaseId, setSelectedUseCaseId] = useState<string | null>(
    useCases[0]?.id || null
  );

  const [draggedMainIndex, setDraggedMainIndex] = useState<number | null>(null);
  const [draggedAltInfo, setDraggedAltInfo] = useState<{ altId: string; index: number } | null>(null);

  const activeUseCase = useCases.find(uc => uc.id === selectedUseCaseId) || useCases[0] || null;

  const teamMembers = Array.from(
    new Set([
      ...(activeProject.resources || []).map(r => r.name),
      activeProject.responsible
    ].filter(Boolean))
  ) as string[];

  const [isPlanOpen, setIsPlanOpen] = useState(false);

  const handlePlanUseCases = () => {
    if (!activeProject.requirementsDoc?.functionalCategories.some(c => c.requirements.length > 0)) {
      alert('O Documento de Requisitos ainda não tem requisitos funcionais. Gere-os primeiro: é deles que saem os casos de uso.');
      return;
    }
    const next = planUseCases(activeProject);
    if (next.create.length === 0 && next.extend.length === 0) {
      alert('Todo requisito funcional já tem um caso de uso.');
      return;
    }
    setIsPlanOpen(true);
  };

  const handleCreatePlanned = (chosenKeys: string[]) => {
    const updated = addPlannedUseCases(useCases, planUseCases(activeProject), chosenKeys, activeProject.lastUseCaseNumber);
    updateUseCases(updated);
    if (updated.length > useCases.length) setSelectedUseCaseId(updated[useCases.length].id);
    setIsPlanOpen(false);
  };

  const renderPlan = () => {
    const plan = planUseCases(activeProject);
    const { withoutRequirements } = plan;
    return (
      <SlicePlanDialog
        title="Gerar Casos de Uso por Requisitos"
        itemsLabel="casos de uso"
        plan={plan}
        notes={
          withoutRequirements.length > 0
            ? [
                `Estes casos de uso não dizem que requisitos atendem: ${withoutRequirements.join(', ')}. Se algum da lista acima já é um deles, ` +
                  'cancele, marque os requisitos dele em Requisitos Atendidos e clique de novo no botão. Assim ele não aparece em dobro.'
              ]
            : []
        }
        onConfirm={handleCreatePlanned}
        onClose={() => setIsPlanOpen(false)}
      />
    );
  };

  // Helper function to calculate alternative flow code (e.g. 1a, 5.1a, 5a)
  const calculateAltFlowCode = (refStep: number, currentAltId: string, allAlts: AlternativeFlow[], mainSteps?: FlowStep[]): string => {
    let prefix = String(refStep);
    if (mainSteps && mainSteps.length > 0) {
      const computed = computeHierarchicalStepLabels(mainSteps);
      const matched = computed.find(s => s.stepNumber === refStep);
      if (matched) {
        prefix = matched.displayLabel;
      }
    }
    const sameStepAlts = allAlts.filter(a => (a.refStepNumber || 1) === refStep);
    const index = sameStepAlts.findIndex(a => a.id === currentAltId);
    const letter = String.fromCharCode(97 + (index >= 0 ? index : sameStepAlts.length)); // 'a', 'b', 'c'...
    return `${prefix}${letter}`;
  };

  // Handlers to modify active use case
  const handleUpdateActiveUseCase = (updated: UseCase) => {
    updateUseCases(changeById(useCases, updated.id, () => updated));
  };

  // For buffered fields, whose text may be saved after a colleague's snapshot has replaced the list
  const handleChangeActiveUseCase = (change: (useCase: UseCase) => UseCase) => {
    if (!activeUseCase) return;
    const { id } = activeUseCase;
    updateUseCases(current => changeById(current, id, change));
  };

  const handleChangeConditions = (field: ConditionField, text: string) =>
    handleChangeActiveUseCase(uc => changeConditions(uc, field, text));

  const handleCreateUseCase = () => {
    const idSeq = String(nextUseCaseNumber(useCases, activeProject.lastUseCaseNumber)).padStart(2, '0');
    const newId = `DCU${idSeq}`;
    const newUC: UseCase = {
      id: newId,
      code: `UC${idSeq}`,
      name: 'Novo Caso de Uso',
      summary: 'Descrição sucinta do objetivo do ator ao utilizar este caso de uso.',
      actors: ['Usuário'],
      preConditions: [],
      postConditions: [],
      mainFlow: [
        { stepNumber: 1, action: 'O ator inicia a funcionalidade.' },
        { stepNumber: 2, action: 'O sistema solicita as informações.' },
        { stepNumber: 3, action: 'O ator fornece os dados e confirma.' },
        { stepNumber: 4, action: 'O sistema valida e salva o registro.' }
      ],
      alternativeFlows: [],
      linkedRequirementIds: []
    };
    updateUseCases([...useCases, newUC]);
    setSelectedUseCaseId(newId);
  };

  const handleDeleteUseCase = (index: number, name: string) => {
    if (confirm(`Excluir o caso de uso "${name}"?`)) {
      // By position: old projects may have two use cases with the same id, and only one is being deleted.
      const remaining = useCases.filter((_, i) => i !== index);
      updateUseCases(remaining);
      setSelectedUseCaseId(remaining[0]?.id || null);
    }
  };

  const handleRenumberUseCase = (index: number) => {
    const renumbered = renumberUseCase(useCases, index, activeProject.lastUseCaseNumber);
    updateUseCases(renumbered);
    setSelectedUseCaseId(renumbered[index].id);
  };

  // Step Reordering Handlers (Drag & Drop / Move Up & Down)
  const handleMoveMainStep = (fromIndex: number, toIndex: number) => {
    if (!activeUseCase || toIndex < 0 || toIndex >= activeUseCase.mainFlow.length || fromIndex === toIndex) return;
    const steps = [...activeUseCase.mainFlow];
    const [moved] = steps.splice(fromIndex, 1);
    steps.splice(toIndex, 0, moved);
    const renumbered = steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
    handleUpdateActiveUseCase({ ...activeUseCase, mainFlow: renumbered });
  };

  const handleMoveAltStep = (altId: string, fromIndex: number, toIndex: number) => {
    if (!activeUseCase || fromIndex === toIndex) return;
    const updatedAlt = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id === altId) {
        if (toIndex < 0 || toIndex >= alt.steps.length) return alt;
        const steps = [...alt.steps];
        const [moved] = steps.splice(fromIndex, 1);
        steps.splice(toIndex, 0, moved);
        const renumbered = steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
        return { ...alt, steps: renumbered };
      }
      return alt;
    });
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updatedAlt });
  };

  // Main flow step management
  const handleAddMainStep = () => {
    if (!activeUseCase) return;
    const nextNum = activeUseCase.mainFlow.length + 1;
    const newSteps = [...activeUseCase.mainFlow, { stepNumber: nextNum, action: 'Novo passo do fluxo principal.' }];
    handleUpdateActiveUseCase({ ...activeUseCase, mainFlow: newSteps });
  };

  const handleUpdateMainStep = (index: number, text: string) => {
    if (!activeUseCase) return;
    const newSteps = activeUseCase.mainFlow.map((s, i) => (i === index ? { ...s, action: text } : s));
    handleUpdateActiveUseCase({ ...activeUseCase, mainFlow: newSteps });
  };

  const handleDeleteMainStep = (index: number) => {
    if (!activeUseCase) return;
    const remaining = activeUseCase.mainFlow.filter((_, i) => i !== index);
    const renumbered = remaining.map((s, i) => ({ ...s, stepNumber: i + 1 }));
    handleUpdateActiveUseCase({ ...activeUseCase, mainFlow: renumbered });
  };

  const handleIndentMainStep = (index: number, delta: number) => {
    if (!activeUseCase) return;
    const steps = [...activeUseCase.mainFlow];
    const currentLevel = steps[index].level || 0;
    const newLevel = Math.max(0, currentLevel + delta);

    if (index === 0 && newLevel > 0) return;
    const prevLevel = index > 0 ? (steps[index - 1].level || 0) : 0;
    if (newLevel > prevLevel + 1) return;

    steps[index] = { ...steps[index], level: newLevel };
    handleUpdateActiveUseCase({ ...activeUseCase, mainFlow: steps });
  };

  const handleIndentAltStep = (altId: string, stepIndex: number, delta: number) => {
    if (!activeUseCase) return;
    const updatedAlts = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id === altId) {
        const steps = [...alt.steps];
        const currentLevel = steps[stepIndex].level || 0;
        const newLevel = Math.max(0, currentLevel + delta);
        if (stepIndex === 0 && newLevel > 0) return alt;
        const prevLevel = stepIndex > 0 ? (steps[stepIndex - 1].level || 0) : 0;
        if (newLevel > prevLevel + 1) return alt;
        steps[stepIndex] = { ...steps[stepIndex], level: newLevel };
        return { ...alt, steps };
      }
      return alt;
    });
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updatedAlts });
  };

  // Alternative flows management
  const handleAddAltFlow = () => {
    if (!activeUseCase) return;
    const newAltId = `FA${Date.now()}`;
    const refStep = 1;
    const code = calculateAltFlowCode(refStep, newAltId, [...activeUseCase.alternativeFlows, { id: newAltId, code: '', refStepNumber: refStep, title: '', steps: [] }], activeUseCase.mainFlow);

    const newAlt: AlternativeFlow = {
      id: newAltId,
      code,
      refStepNumber: refStep,
      title: DEFAULT_FLOW_TITLE,
      steps: [{ stepNumber: 1, action: DEFAULT_FLOW_STEP }]
    };

    handleUpdateActiveUseCase({
      ...activeUseCase,
      alternativeFlows: [...activeUseCase.alternativeFlows, newAlt]
    });
  };

  const handleDeleteAltFlow = (altId: string) => {
    if (!activeUseCase) return;
    const remaining = activeUseCase.alternativeFlows.filter(a => a.id !== altId);
    // Without recoding, deleting 3a and adding a flow on the same step produced two flows named 3b.
    // All of them, and not only those of the same step: old projects used another rule for substeps.
    const reCoded = remaining.map(alt => ({
      ...alt,
      code: calculateAltFlowCode(alt.refStepNumber || 1, alt.id, remaining, activeUseCase.mainFlow)
    }));
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: reCoded });
  };

  const handleUpdateAltRefStep = (altId: string, newRefStep: number) => {
    if (!activeUseCase) return;
    const updatedAlt = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id === altId) {
        return { ...alt, refStepNumber: newRefStep };
      }
      return alt;
    });

    // Recalculate codes for all alternative flows
    const reCoded = updatedAlt.map(alt => {
      const code = calculateAltFlowCode(alt.refStepNumber || 1, alt.id, updatedAlt, activeUseCase.mainFlow);
      return { ...alt, code };
    });

    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: reCoded });
  };

  const handleAddAltStep = (altId: string) => {
    if (!activeUseCase) return;
    const updatedAlt = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id === altId) {
        return {
          ...alt,
          steps: [...alt.steps, { stepNumber: alt.steps.length + 1, action: 'Novo passo alternativo.' }]
        };
      }
      return alt;
    });
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updatedAlt });
  };

  const handleDeleteAltStep = (altId: string, index: number) => {
    if (!activeUseCase) return;
    const updatedAlt = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id !== altId) return alt;
      const steps = alt.steps.filter((_, i) => i !== index).map((s, i) => ({ ...s, stepNumber: i + 1 }));
      return { ...alt, steps };
    });
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updatedAlt });
  };

  const handleUpdateAltStep = (altId: string, index: number, text: string) => {
    if (!activeUseCase) return;
    const updatedAlt = activeUseCase.alternativeFlows.map(alt => {
      if (alt.id === altId) {
        const steps = alt.steps.map((s, i) => (i === index ? { ...s, action: text } : s));
        return { ...alt, steps };
      }
      return alt;
    });
    handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updatedAlt });
  };

  return (
    <div style={{ display: 'flex', gap: '1.5rem', height: 'calc(100vh - 120px)' }}>
      {/* Sidebar List of DCUs */}
      <div
        className="glass-panel"
        style={{
          width: '300px',
          display: 'flex',
          flexDirection: 'column',
          padding: '1rem',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <button
            className="btn btn-generator btn-sm"
            onClick={handlePlanUseCases}
            style={{ width: '100%', justifyContent: 'center' }}
            title="Mostra os casos de uso que os requisitos pedem e cria os que você escolher, já ligados aos requisitos"
          >
            <Sparkles size={14} />
            <span>Gerar Casos de Uso por Requisitos</span>
          </button>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.2rem' }}>
            <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              Casos de Uso ({useCases.length})
            </span>
            <button className="btn btn-primary btn-sm" onClick={handleCreateUseCase}>
              <Plus size={14} />
              <span>Novo DCU</span>
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {useCases.map((uc, index) => {
            const isSelected = uc === activeUseCase;
            const isRepeated = useCases.findIndex(other => other.id === uc.id) < index;
            return (
              <div
                key={isRepeated ? `${uc.id}-${index}` : uc.id}
                onClick={() => setSelectedUseCaseId(uc.id)}
                style={{
                  padding: '0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid',
                  borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-color)',
                  background: isSelected ? 'var(--bg-active-pill)' : 'var(--bg-secondary)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <span className="badge badge-purple" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
                    {uc.id}
                  </span>
                  <button
                    className="btn btn-danger btn-sm"
                    style={{ padding: '0.15rem' }}
                    onClick={e => {
                      e.stopPropagation();
                      handleDeleteUseCase(index, uc.name);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                  {uc.name}
                </h4>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Atores: {uc.actors.join(', ')}
                </span>
                {isRepeated && (
                  <button
                    className="btn btn-outline btn-sm"
                    style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem' }}
                    title="Dois casos de uso têm este número, e os testes não saberiam qual é qual"
                    onClick={e => {
                      e.stopPropagation();
                      handleRenumberUseCase(index);
                    }}
                  >
                    Número repetido: dar outro
                  </button>
                )}
              </div>
            );
          })}

          {useCases.length === 0 && (
            <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem 1rem', fontSize: '0.85rem' }}>
              Nenhum caso de uso cadastrado. Clique acima para criar um.
            </div>
          )}
        </div>
      </div>

      {/* Main Detail View & Editor */}
      {activeUseCase ? (
        <div
          className="glass-panel"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5rem'
          }}
        >
          {/* Header Card */}
          <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <span className="badge badge-primary" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                {activeUseCase.id} ({activeUseCase.code})
              </span>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 700 }}>
                Especificação do Caso de Uso
              </h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'flex-start' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Nome do Caso de Uso</label>
                  <input
                    type="text"
                    className="form-input"
                    style={{ fontSize: '1.05rem', fontWeight: 600 }}
                    value={activeUseCase.name}
                    onChange={e => handleUpdateActiveUseCase({ ...activeUseCase, name: e.target.value })}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Responsável pela Elaboração</label>
                  <input
                    type="text"
                    list="team-members-datalist"
                    className="form-input"
                    placeholder="Ex: Thiago Mesquita"
                    value={activeUseCase.author || ''}
                    onChange={e => handleUpdateActiveUseCase({ ...activeUseCase, author: e.target.value })}
                  />
                </div>
              </div>

              {teamMembers.length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '-0.25rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Sugestões para Responsável:</span>
                  {teamMembers.map((member, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.725rem', height: 'auto', background: 'var(--bg-primary)' }}
                      onClick={() => handleUpdateActiveUseCase({ ...activeUseCase, author: member })}
                    >
                      + {member}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section: Contexto Delimitado */}
          <div className="form-group">
            <span className="form-label">Contexto Delimitado</span>
            <ContextPicker
              key={activeUseCase.id}
              label="Contexto delimitado do caso de uso"
              title="O contexto do modelo de domínio a que o caso de uso pertence"
              emptyText="Escolha o contexto…"
              value={activeUseCase.context}
              onChange={context => handleChangeActiveUseCase(uc => ({ ...uc, context }))}
              style={{ width: '100%', fontSize: undefined, padding: undefined }}
            />
          </div>

          <div className="form-group">
            <span className="form-label">Requisitos Atendidos</span>
            <RequirementPicker
              key={activeUseCase.id}
              requirementsDoc={activeProject.requirementsDoc}
              value={requirementIdsOfUseCase(activeProject, activeUseCase)}
              onToggle={(id, isLinked) =>
                handleChangeActiveUseCase(uc => ({
                  ...uc,
                  linkedRequirementIds: [...(uc.linkedRequirementIds || []).filter(other => other !== id), ...(isLinked ? [id] : [])].sort()
                }))
              }
            />
          </div>

          {/* Section: Sumário e Atores */}
          <div className="form-group">
            <label className="form-label">Sumário / Breve Descrição</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={activeUseCase.summary}
              onChange={e => handleUpdateActiveUseCase({ ...activeUseCase, summary: e.target.value })}
              placeholder="Declaração sucinta do objetivo do ator..."
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
                Ator Primário
              </label>
              <input
                type="text"
                list="system-users-datalist"
                className="form-input"
                value={primaryActorOf(activeUseCase)}
                onChange={e => handleUpdateActiveUseCase(withActors(activeUseCase, e.target.value, secondaryActorsOf(activeUseCase)))}
                onBlur={() => {
                  const settled = withPrimaryActor(activeUseCase, primaryActorOf(activeUseCase));
                  if (settled.secondaryActor !== secondaryActorsOf(activeUseCase)) handleUpdateActiveUseCase(settled);
                }}
                placeholder="Ex: Atendente, Cliente..."
              />
              {(activeProject.team || []).length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>Sugestões:</span>
                  {activeProject.team.map((user, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem', height: 'auto' }}
                      onClick={() => handleUpdateActiveUseCase(withPrimaryActor(activeUseCase, user))}
                    >
                      + {user}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600, color: 'var(--accent-secondary)' }}>
                Ator Secundário
              </label>
              <input
                type="text"
                list="system-users-datalist"
                className="form-input"
                value={secondaryActorsOf(activeUseCase)}
                onChange={e => handleUpdateActiveUseCase(withActors(activeUseCase, primaryActorOf(activeUseCase), e.target.value))}
                placeholder="Ex: Gerente, Sistema"
              />
              {(activeProject.team || []).length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.35rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>Sugestões:</span>
                  {activeProject.team.map((user, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem', height: 'auto' }}
                      onClick={() => {
                        const others = secondaryActorsOf(activeUseCase).split(',').map(actor => actor.trim()).filter(actor => actor && actor !== user);
                        handleUpdateActiveUseCase(withActors(activeUseCase, primaryActorOf(activeUseCase), [...others, user].join(', ')));
                      }}
                    >
                      + {user}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section: Pré e Pós Condições */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Pré-Condições</label>
              <BufferedTextArea
                key={activeUseCase.id}
                className="form-textarea"
                rows={2}
                value={(activeUseCase.preConditions || []).join('\n')}
                onCommit={text => handleChangeConditions('preConditions', text)}
                placeholder="Uma por linha..."
              />
            </div>

            <div className="form-group">
              <label className="form-label">Pós-Condições</label>
              <BufferedTextArea
                key={activeUseCase.id}
                className="form-textarea"
                rows={2}
                value={(activeUseCase.postConditions || []).join('\n')}
                onCommit={text => handleChangeConditions('postConditions', text)}
                placeholder="Uma por linha..."
              />
            </div>
          </div>

          {/* Section: Fluxo Principal */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ListOrdered size={18} />
                <span>Fluxo Principal de Execução</span>
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={handleAddMainStep}>
                <Plus size={14} />
                <span>Adicionar Passo</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {(() => {
                const computedMainSteps = computeHierarchicalStepLabels(activeUseCase.mainFlow);
                return computedMainSteps.map((step, idx) => {
                  const level = step.level || 0;
                  const prevLevel = idx > 0 ? (activeUseCase.mainFlow[idx - 1].level || 0) : 0;
                  const canIndent = idx > 0 && level <= prevLevel;
                  const canUnindent = level > 0;

                  return (
                    <div
                      key={idx}
                      draggable
                      onDragStart={() => setDraggedMainIndex(idx)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => {
                        if (draggedMainIndex !== null) {
                          handleMoveMainStep(draggedMainIndex, idx);
                          setDraggedMainIndex(null);
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.2rem 0.4rem',
                        marginLeft: `${level * 1.5}rem`,
                        borderRadius: 'var(--radius-sm)',
                        background: draggedMainIndex === idx ? 'var(--bg-active-pill)' : level > 0 ? 'rgba(0,0,0,0.02)' : 'transparent',
                        border: level > 0 ? '1px dashed var(--accent-primary)' : '1px dashed var(--border-color)',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ color: 'var(--text-muted)', cursor: 'grab', display: 'flex', alignItems: 'center' }} title="Arrastar para reordenar passo">
                        <GripVertical size={16} />
                      </div>

                      <span
                        style={{
                          minWidth: level > 0 ? '36px' : '26px',
                          height: '26px',
                          padding: '0 6px',
                          borderRadius: level > 0 ? '12px' : '50%',
                          background: level > 0 ? 'var(--accent-secondary)' : 'var(--accent-primary)',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          flexShrink: 0
                        }}
                      >
                        {step.displayLabel}
                      </span>

                      {/* Recuo discreto (subpassos) */}
                      <div style={{ display: 'flex', gap: '0.15rem' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ padding: '0.15rem 0.3rem', opacity: canUnindent ? 1 : 0.4 }}
                          onClick={() => handleIndentMainStep(idx, -1)}
                          disabled={!canUnindent}
                          title="Diminuir recuo (Nível principal)"
                        >
                          <ChevronLeft size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ padding: '0.15rem 0.3rem', opacity: canIndent ? 1 : 0.4 }}
                          onClick={() => handleIndentMainStep(idx, 1)}
                          disabled={!canIndent}
                          title="Aumentar recuo (Criar subpasso)"
                        >
                          <ChevronRight size={13} />
                        </button>
                      </div>

                      <GrowingInput aria-label={`Passo ${idx + 1} do fluxo principal`} value={step.action} onChange={text => handleUpdateMainStep(idx, text)} />

                      <div style={{ display: 'flex', gap: '0.2rem' }}>
                        <button
                          className="btn btn-outline btn-sm"
                          style={{ padding: '0.25rem' }}
                          onClick={() => handleMoveMainStep(idx, idx - 1)}
                          disabled={idx === 0}
                          title="Mover Passo Para Cima"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          style={{ padding: '0.25rem' }}
                          onClick={() => handleMoveMainStep(idx, idx + 1)}
                          disabled={idx === activeUseCase.mainFlow.length - 1}
                          title="Mover Passo Para Baixo"
                        >
                          <ArrowDown size={13} />
                        </button>
                      </div>

                      <button
                        className="btn btn-danger btn-sm"
                        style={{ padding: '0.35rem' }}
                        onClick={() => handleDeleteMainStep(idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Section: Fluxos Alternativos */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-warning)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <GitBranch size={18} />
                <span>Fluxos Alternativos / Exceções</span>
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={handleAddAltFlow}>
                <Plus size={14} />
                <span>Novo Fluxo Alternativo</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {activeUseCase.alternativeFlows.map(alt => {
                const currentCode = alt.code || calculateAltFlowCode(alt.refStepNumber || 1, alt.id, activeUseCase.alternativeFlows, activeUseCase.mainFlow);

                return (
                  <div
                    key={alt.id}
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '1rem',
                      background: 'var(--bg-primary)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
                        <span className="badge badge-warning" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', fontWeight: 700 }}>
                          [{currentCode}]
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Passo do Fluxo Principal:
                          </span>
                          <select
                            className="form-select"
                            style={{ minWidth: '100px', padding: '0.2rem 0.4rem', fontSize: '0.825rem' }}
                            value={alt.refStepNumber || 1}
                            onChange={e => handleUpdateAltRefStep(alt.id, Number(e.target.value))}
                          >
                            {computeHierarchicalStepLabels(activeUseCase.mainFlow).map(step => (
                              <option key={step.stepNumber} value={step.stepNumber}>
                                Passo {step.displayLabel}
                              </option>
                            ))}
                          </select>
                        </div>

                        <GrowingInput
                          aria-label={`Título do fluxo ${currentCode}`}
                          style={{ fontWeight: 600, flex: 1, minWidth: '180px' }}
                          value={alt.title}
                          onChange={title => {
                            const updated = activeUseCase.alternativeFlows.map(a => (a.id === alt.id ? { ...a, title } : a));
                            handleUpdateActiveUseCase({ ...activeUseCase, alternativeFlows: updated });
                          }}
                        />
                      </div>

                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteAltFlow(alt.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
                      {(() => {
                        const computedAltSteps = computeHierarchicalStepLabels(alt.steps, currentCode);
                        return computedAltSteps.map((s, sIdx) => {
                          const level = s.level || 0;
                          const prevLevel = sIdx > 0 ? (alt.steps[sIdx - 1].level || 0) : 0;
                          const canIndent = sIdx > 0 && level <= prevLevel;
                          const canUnindent = level > 0;

                          return (
                            <div
                              key={sIdx}
                              draggable
                              onDragStart={() => setDraggedAltInfo({ altId: alt.id, index: sIdx })}
                              onDragOver={e => e.preventDefault()}
                              onDrop={() => {
                                if (draggedAltInfo && draggedAltInfo.altId === alt.id) {
                                  handleMoveAltStep(alt.id, draggedAltInfo.index, sIdx);
                                  setDraggedAltInfo(null);
                                }
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                padding: '0.15rem 0.35rem',
                                marginLeft: `${level * 1.25}rem`,
                                borderRadius: 'var(--radius-sm)',
                                background: draggedAltInfo?.altId === alt.id && draggedAltInfo.index === sIdx ? 'var(--bg-active-pill)' : level > 0 ? 'rgba(0,0,0,0.02)' : 'transparent',
                                border: level > 0 ? '1px dashed var(--accent-warning)' : '1px dashed var(--border-color)'
                              }}
                            >
                              <div style={{ color: 'var(--text-muted)', cursor: 'grab', display: 'flex', alignItems: 'center' }} title="Arrastar para reordenar passo">
                                <GripVertical size={14} />
                              </div>

                              <span style={{ fontSize: '0.8rem', color: level > 0 ? 'var(--accent-warning)' : 'var(--text-muted)', minWidth: '40px', fontWeight: 700 }}>
                                {s.displayLabel}
                              </span>

                              {/* Recuo discreto (subpassos alternativos) */}
                              <div style={{ display: 'flex', gap: '0.15rem' }}>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: '0.1rem 0.25rem', opacity: canUnindent ? 1 : 0.4 }}
                                  onClick={() => handleIndentAltStep(alt.id, sIdx, -1)}
                                  disabled={!canUnindent}
                                  title="Diminuir recuo"
                                >
                                  <ChevronLeft size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: '0.1rem 0.25rem', opacity: canIndent ? 1 : 0.4 }}
                                  onClick={() => handleIndentAltStep(alt.id, sIdx, 1)}
                                  disabled={!canIndent}
                                  title="Aumentar recuo (Criar subpasso)"
                                >
                                  <ChevronRight size={12} />
                                </button>
                              </div>

                              <GrowingInput aria-label={`Passo ${sIdx + 1} do fluxo ${currentCode}`} value={s.action} onChange={text => handleUpdateAltStep(alt.id, sIdx, text)} />

                              <div style={{ display: 'flex', gap: '0.2rem' }}>
                                <button
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: '0.2rem' }}
                                  onClick={() => handleMoveAltStep(alt.id, sIdx, sIdx - 1)}
                                  disabled={sIdx === 0}
                                  title="Mover Passo Para Cima"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  className="btn btn-outline btn-sm"
                                  style={{ padding: '0.2rem' }}
                                  onClick={() => handleMoveAltStep(alt.id, sIdx, sIdx + 1)}
                                  disabled={sIdx === alt.steps.length - 1}
                                  title="Mover Passo Para Baixo"
                                >
                                  <ArrowDown size={12} />
                                </button>
                              </div>

                              <button
                                className="btn btn-danger btn-sm"
                                style={{ padding: '0.35rem' }}
                                onClick={() => handleDeleteAltStep(alt.id, sIdx)}
                                title="Excluir passo"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          );
                        });
                      })()}
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ marginTop: '0.4rem', alignSelf: 'flex-start' }}
                        onClick={() => handleAddAltStep(alt.id)}
                      >
                        <Plus size={12} />
                        <span>Adicionar Passo Alternativo</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {activeUseCase.alternativeFlows.length === 0 && (
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  Nenhum fluxo alternativo configurado para este caso de uso.
                </span>
              )}
            </div>
          </div>

          {/* Section: Critérios de Aceite */}
          <AcceptanceCriteriaCard
            useCase={activeUseCase}
            useCases={useCases}
            requirementsDoc={activeProject.requirementsDoc}
            onChange={handleChangeActiveUseCase}
            onMoveLegacy={() => updateUseCases(current => current.map(moveLegacyCriteria))}
          />
        </div>
      ) : (
        <div
          className="glass-panel"
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)'
          }}
        >
          Selecione ou crie um Caso de Uso na lista lateral.
        </div>
      )}
      {isPlanOpen && renderPlan()}

      {/* System Users Datalist */}
      <datalist id="system-users-datalist">
        {(activeProject.team || []).map((user, idx) => (
          <option key={idx} value={user} />
        ))}
      </datalist>
      {/* Team Members Datalist */}
      <datalist id="team-members-datalist">
        {teamMembers.map((member, idx) => (
          <option key={idx} value={member} />
        ))}
      </datalist>
    </div>
  );
};
