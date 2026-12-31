import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, FileJson, FolderGit2, FolderOpen, Link as LinkIcon, PlugZap, Undo2, Unplug, Upload, X } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import { openFromGitHub } from '../../services/githubRepository';
import { canOpenFolder, chooseFolder, findProjects, readFileAt } from '../../services/repositoryFolder';
import type { Project } from '../../types/project';
import { listOf } from '../../utils/businessRules';
import { contentOf } from '../../utils/fileSync';
import { opened } from '../../utils/openedProject';
import { findProjectToReplace, isOlderThan, readProjectFile } from '../../utils/projectImport';
import { projectFileName } from '../../utils/repositoryLink';
import { sampleProject } from '../../data/sampleProject';
import { ImportProjectModal, whenOf } from '../modals/ImportProjectModal';
import { useProjectFiles, type FoundProject } from './RepositoryFilesContext';
import type { LinkStatus } from './useRepositoryFiles';

const STATUS: Record<LinkStatus, { color: string; label: (file: string) => string; text: string }> = {
  saved: { color: 'var(--accent-success)', label: file => file, text: 'O que você muda aqui vai para o arquivo, e o que mudar no arquivo aparece aqui.' },
  waiting: { color: 'var(--accent-warning)', label: file => `Reconectar ${file}`, text: 'A cada visita, o navegador pergunta de novo se o iacase pode usar a pasta. Até você permitir, nada é salvo no arquivo.' },
  conflict: { color: 'var(--accent-danger)', label: () => 'Mudou nos dois lugares', text: 'O projeto mudou aqui e também no arquivo, e só um dos dois fica.' },
  older: { color: 'var(--accent-danger)', label: file => `${file} voltou no tempo`, text: 'O arquivo voltou a uma versão mais antiga, como quando o Git troca de branch. Se foi isso, volte para a branch de antes: nada muda aqui.' },
  unreadable: { color: 'var(--accent-danger)', label: file => `${file} com erro`, text: 'O arquivo não abre como projeto. Se a IA ainda está escrevendo, é só esperar. Se ela já terminou, peça que rode npm run case, que diz o que está errado. Nada foi salvo por cima.' },
  missing: { color: 'var(--accent-danger)', label: file => `${file} sumiu`, text: 'O arquivo não está mais na pasta: foi apagado, mudou de nome ou o Git trocou de branch.' },
  failed: { color: 'var(--accent-danger)', label: file => `${file} não foi salvo`, text: 'O navegador não conseguiu usar o arquivo. O iacase continua tentando.' }
};

const muted: React.CSSProperties = { fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5 };
const option: React.CSSProperties = { border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' };
const optionTitle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 700 };
const actions: React.CSSProperties = { display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' };
const code: React.CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: '0.85em' };
const notice: React.CSSProperties = {
  position: 'fixed', bottom: '1.25rem', zIndex: 950, maxWidth: '380px', padding: '0.85rem 1rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start',
  background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)'
};
const headerButton: React.CSSProperties = { padding: '0.35rem 0.6rem', whiteSpace: 'nowrap' };

/** What the student chooses for the project of a room is chosen for everyone. */
const GroupWarning: React.FC = () => (
  <p style={{ ...muted, color: 'var(--accent-warning)', fontWeight: 600 }}>Este é o projeto da sala: ficar com o do arquivo troca o de todo o grupo.</p>
);

const Dialog: React.FC<{ title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode }> = ({ title, icon, onClose, children }) => (
  <div className="modal-overlay" onClick={onClose} onKeyDown={e => e.key === 'Escape' && onClose()}>
    <div className="modal-content" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} style={{ maxWidth: '560px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: 'var(--accent-primary)' }}>
        {icon}
        <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, flex: 1 }}>{title}</h3>
        <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Fechar" autoFocus><X size={15} /></button>
      </div>
      {children}
    </div>
  </div>
);

/** Kept outside React, because in development every effect runs twice. */
let repoInAddress = new URLSearchParams(window.location.search).get('repo');

/**
 * Opening and saving the project. With the folder of the repository, the file is always up to date, and what the AI writes
 * in it shows up on the screen. With a link of GitHub or a single file, what opens is a copy.
 */
export const ProjectFileControls: React.FC = () => {
  const { projects, activeProject, activeProjectId, setActiveProjectId, importProject, exportProjectJSON, collaborationProject, isStorageFull } = useProject();
  const { views, news, clearNews, undoNews, connect, reconnect, resolve, unlink, step, setStep } = useProjectFiles();
  const [pendingImport, setPendingImport] = useState<{ incoming: Project; existing: Project } | null>(null);
  const [link, setLink] = useState('');
  const [problem, setProblem] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const view = activeProjectId ? views[activeProjectId] : undefined;
  const fileName = view?.path.split('/').pop() ?? '';
  const isOlder = view?.status === 'older';
  const isConflict = view?.status === 'conflict' || isOlder;
  // It opens by itself once, and waits for a click on the button when it is closed without an answer
  const [isAnswerLater, setIsAnswerLater] = useState(false);
  if (isAnswerLater && !isConflict) setIsAnswerLater(false);

  const close = () => {
    setStep(null);
    setIsAnswerLater(isConflict);
    setProblem('');
  };

  /* ---------------- a copy: one file, or GitHub ---------------- */

  const receive = (incoming: Project) => {
    close();
    const existing = findProjectToReplace(projects, incoming, activeProjectId, sampleProject.id);
    if (existing) setPendingImport({ incoming, existing });
    else importProject(incoming);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const incoming = readProjectFile(await file.text());
    if (incoming) receive(incoming);
    else setProblem(`${file.name} não é um projeto desta ferramenta.`);
  };

  const handleOpenLink = async (address: string) => {
    setProblem('');
    setIsLoading(true);
    const answer = await openFromGitHub(address);
    setIsLoading(false);
    if (typeof answer === 'string') setProblem(answer);
    else receive(answer);
  };

  // ?repo=dono/repositorio, for a link in the README
  useEffect(() => {
    if (!repoInAddress) return;
    const address = repoInAddress;
    repoInAddress = null;
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    setLink(address);
    setStep({ name: 'open' });
    void handleOpenLink(address);
    // Only once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- the folder of the repository ---------------- */

  const openFound = async (root: FileSystemDirectoryHandle, { path, project: incoming }: FoundProject) => {
    const existing = findProjectToReplace(projects, incoming, activeProjectId, sampleProject.id);
    if (existing && contentOf(existing) !== contentOf(opened({ ...incoming, id: existing.id }))) {
      setStep({ name: 'which', root, found: { path, project: incoming }, existing });
      return;
    }
    if (existing) setActiveProjectId(existing.id);
    await connect(existing ?? importProject(incoming), root, path);
    close();
  };

  const handleChooseFolder = async () => {
    setProblem('');
    try {
      const root = await chooseFolder();
      if (!root) return;
      const { folder, files, isCaseFolder } = await findProjects(root);
      const found: FoundProject[] = [];
      for (const file of files) {
        const path = [...folder, file];
        const project = readProjectFile((await readFileAt(root, path))?.text ?? '');
        if (project) found.push({ path, project });
      }
      if (found.length === 1) await openFound(root, found[0]);
      else if (found.length > 1) setStep({ name: 'choose', root, found });
      else if (files.length > 0) setProblem(`${[...folder, files[0]].join('/')} não abre como projeto. Rode npm run case no repositório: ele diz o que está errado.`);
      else setStep({ name: 'empty', root, folder, isCaseFolder });
    } catch (error) {
      console.error('Falha ao abrir a pasta:', error);
      setProblem('O navegador não deixou usar essa pasta. Escolha a pasta do repositório que você clonou.');
    }
  };

  const handleCreate = async (root: FileSystemDirectoryHandle, folder: string[], project: Project) => {
    await connect(project, root, [...folder, projectFileName(project)], 'here');
    close();
  };

  const handleWhich = async (side: 'here' | 'file') => {
    if (step?.name !== 'which') return;
    const { root, found, existing } = step;
    const project = side === 'file' ? importProject(found.project, existing.id) : existing;
    setActiveProjectId(project.id);
    await connect(project, root, found.path, side === 'here' ? 'here' : undefined);
    close();
  };

  const isSampleOpen = activeProject?.id === sampleProject.id;

  return (
    <>
      <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept=".json" onChange={handleFile} />
      <button className="btn btn-outline btn-sm" onClick={() => setStep({ name: 'open' })} title="Abrir um projeto da pasta do repositório, do GitHub ou de um arquivo" style={headerButton}>
        <FolderOpen size={14} />
        <span>Abrir</span>
      </button>

      {view ? (
        <button
          className="btn btn-outline btn-sm"
          onClick={() => (view.status === 'waiting' ? void reconnect(activeProjectId!) : setStep({ name: 'linked' }))}
          title={`${view.path}: ${STATUS[view.status].text}`}
          style={{ ...headerButton, color: STATUS[view.status].color, borderColor: STATUS[view.status].color }}
        >
          {view.status === 'saved' ? <CheckCircle2 size={14} /> : view.status === 'waiting' ? <PlugZap size={14} /> : <AlertTriangle size={14} />}
          <span>{STATUS[view.status].label(fileName)}</span>
        </button>
      ) : (
        <button className="btn btn-outline btn-sm" onClick={exportProjectJSON} disabled={!activeProject} title="Baixar uma cópia do projeto (.json)" style={headerButton}>
          <FileJson size={14} />
          <span>Backup JSON</span>
        </button>
      )}

      {/* Outside the header, whose blur would hold them inside it */}
      {createPortal(
        <>
          {step?.name === 'open' && (
            <Dialog title="Abrir um projeto" icon={<FolderOpen size={24} />} onClose={close}>
              <div style={{ ...option, borderColor: 'var(--accent-primary)' }}>
                <span style={optionTitle}><FolderGit2 size={18} color="var(--accent-primary)" /> A pasta do repositório</span>
                <p style={muted}>
                  Escolha a pasta que você clonou. O projeto abre, <strong>salva sozinho</strong> no arquivo de <span style={code}>docs/case</span>, e o que a IA
                  mudar no arquivo aparece aqui.
                </p>
                {canOpenFolder() ? (
                  <div><button className="btn btn-primary btn-sm" onClick={() => void handleChooseFolder()}><FolderGit2 size={14} /> <span>Escolher a pasta</span></button></div>
                ) : (
                  <p style={{ ...muted, color: 'var(--accent-warning)' }}>Este navegador não abre pastas. Use o Chrome ou o Edge ou, aqui, o arquivo e o Backup JSON.</p>
                )}
              </div>
              <form
                style={option}
                onSubmit={e => {
                  e.preventDefault();
                  void handleOpenLink(link);
                }}
              >
                <label style={optionTitle} htmlFor="github-link"><LinkIcon size={18} color="var(--accent-primary)" /> O link do GitHub</label>
                <p style={muted}>Abre uma cópia, para ver ou avaliar. O repositório precisa ser público, e nada é salvo nele.</p>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input id="github-link" className="form-input" style={{ flex: 1, minWidth: 0 }} placeholder="https://github.com/dono/repositorio" value={link} onChange={e => setLink(e.target.value)} />
                  <button type="submit" className="btn btn-outline btn-sm" disabled={isLoading || !link.trim()}>{isLoading ? 'Abrindo…' : 'Abrir o link'}</button>
                </div>
              </form>
              <div style={option}>
                <span style={optionTitle}><Upload size={18} color="var(--accent-primary)" /> Um arquivo</span>
                <p style={muted}>Abre uma cópia de um Backup JSON. Para guardar o que mudar, baixe outro.</p>
                <div><button className="btn btn-outline btn-sm" onClick={() => fileInputRef.current?.click()}><Upload size={14} /> <span>Escolher o arquivo</span></button></div>
              </div>
              {problem && <p role="alert" style={{ ...muted, color: 'var(--accent-danger)', fontWeight: 600 }}>{problem}</p>}
            </Dialog>
          )}

          {step?.name === 'choose' && (
            <Dialog title="Qual projeto?" icon={<FolderGit2 size={24} />} onClose={close}>
              <p style={muted}>Há mais de um na pasta. O repositório trabalha com um só: depois, deixe lá apenas o seu.</p>
              {step.found.map(found => (
                <button key={found.path.join('/')} className="btn btn-outline" style={{ justifyContent: 'flex-start' }} onClick={() => void openFound(step.root, found)}>
                  <span><strong>{found.project.acronym} {found.project.name}</strong> · <span style={code}>{found.path.at(-1)}</span></span>
                </button>
              ))}
            </Dialog>
          )}

          {step?.name === 'empty' && (
            <Dialog title="Ainda não há projeto nesta pasta" icon={<FolderGit2 size={24} />} onClose={close}>
              {!step.isCaseFolder && (
                <p style={{ ...muted, color: 'var(--accent-warning)' }}>
                  A pasta <strong>{step.root.name}</strong> não tem <span style={code}>docs/case</span>. Confira se é a do repositório.
                </p>
              )}
              {activeProject && !isSampleOpen ? (
                <>
                  <p style={muted}>
                    Salvar aqui o projeto aberto, <strong>{activeProject.acronym} {activeProject.name}</strong>? Ele vai para{' '}
                    <span style={code}>{[...step.folder, projectFileName(activeProject)].join('/')}</span> e, daí em diante, salva sozinho.
                  </p>
                  <div style={actions}>
                    <button className="btn btn-outline" onClick={() => setStep({ name: 'open' })}>Voltar</button>
                    <button className="btn btn-primary" onClick={() => void handleCreate(step.root, step.folder, activeProject)}>Salvar aqui</button>
                  </div>
                </>
              ) : (
                <p style={muted}>{isSampleOpen ? 'O que está aberto é o exemplo. ' : ''}Crie o seu em <strong>Novo Projeto</strong> e abra esta pasta de novo.</p>
              )}
            </Dialog>
          )}

          {step?.name === 'which' && (
            <Dialog title="Qual dos dois fica?" icon={<FolderGit2 size={24} />} onClose={close}>
              <p style={muted}>
                <strong>{step.existing.acronym} {step.existing.name}</strong> já está aqui, e está diferente do arquivo. O outro se perde.
              </p>
              <ul style={{ ...muted, margin: 0, paddingLeft: '1.25rem' }}>
                <li>O do arquivo: mudado em {whenOf(step.found.project)}{isOlderThan(step.existing, step.found.project) && ' (o mais novo)'}</li>
                <li>O daqui: mudado em {whenOf(step.existing)}{isOlderThan(step.found.project, step.existing) && ' (o mais novo)'}</li>
              </ul>
              {step.existing.id === collaborationProject?.id && <GroupWarning />}
              <div style={actions}>
                <button className="btn btn-outline" onClick={() => void handleWhich('here')}>Ficar com o daqui</button>
                <button className="btn btn-primary" onClick={() => void handleWhich('file')}>Ficar com o do arquivo</button>
              </div>
            </Dialog>
          )}

          {view && activeProjectId && (step?.name === 'linked' || (isConflict && !isAnswerLater)) && (
            <Dialog title={isOlder ? 'O arquivo voltou no tempo' : isConflict ? 'Mudou nos dois lugares' : 'Ligado ao repositório'} icon={isConflict ? <AlertTriangle size={24} /> : <FolderGit2 size={24} />} onClose={close}>
              <p style={muted}>
                <span style={{ ...code, color: 'var(--text-primary)' }}>{view.path}</span>
                {view.savedAt && !isConflict && ` · igual ao daqui às ${new Date(view.savedAt).toLocaleTimeString('pt-BR')}`}
              </p>
              <p style={{ ...muted, ...(view.status !== 'saved' && { color: STATUS[view.status].color }) }}>{STATUS[view.status].text}</p>
              {isConflict && activeProjectId === collaborationProject?.id && <GroupWarning />}
              <div style={actions}>
                {isConflict ? (
                  <>
                    <button className="btn btn-outline" onClick={exportProjectJSON}><FileJson size={14} /> <span>Baixar o daqui antes</span></button>
                    <button className={isOlder ? 'btn btn-primary' : 'btn btn-outline'} onClick={() => void resolve(activeProjectId, 'here').then(close)}>Ficar com o daqui</button>
                    <button className={isOlder ? 'btn btn-outline' : 'btn btn-primary'} onClick={() => void resolve(activeProjectId, 'file').then(close)}>Ficar com o do arquivo</button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn btn-outline"
                      onClick={() => {
                        unlink(activeProjectId);
                        close();
                      }}
                      title="O arquivo fica como está, e o projeto continua aqui"
                    >
                      <Unplug size={14} /> <span>Desligar</span>
                    </button>
                    <button className="btn btn-outline" onClick={exportProjectJSON}><FileJson size={14} /> <span>Baixar uma cópia</span></button>
                    {(view.status === 'missing' || view.status === 'unreadable') && (
                      <button className="btn btn-primary" onClick={() => void resolve(activeProjectId, 'here').then(close)}>Salvar o daqui no arquivo</button>
                    )}
                  </>
                )}
              </div>
            </Dialog>
          )}

          {pendingImport && (
            <ImportProjectModal
              incoming={pendingImport.incoming}
              existing={pendingImport.existing}
              isShared={pendingImport.existing.id === collaborationProject?.id}
              onReplace={() => {
                importProject(pendingImport.incoming, pendingImport.existing.id);
                setPendingImport(null);
              }}
              onAddAnother={() => {
                importProject(pendingImport.incoming);
                setPendingImport(null);
              }}
              onCancel={() => setPendingImport(null)}
            />
          )}

          {isStorageFull && (
            <div role="alert" style={{ ...notice, left: '1.25rem', borderColor: 'var(--accent-danger)' }}>
              <AlertTriangle size={18} color="var(--accent-danger)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
              <div style={{ ...muted, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <span>
                  <strong>O navegador ficou sem espaço para guardar os projetos.</strong> {view?.status === 'saved' ? 'O arquivo do repositório continua salvo, mas o resto não.' : 'O que você mudar agora se perde ao fechar a página.'}{' '}
                  Baixe uma cópia e apague um projeto que não usa. Logotipo muito grande também ocupa espaço.
                </span>
                <div><button className="btn btn-outline btn-sm" onClick={exportProjectJSON}><FileJson size={13} /> <span>Baixar uma cópia</span></button></div>
              </div>
            </div>
          )}

          {news && (
            <div role="status" style={{ ...notice, right: '1.25rem' }}>
              <FolderGit2 size={18} color="var(--accent-primary)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
              <div style={{ ...muted, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <span>O arquivo do repositório mudou, e o <strong>{news.acronym}</strong> foi atualizado: {listOf(news.parts)}.</span>
                <div><button className="btn btn-outline btn-sm" onClick={undoNews} title="Volta ao que estava aqui antes, e grava no arquivo"><Undo2 size={13} /> <span>Desfazer</span></button></div>
              </div>
              <button className="btn btn-outline btn-sm" style={{ padding: '0.15rem' }} onClick={clearNews} aria-label="Fechar o aviso"><X size={13} /></button>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
};
