import type { LinkStatus } from '../components/repository/useRepositoryFiles';

export interface FileLine {
  tone: 'ok' | 'attention' | 'problem';
  text: string;
  action?: { label: string; does: 'open' | 'reconnect' | 'details' };
}

/**
 * Next to the phrase for the chat: does the AI see this project? It reads the file of the repository, and never the browser. Whoever goes to
 * the chat with the folder closed hears that nothing was written, and does not know why.
 */
export function projectFileLine(view: { path: string; status: LinkStatus } | undefined, canOpenFolder: boolean): FileLine {
  if (!view && !canOpenFolder) {
    return {
      tone: 'attention',
      text: 'Este navegador não abre pastas. Antes de ir ao chat, clique em Backup JSON e guarde o arquivo em docs/case, por cima do anterior. Na volta, clique em Abrir e traga o arquivo de novo.'
    };
  }
  if (!view) {
    return {
      tone: 'attention',
      text: 'A IA não vê este projeto: ele está só neste navegador. Abra a pasta do repositório antes de ir ao chat.',
      action: { label: 'Abrir a pasta do repositório', does: 'open' }
    };
  }
  const file = view.path.split('/').pop();
  if (view.status === 'saved') return { tone: 'ok', text: `Você e a IA estão no mesmo arquivo: ${view.path}. O que muda aqui já está salvo nele.` };
  if (view.status === 'waiting') {
    return {
      tone: 'attention',
      text: 'O arquivo do repositório está fechado desde a última visita. O que você mudar agora não chega à IA.',
      action: { label: `Reconectar ${file}`, does: 'reconnect' }
    };
  }
  if (view.status === 'unreadable') {
    return {
      tone: 'problem',
      text: `${view.path} não abre como projeto, e nada está sendo salvo nele. Se a IA terminou de escrever, peça no chat: rode npm run case e corrija o arquivo.`,
      action: { label: 'Ver o que fazer', does: 'details' }
    };
  }
  return { tone: 'problem', text: `Há um problema com ${view.path}, e nada está sendo salvo nele. Resolva antes de ir ao chat.`, action: { label: 'Ver o que fazer', does: 'details' } };
}
