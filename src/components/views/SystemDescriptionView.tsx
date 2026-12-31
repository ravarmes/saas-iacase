import React from 'react';
import { MessageCircleQuestion, NotebookPen, Plus, Trash2 } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import type { ClientQuestion } from '../../types/project';
import { changeById } from '../../utils/arrayUtils';
import { newId } from '../../utils/domainModel';
import { descriptionIssues, EMPTY_SYSTEM_DESCRIPTION, openQuestions } from '../../utils/systemDescription';
import { BufferedTextArea, BufferedTextInput } from '../common/BufferedTextInput';
import { IssueList } from '../common/IssueList';
import { cardIntro, cardItem, cardTitle, fieldGrid } from './cardStyles';

const GUIDING_QUESTIONS = [
  'Que negócio é este, e que problema o sistema resolve?',
  'Quem vai usar, e o que cada pessoa faz hoje sem o sistema?',
  'O que acontece, do começo ao fim, num dia comum?',
  'O que se registra em cada momento, e que números e prazos valem?',
  'O que o sistema não vai fazer?'
];

export const SystemDescriptionView: React.FC = () => {
  const { activeProject, updateSystemDescription, updateRequirementsDoc } = useProject();
  if (!activeProject) return null;

  const description = activeProject.systemDescription ?? EMPTY_SYSTEM_DESCRIPTION;
  const { text, questions } = description;
  const open = openQuestions(description);
  const changeQuestion = (id: string, patch: Partial<ClientQuestion>) =>
    updateSystemDescription(current => {
      const changed = changeById(current.questions, id, question => ({ ...question, ...patch }));
      return changed === current.questions ? current : { ...current, questions: changed };
    });
  const removeQuestion = ({ id, question, answer }: ClientQuestion) => {
    if ((!question.trim() && !answer?.trim()) || confirm(`Remover a pergunta?\n\n${question}`)) {
      updateSystemDescription(current => ({ ...current, questions: current.questions.filter(other => other.id !== id) }));
    }
  };

  return (
    <div key={activeProject.id} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingBottom: '2rem' }}>
      <div className="glass-panel" style={{ padding: '1.25rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div style={{ background: 'rgba(99, 102, 241, 0.15)', padding: '0.5rem', borderRadius: 'var(--radius-sm)', color: 'var(--accent-primary)' }}>
          <NotebookPen size={22} />
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Descrição do Sistema</h2>
            <span className="badge badge-purple" style={{ fontSize: '0.75rem' }}>{activeProject.acronym}</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            O que o cliente contou, com as palavras dele. Os conceitos, os requisitos e as regras saem daqui, e é isto que a IA lê antes de tudo.
          </p>
        </div>
      </div>

      <div className="card">
        <h3 style={cardTitle}>Para que o sistema serve</h3>
        <p style={cardIntro}>Uma frase: quem usa e o que muda para ele.</p>
        <BufferedTextArea
          className="form-textarea"
          rows={2}
          aria-label="Para que o sistema serve"
          value={activeProject.requirementsDoc?.generalVision || ''}
          onCommit={generalVision => updateRequirementsDoc(current => ({ ...current, generalVision }))}
          placeholder="Ex.: Para a biblioteca saber onde está cada livro e quem está em atraso."
        />
      </div>

      <div className="card">
        <h3 style={cardTitle}>O que o cliente contou</h3>
        <p style={{ ...cardIntro, marginBottom: '0.35rem' }}>Conte o dia de trabalho, com os números e os prazos. Estas perguntas ajudam a começar:</p>
        <ol style={{ margin: '0 0 0.85rem', paddingLeft: '1.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {GUIDING_QUESTIONS.map(question => <li key={question}>{question}</li>)}
        </ol>
        <BufferedTextArea
          className="form-textarea"
          rows={12}
          aria-label="O que o cliente contou"
          style={{ lineHeight: 1.6 }}
          value={text}
          onCommit={changed => updateSystemDescription(current => ({ ...current, text: changed }))}
          placeholder="Ex.: O aluno chega ao balcão com o livro. A bibliotecária confere se ele pode levar..."
        />
      </div>

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h3 style={cardTitle}>Perguntas ao cliente</h3>
          {questions.length > 0 && (
            <span className={`badge ${open > 0 ? 'badge-warning' : 'badge-success'}`}>{open === 0 ? 'todas respondidas' : open === 1 ? '1 sem resposta' : `${open} sem resposta`}</span>
          )}
        </div>
        <p style={cardIntro}>O que ninguém da equipe sabe responder. Leve a lista à próxima conversa e anote aqui a resposta e quem a deu.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {questions.map((question, i) => (
            <div key={question.id} style={{ ...cardItem, borderLeft: `4px solid ${question.answer?.trim() ? 'var(--accent-success)' : 'var(--accent-warning)'}` }}>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                <MessageCircleQuestion size={18} aria-hidden="true" style={{ marginTop: '0.65rem', flexShrink: 0, color: 'var(--text-muted)' }} />
                <BufferedTextArea
                  className="form-textarea"
                  rows={1}
                  aria-label={`Pergunta ${i + 1}`}
                  style={{ fontWeight: 600 }}
                  value={question.question}
                  onCommit={value => changeQuestion(question.id, { question: value })}
                  placeholder="Ex.: Quantas vezes o aluno pode renovar o mesmo empréstimo?"
                />
                <button className="btn btn-danger btn-sm" onClick={() => removeQuestion(question)} title="Remover a pergunta" aria-label={`Remover a pergunta ${i + 1}`}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div style={{ ...fieldGrid, gridTemplateColumns: 'minmax(0, 3fr) minmax(160px, 1fr)' }}>
                <label className="form-label">
                  Resposta
                  <BufferedTextArea className="form-textarea" rows={1} value={question.answer || ''} onCommit={answer => changeQuestion(question.id, { answer })} placeholder="Ainda sem resposta" />
                </label>
                <label className="form-label">
                  Quem respondeu
                  <BufferedTextInput className="form-input" value={question.answeredBy || ''} onCommit={answeredBy => changeQuestion(question.id, { answeredBy })} placeholder="Ex.: Chefe da biblioteca" />
                </label>
              </div>
            </div>
          ))}
        </div>
        <button
          className="btn btn-outline"
          style={{ marginTop: questions.length > 0 ? '0.85rem' : 0 }}
          onClick={() => updateSystemDescription(current => ({ ...current, questions: [...current.questions, { id: newId('perg'), question: '' }] }))}
        >
          <Plus size={16} />
          <span>Pergunta</span>
        </button>
        <IssueList issues={descriptionIssues(activeProject)} />
      </div>
    </div>
  );
};
