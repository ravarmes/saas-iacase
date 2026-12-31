import React, { useState, useEffect } from 'react';
import { Users, Copy, Check, Cloud, RefreshCw, LogOut, Settings, HelpCircle, X, ShieldCheck } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import {
  getSupabaseConfig,
  saveSupabaseConfig
} from '../services/supabaseClient';
import { isRoomCode, newRoomCode, roomCodeOf } from '../utils/roomCode';
import sqlSetupScript from '../../supabase/schema.sql?raw';

interface CollaborationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CollaborationModal: React.FC<CollaborationModalProps> = ({ isOpen, onClose }) => {
  const {
    activeProject,
    collaborationCode,
    collaborationProject,
    activeUsers,
    roomState,
    startCollaboration,
    joinCollaboration,
    leaveCollaboration
  } = useProject();

  const [showConfig, setShowConfig] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Config state
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState('');
  const [isConfigured, setIsConfigured] = useState(false);
  const [showSqlHelp, setShowSqlHelp] = useState(false);

  useEffect(() => {
    const config = getSupabaseConfig();
    setSupabaseUrl(config.url);
    setSupabaseAnonKey(config.anonKey);
    setIsConfigured(Boolean(config.url && config.anonKey));
    // What was said on the last visit to this window is no longer news
    setErrorMsg('');
    setSuccessMsg('');
  }, [isOpen]);

  if (!isOpen) return null;
  const isUnsaved = roomState.state === 'offline' || roomState.state === 'refused';

  const handleCopyCode = () => {
    if (!collaborationCode) return;
    navigator.clipboard.writeText(collaborationCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleStartRoom = async () => {
    if (!activeProject) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const code = newRoomCode();
      await startCollaboration(code);
      setSuccessMsg(`Sala ${code} criada com sucesso! Compartilhe o código com seu grupo.`);
    } catch (e: any) {
      setErrorMsg(e.message || 'Falha ao iniciar sala de colaboração.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;

    setErrorMsg('');
    setSuccessMsg('');
    const formatted = roomCodeOf(inputCode);
    if (!isRoomCode(formatted)) {
      setErrorMsg('O código da sala tem dez letras ou números depois de GRUPO, como GRUPO-7KQ2MXP4RT. Peça-o a quem criou a sala.');
      return;
    }
    setIsLoading(true);

    try {
      const joined = await joinCollaboration(formatted);
      if (joined) {
        setSuccessMsg(`Conectado à sala ${formatted}!${joined.keptCopy ? ` O que você tinha feito fora da sala ficou guardado em "${joined.keptCopy}", na lista de projetos.` : ''}`);
        setInputCode('');
      } else {
        setErrorMsg(`Não foi possível encontrar a sala "${formatted}". Verifique se o código está correto.`);
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Erro ao entrar na sala.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLeave = async () => {
    setIsLoading(true);
    const hasLeft = await leaveCollaboration();
    setIsLoading(false);
    if (!hasLeft) return;
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    saveSupabaseConfig({
      url: supabaseUrl.trim(),
      anonKey: supabaseAnonKey.trim()
    });
    setIsConfigured(Boolean(supabaseUrl.trim() && supabaseAnonKey.trim()));
    setSuccessMsg('Configurações do banco salvas!');
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '620px',
          padding: 0,
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-lg)'
        }}
      >
        {/* Modal Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid var(--border-color)',
          background: 'var(--bg-tertiary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              padding: '0.5rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--accent-primary)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Users size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, lineHeight: 1.2 }}>
                Trabalho em Grupo (Ao Vivo)
              </h2>
              <p style={{ fontSize: '0.775rem', color: 'var(--text-muted)', margin: '0.15rem 0 0 0', fontWeight: 500 }}>
                Edite requisitos e cronograma simultaneamente com seus colegas de sala
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              onClick={() => setShowConfig(!showConfig)}
              style={{
                padding: '0.45rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                background: showConfig ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                color: showConfig ? '#ffffff' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title={showConfig ? 'Voltar para Trabalho em Grupo' : 'Configurações Avançadas de Servidor'}
            >
              <Settings size={17} />
            </button>

            <button
              onClick={onClose}
              style={{
                padding: '0.45rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {errorMsg && (
            <div style={{
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid var(--accent-danger)',
              color: 'var(--accent-danger)',
              fontSize: '0.825rem',
              fontWeight: 600
            }}>
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div style={{
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(34, 197, 94, 0.1)',
              border: '1px solid var(--accent-success)',
              color: 'var(--accent-success)',
              fontSize: '0.825rem',
              fontWeight: 600
            }}>
              {successMsg}
            </div>
          )}

          {!showConfig ? (
            /* Modo Aluno: Trabalho em Grupo */
            collaborationCode ? (
              /* Estado: Já conectado em uma Sala */
              <div style={{
                padding: '1.5rem',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-primary)',
                border: '1.5px solid var(--accent-primary)',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                  <div>
                    <span className={`badge ${isUnsaved ? 'badge-warning' : 'badge-success'}`} style={{ fontSize: '0.7rem', marginBottom: '0.35rem' }}>
                      {isUnsaved ? 'Fora do ar' : 'Sessão Ativa no Ar'}
                    </span>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      Código: <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', letterSpacing: '0.05em' }}>{collaborationCode}</span>
                    </h3>
                  </div>

                  <button
                    onClick={handleCopyCode}
                    className="btn btn-primary btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    <span>{copied ? 'Copiado!' : 'Copiar Código'}</span>
                  </button>
                </div>

                <p style={{ fontSize: '0.825rem', color: 'var(--text-secondary)' }}>
                  Passe este código para os outros alunos do grupo. Tudo o que você alterar no projeto <strong>{collaborationProject?.name}</strong> será sincronizado ao vivo na tela deles. Os seus outros projetos ficam fora da sala.
                </p>

                {isUnsaved && (
                  <p role="alert" style={{ fontSize: '0.825rem', color: 'var(--accent-warning)', fontWeight: 600 }}>
                    {roomState.reason ?? 'Sem contato com o banco das salas. O que você muda fica neste navegador, e o IACASE envia ao grupo quando a internet voltar.'}
                  </p>
                )}

                <div style={{
                  paddingTop: '0.85rem',
                  borderTop: '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-success)' }} />
                    <span><strong>{activeUsers.length}</strong> aluno(s) conectado(s) na sala</span>
                  </div>

                  <button
                    onClick={() => void handleLeave()}
                    disabled={isLoading}
                    className="btn btn-danger btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <LogOut size={15} />
                    <span>Sair da Sala</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Estado: Não conectado (Opções para Criar ou Entrar) */
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                {/* Opção 1: Criar Sala */}
                <div style={{
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '1rem'
                }}>
                  <div>
                    <div style={{
                      padding: '0.5rem',
                      width: 'fit-content',
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(2, 132, 199, 0.12)',
                      color: 'var(--accent-primary)',
                      marginBottom: '0.75rem'
                    }}>
                      <Cloud size={20} />
                    </div>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Líder do Grupo
                    </h4>
                    <p style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      Gere o código inicial da sala a partir do seu projeto e envie para a equipe.
                    </p>
                  </div>

                  <button
                    onClick={handleStartRoom}
                    disabled={isLoading || !isConfigured}
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    {isLoading ? (
                      <>
                        <RefreshCw size={15} className="animate-spin" />
                        <span>Criando...</span>
                      </>
                    ) : (
                      'Criar Sala do Grupo'
                    )}
                  </button>
                </div>

                {/* Opção 2: Entrar na Sala */}
                <div style={{
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '1rem'
                }}>
                  <div>
                    <div style={{
                      padding: '0.5rem',
                      width: 'fit-content',
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(34, 197, 94, 0.12)',
                      color: 'var(--accent-success)',
                      marginBottom: '0.75rem'
                    }}>
                      <Users size={20} />
                    </div>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Membro do Grupo
                    </h4>
                    <p style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      Digite o código fornecido pelo líder do grupo para carregar o projeto ao vivo.
                    </p>
                  </div>

                  <form onSubmit={handleJoinRoom} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <input
                      type="text"
                      placeholder="Ex: GRUPO-7KQ2MXP4RT"
                      value={inputCode}
                      onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                      disabled={isLoading || !isConfigured}
                      className="form-input"
                      style={{ textTransform: 'uppercase', fontFamily: 'var(--font-mono)', textAlign: 'center', fontWeight: 700 }}
                    />
                    <button
                      type="submit"
                      disabled={isLoading || !inputCode.trim() || !isConfigured}
                      className="btn btn-outline btn-sm"
                      style={{ width: '100%', justifyContent: 'center', borderColor: 'var(--accent-success)', color: 'var(--accent-success)' }}
                    >
                      {isLoading ? (
                        <>
                          <RefreshCw size={15} className="animate-spin" />
                          <span>Entrando...</span>
                        </>
                      ) : (
                        'Entrar na Sala'
                      )}
                    </button>
                  </form>
                </div>
              </div>
            )
          ) : (
            /* Modo Professor/Avançado: Configurações do Banco Supabase */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-primary)', fontSize: '0.85rem', fontWeight: 700 }}>
                <ShieldCheck size={18} />
                <span>Configurações do Servidor de Sincronização (Supabase)</span>
              </div>

              <form onSubmit={handleSaveConfig} className="form-group" style={{ margin: 0 }}>
                <div style={{ marginBottom: '0.85rem' }}>
                  <label className="form-label">Supabase URL</label>
                  <input
                    type="url"
                    placeholder="https://xyzcompany.supabase.co"
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    required
                    className="form-input"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}
                  />
                </div>

                <div style={{ marginBottom: '0.85rem' }}>
                  <label className="form-label">Supabase Anon Key</label>
                  <input
                    type="password"
                    placeholder="eyJhbGciOiJIUzI1NiIsInR..."
                    value={supabaseAnonKey}
                    onChange={(e) => setSupabaseAnonKey(e.target.value)}
                    required
                    className="form-input"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowSqlHelp(!showSqlHelp)}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <HelpCircle size={15} />
                    <span>{showSqlHelp ? 'Ocultar Script SQL' : 'Ver Script SQL de Instalação'}</span>
                  </button>

                  <button type="submit" className="btn btn-primary btn-sm">
                    Salvar Parâmetros
                  </button>
                </div>
              </form>

              {showSqlHelp && (
                <div style={{
                  padding: '1rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border-color)',
                  fontSize: '0.775rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Script SQL de Criação no Supabase</strong>
                    <button
                      onClick={() => navigator.clipboard.writeText(sqlSetupScript)}
                      className="btn btn-outline btn-sm"
                      style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}
                    >
                      Copiar SQL
                    </button>
                  </div>
                  <pre style={{
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    background: '#0b1329',
                    color: '#38bdf8',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.75rem',
                    overflow: 'auto',
                    maxHeight: '240px'
                  }}>
                    {sqlSetupScript}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div style={{
          padding: '0.85rem 1.5rem',
          borderTop: '1px solid var(--border-color)',
          background: 'var(--bg-tertiary)',
          display: 'flex',
          justifyContent: 'flex-end'
        }}>
          <button onClick={onClose} className="btn btn-secondary btn-sm">
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
