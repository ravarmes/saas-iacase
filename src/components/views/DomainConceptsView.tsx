import React, { useState } from 'react';
import { useProject } from '../../context/ProjectContext';
import type { DomainConcept, DomainConceptCategory } from '../../types/project';
import { ContextTag } from '../common/ContextTag';
import {
  Boxes,
  Plus,
  Trash2,
  Database,
  Zap,
  Tag,
  Check,
  Edit2,
  X
} from 'lucide-react';

export const DomainConceptsView: React.FC = () => {
  const { activeProject, updateDomainConcepts } = useProject();

  if (!activeProject) return null;

  const concepts: DomainConcept[] = activeProject.domainConcepts || [];

  // Inputs for adding directly on screen
  const [newCadastroName, setNewCadastroName] = useState('');
  const [newProcessoName, setNewProcessoName] = useState('');

  // Inline editing state: conceptId -> editingName string
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNameText, setEditingNameText] = useState('');

  // Add concept directly inline
  const handleAddConcept = (name: string, category: DomainConceptCategory) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    const newConcept: DomainConcept = {
      id: `dc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: trimmed,
      category,
      description: ''
    };

    updateDomainConcepts([...concepts, newConcept]);

    if (category === 'Cadastro') {
      setNewCadastroName('');
    } else {
      setNewProcessoName('');
    }
  };

  // Delete concept
  const handleDeleteConcept = (id: string) => {
    updateDomainConcepts(concepts.filter(c => c.id !== id));
  };

  // Start inline editing
  const handleStartEditing = (concept: DomainConcept) => {
    setEditingId(concept.id);
    setEditingNameText(concept.name);
  };

  // Save inline editing
  const handleSaveEdit = (id: string) => {
    const trimmed = editingNameText.trim();
    if (!trimmed) return;

    updateDomainConcepts(
      concepts.map(c => (c.id === id ? { ...c, name: trimmed } : c))
    );
    setEditingId(null);
    setEditingNameText('');
  };

  const cadastroConcepts = concepts.filter(c => c.category === 'Cadastro');
  const processoConcepts = concepts.filter(c => c.category === 'Processo');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '2rem' }}>
      {/* Header Banner */}
      <div
        className="glass-panel"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}
      >
        <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.5rem', borderRadius: 'var(--radius-sm)', color: 'var(--accent-primary)' }}>
          <Boxes size={22} />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Conceitos do Domínio</h2>
            <span className="badge badge-purple" style={{ fontSize: '0.75rem' }}>
              {activeProject.acronym}
            </span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            Identifique os conceitos fundamentais do domínio de problema divididos em <strong>Conceitos de Cadastros</strong> e <strong>Conceitos de Processos (Eventos)</strong>.
          </p>
        </div>
      </div>

      {/* Side-by-side Columns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
        {/* Column 1: Conceitos de Cadastros */}
        <div
          className="glass-panel"
          style={{
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            borderTop: '4px solid #10b981'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ background: 'rgba(16, 185, 129, 0.15)', padding: '0.45rem', borderRadius: 'var(--radius-sm)', color: '#10b981' }}>
              <Database size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>Conceitos de Cadastros</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Ex.: Aluno, Obra, Exemplar.
              </span>
            </div>
            <span className="badge" style={{ marginLeft: 'auto', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 700 }}>
              {cadastroConcepts.length}
            </span>
          </div>

          {/* Direct Input Field */}
          <form
            onSubmit={e => {
              e.preventDefault();
              handleAddConcept(newCadastroName, 'Cadastro');
            }}
            style={{ display: 'flex', gap: '0.5rem' }}
          >
            <input
              type="text"
              className="form-input"
              placeholder="Digite o nome do conceito"
              value={newCadastroName}
              onChange={e => setNewCadastroName(e.target.value)}
              style={{ fontSize: '0.875rem' }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!newCadastroName.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', background: '#10b981', borderColor: '#10b981' }}
            >
              <Plus size={16} />
              <span>Adicionar</span>
            </button>
          </form>

          {/* List of Concepts */}
          {cadastroConcepts.length === 0 ? (
            <div
              style={{
                padding: '1.5rem',
                textAlign: 'center',
                background: 'var(--bg-secondary)',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-color)',
                color: 'var(--text-muted)',
                fontSize: '0.825rem'
              }}
            >
              Nenhum conceito de cadastro adicionado ainda.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {cadastroConcepts.map(concept => (
                <div
                  key={concept.id}
                  className="card"
                  style={{
                    padding: '0.65rem 0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    background: 'var(--bg-secondary)'
                  }}
                >
                  {editingId === concept.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1 }}>
                      <input
                        type="text"
                        className="form-input"
                        value={editingNameText}
                        onChange={e => setEditingNameText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSaveEdit(concept.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        style={{ fontSize: '0.875rem', padding: '0.35rem 0.65rem' }}
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveEdit(concept.id)}
                        style={{ padding: '0.25rem 0.45rem' }}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => setEditingId(null)}
                        style={{ padding: '0.25rem 0.45rem' }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Tag size={15} color="#10b981" />
                        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {concept.name}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <ContextTag name={concept.context} />
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleStartEditing(concept)}
                          style={{ padding: '0.2rem 0.35rem', border: 'none', color: 'var(--text-muted)' }}
                          title="Editar nome"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleDeleteConcept(concept.id)}
                          style={{ padding: '0.2rem 0.35rem', border: 'none', color: '#ef4444' }}
                          title="Remover"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Conceitos de Processos (Eventos) */}
        <div
          className="glass-panel"
          style={{
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            borderTop: '4px solid #f59e0b'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ background: 'rgba(245, 158, 11, 0.15)', padding: '0.45rem', borderRadius: 'var(--radius-sm)', color: '#f59e0b' }}>
              <Zap size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>Conceitos de Processos (Eventos)</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Ex.: Empréstimo, Reserva, Devolução.
              </span>
            </div>
            <span className="badge" style={{ marginLeft: 'auto', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', fontWeight: 700 }}>
              {processoConcepts.length}
            </span>
          </div>

          {/* Direct Input Field */}
          <form
            onSubmit={e => {
              e.preventDefault();
              handleAddConcept(newProcessoName, 'Processo');
            }}
            style={{ display: 'flex', gap: '0.5rem' }}
          >
            <input
              type="text"
              className="form-input"
              placeholder="Digite o nome do conceito"
              value={newProcessoName}
              onChange={e => setNewProcessoName(e.target.value)}
              style={{ fontSize: '0.875rem' }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!newProcessoName.trim()}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', background: '#f59e0b', borderColor: '#f59e0b' }}
            >
              <Plus size={16} />
              <span>Adicionar</span>
            </button>
          </form>

          {/* List of Concepts */}
          {processoConcepts.length === 0 ? (
            <div
              style={{
                padding: '1.5rem',
                textAlign: 'center',
                background: 'var(--bg-secondary)',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-color)',
                color: 'var(--text-muted)',
                fontSize: '0.825rem'
              }}
            >
              Nenhum conceito de processo adicionado ainda.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {processoConcepts.map(concept => (
                <div
                  key={concept.id}
                  className="card"
                  style={{
                    padding: '0.65rem 0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    background: 'var(--bg-secondary)'
                  }}
                >
                  {editingId === concept.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1 }}>
                      <input
                        type="text"
                        className="form-input"
                        value={editingNameText}
                        onChange={e => setEditingNameText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSaveEdit(concept.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        style={{ fontSize: '0.875rem', padding: '0.35rem 0.65rem' }}
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveEdit(concept.id)}
                        style={{ padding: '0.25rem 0.45rem' }}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => setEditingId(null)}
                        style={{ padding: '0.25rem 0.45rem' }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Tag size={15} color="#f59e0b" />
                        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {concept.name}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <ContextTag name={concept.context} />
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleStartEditing(concept)}
                          style={{ padding: '0.2rem 0.35rem', border: 'none', color: 'var(--text-muted)' }}
                          title="Editar nome"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleDeleteConcept(concept.id)}
                          style={{ padding: '0.2rem 0.35rem', border: 'none', color: '#ef4444' }}
                          title="Remover"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
