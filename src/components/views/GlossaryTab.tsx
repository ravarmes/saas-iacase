import React from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { GlossaryTerm, Project } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { EMPTY_DOMAIN_MODEL, glossaryIssues, newId, suggestCodeName, termsFromConcepts } from '../../utils/domainModel';
import { forbiddenWordHints } from '../../utils/glossaryWords';
import { AddNamesForm } from '../common/AddNamesForm';
import { BufferedTextArea, BufferedTextInput } from '../common/BufferedTextInput';
import { ContextPicker } from '../common/ContextPicker';
import { IssueList } from '../common/IssueList';

const cell: React.CSSProperties = { padding: '0.4rem 0.4rem', verticalAlign: 'top' };

export const GlossaryTab: React.FC<{ project: Project }> = ({ project }) => {
  const { updateDomainModel } = useProject();
  const { glossary } = project.domainModel || EMPTY_DOMAIN_MODEL;
  const missing = termsFromConcepts(project).length;

  const changeTerm = (id: string, patch: Partial<GlossaryTerm>) =>
    updateDomainModel(current => {
      const changed = changeById(current.glossary, id, term => ({ ...term, ...patch }));
      return changed === current.glossary ? current : { ...current, glossary: changed };
    });

  const addTerms = (names: string[]) => {
    const added = names.map((term): GlossaryTerm => ({ id: newId('term'), term }));
    updateDomainModel(current => ({ ...current, glossary: [...current.glossary, ...added] }));
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-primary)' }}>Linguagem ubíqua</h3>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {missing > 0 && (
            <button
              className="btn btn-outline btn-sm"
              title="Um termo para cada conceito que ainda não tem, com o contexto e uma sugestão de nome no código"
              onClick={() =>
                updateDomainModel(current => ({
                  ...current,
                  glossary: [...current.glossary, ...termsFromConcepts({ domainConcepts: project.domainConcepts, domainModel: current })]
                }))
              }
            >
              <Sparkles size={14} />
              <span>Trazer dos Conceitos ({missing})</span>
            </button>
          )}
          {/* The same word may be a term of two contexts, so a repeated one is accepted */}
          <AddNamesForm
            button="Adicionar termo"
            placeholder="Ex.: Multa, renovação"
            label="Novo termo"
            onAdd={addTerms}
            onAddBlank={() => addTerms([''])}
            inputStyle={{ width: '230px' }}
          />
        </div>
      </div>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.35rem 0 1rem', maxWidth: '85ch' }}>
        As palavras que a equipe, o cliente, os documentos e o código usam do mesmo jeito. Num contexto, cada palavra tem um
        significado só. Além dos conceitos, registre as palavras das conversas e as <strong>operações</strong> de nome fácil de confundir. Quem usa o sistema diz “emprestar”? É esse o termo, e o
        significado aponta para o requisito: inserir um empréstimo. O nome no código não leva acento: <code>Emprestimo</code> para o que é, <code>inserirEmprestimo</code> para o que se faz.
      </p>

      {glossary.length === 0 ? (
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Nenhum termo ainda.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: '860px', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ ...cell, width: '17%' }}>Termo</th>
                <th style={{ ...cell, width: '150px' }}>Contexto</th>
                <th style={cell}>Significado</th>
                <th style={{ ...cell, width: '18%' }}>Nome no código</th>
                <th style={{ ...cell, width: '16%' }}>Não usar</th>
                <th style={{ ...cell, width: '40px' }} />
              </tr>
            </thead>
            <tbody>
              {glossary.map(term => (
                <tr key={term.id} style={{ borderBottom: '1px solid var(--border-color-light)' }}>
                  <td style={cell}>
                    <BufferedTextInput type="text" className="form-input" aria-label="Termo" placeholder="Termo" value={term.term} onCommit={text => changeTerm(term.id, { term: text.trim() })} style={{ fontWeight: 600 }} />
                  </td>
                  <td style={cell}>
                    <ContextPicker label={`Contexto de ${term.term || 'novo termo'}`} value={term.context} onChange={context => changeTerm(term.id, { context })} />
                  </td>
                  <td style={cell}>
                    <BufferedTextArea className="form-textarea" aria-label={`Significado de ${term.term}`} placeholder="O que a palavra quer dizer neste contexto" value={term.meaning || ''} onCommit={text => changeTerm(term.id, { meaning: text.trim() || undefined })} />
                  </td>
                  <td style={cell}>
                    <BufferedTextInput type="text" className="form-input" aria-label={`Nome no código de ${term.term}`} placeholder={suggestCodeName(term.term) || 'NomeNoCodigo'} value={term.codeName || ''} onCommit={text => changeTerm(term.id, { codeName: text.trim() || undefined })} style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }} />
                  </td>
                  <td style={cell}>
                    <BufferedTextArea className="form-textarea" aria-label={`Palavras que não se usam no lugar de ${term.term}`} placeholder="Ex.: livro, volume" value={term.forbidden || ''} onCommit={text => changeTerm(term.id, { forbidden: text.trim() || undefined })} />
                  </td>
                  <td style={{ ...cell, textAlign: 'center' }}>
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ padding: '0.3rem' }}
                      title={`Remover ${term.term || 'este termo'}`}
                      onClick={() => updateDomainModel(current => ({ ...current, glossary: current.glossary.filter(({ id }) => id !== term.id) }))}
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
      <IssueList issues={glossaryIssues(project)} />
      <IssueList label="Confira:" note="se a palavra tem outro sentido na regra, deixe-a." issues={forbiddenWordHints(project)} />
    </div>
  );
};
