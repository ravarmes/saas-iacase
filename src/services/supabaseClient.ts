import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type { Project } from '../types/project';
import { withLists } from '../utils/openedProject';
import { RoomRefusal, type RoomLine, type RoomVersion } from '../utils/roomSync';

const STORAGE_KEY_SUPABASE_URL = 'iacase_supabase_url';
const STORAGE_KEY_SUPABASE_KEY = 'iacase_supabase_anon_key';

const ENV_SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const ENV_SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseConfig(): SupabaseConfig {
  const localUrl = localStorage.getItem(STORAGE_KEY_SUPABASE_URL);
  const localKey = localStorage.getItem(STORAGE_KEY_SUPABASE_KEY);

  return {
    url: localUrl || ENV_SUPABASE_URL,
    anonKey: localKey || ENV_SUPABASE_KEY,
  };
}

export function saveSupabaseConfig(config: SupabaseConfig): void {
  if (config.url) {
    localStorage.setItem(STORAGE_KEY_SUPABASE_URL, config.url.trim());
  } else {
    localStorage.removeItem(STORAGE_KEY_SUPABASE_URL);
  }

  if (config.anonKey) {
    localStorage.setItem(STORAGE_KEY_SUPABASE_KEY, config.anonKey.trim());
  } else {
    localStorage.removeItem(STORAGE_KEY_SUPABASE_KEY);
  }

  supabaseInstance = null;
}

export function sanitizeSupabaseUrl(url: string): string {
  if (!url) return '';
  let cleaned = url.trim();
  // Remove sufixos comuns que o usuário pode ter copiado do painel REST/API
  cleaned = cleaned.replace(/\/rest\/v1\/?$/i, '');
  cleaned = cleaned.replace(/\/+$/, '');
  return cleaned;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseInstance) return supabaseInstance;

  const config = getSupabaseConfig();
  const rawUrl = config.url;
  const anonKey = config.anonKey;

  if (!rawUrl || !anonKey) {
    return null;
  }

  const cleanUrl = sanitizeSupabaseUrl(rawUrl);

  try {
    supabaseInstance = createClient(cleanUrl, anonKey, {
      db: { timeout: LONGEST_ANSWER },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    return supabaseInstance;
  } catch (err) {
    console.error('Erro ao inicializar Supabase client:', err);
    return null;
  }
}

/** Without a limit, one answer that never comes holds all that is written after it. Long enough for 3 MB in a slow network. */
const LONGEST_ANSWER = 30000;

/** The table and the functions of the shared database carry this prefix: see supabase/schema.sql. */
const OPEN_ROOM = 'saas_iacase_open_project';
const SAVE_ROOM = 'saas_iacase_save_project';
const PROJECT_CHANGED = 'project-changed';
/** Without the live channel (a network that blocks it), the news are asked for from time to time. */
const ASK_EVERY = 10000;

const NOT_PREPARED = 'O banco das salas ainda não foi preparado. Avise quem cuida do IACASE.';
const NO_ANSWER = 'Não deu para falar com o banco das salas. Confira a internet e tente de novo.';

async function ask<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new RoomRefusal('O banco das salas não está configurado.');
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return data as T;
  console.error(`Erro em ${name}:`, error);
  // The database answers this when supabase/schema.sql was never run in it
  if (error.code === 'PGRST202') throw new RoomRefusal(NOT_PREPARED);
  // The messages of the function itself (RAISE EXCEPTION in schema.sql) are already for the person
  if (['22023', '53400', 'P0002'].includes(error.code)) throw new RoomRefusal(error.message);
  throw new Error(NO_ANSWER);
}

const openedVersion = ({ revision, project }: RoomVersion): RoomVersion => ({ revision, project: withLists(project) });

/** Null when there is no room with this code. */
export async function openRoom(code: string): Promise<RoomVersion | null> {
  const found = await ask<RoomVersion | null>(OPEN_ROOM, { p_code: code });
  return found && openedVersion(found);
}

/** Without a revision it creates the room. */
async function saveInRoom(code: string, project: Project, revision: number | null): Promise<{ revision: number } | RoomVersion> {
  const answer = await ask<{ revision: number; project?: Project }>(SAVE_ROOM, { p_code: code, p_name: project.name, p_data: project, p_revision: revision });
  return answer.project ? openedVersion({ revision: answer.revision, project: answer.project }) : { revision: answer.revision };
}

export async function createRoom(code: string, project: Project): Promise<RoomVersion> {
  const { revision } = await saveInRoom(code, project, null);
  return { revision, project };
}

export interface PresenceState {
  user: string;
  onlineAt: string;
}

/** The live side of a room: who is in it, and the news that someone saved. The project itself only goes through the functions. */
export function enterRoom(code: string, userName: string, onNews: () => void, onPresenceUpdate: (users: string[]) => void): RoomLine & { leave: () => void } {
  const line = {
    open: async () => {
      const found = await openRoom(code);
      if (!found) throw new RoomRefusal('Esta sala não existe mais. O projeto continua neste navegador.');
      return found;
    },
    save: (project: Project, revision: number) => saveInRoom(code, project, revision)
  };
  const supabase = getSupabaseClient();
  if (!supabase) return { ...line, announce: () => {}, leave: () => {} };

  const channel: RealtimeChannel = supabase.channel(`saas_iacase_room_${code}`, { config: { presence: { key: userName } } });
  let isOpen = true;
  let isLive = false;
  channel.on('broadcast', { event: PROJECT_CHANGED }, onNews);
  channel.on('presence', { event: 'sync' }, () => onPresenceUpdate(Object.keys(channel.presenceState<PresenceState>())));
  channel.subscribe(status => {
    if (!isOpen) return;
    isLive = status === 'SUBSCRIBED';
    if (!isLive) return;
    void channel.track({ user: userName, onlineAt: new Date().toISOString() });
    // The news given while the channel was down are not given again
    onNews();
  });

  const asking = setInterval(() => {
    if (!isLive) onNews();
  }, ASK_EVERY);
  const onReturn = () => {
    if (document.visibilityState === 'visible') onNews();
  };
  window.addEventListener('online', onNews);
  document.addEventListener('visibilitychange', onReturn);

  return {
    ...line,
    announce: () => void channel.send({ type: 'broadcast', event: PROJECT_CHANGED, payload: {} }),
    leave: () => {
      isOpen = false;
      clearInterval(asking);
      window.removeEventListener('online', onNews);
      document.removeEventListener('visibilitychange', onReturn);
      void supabase.removeChannel(channel);
    }
  };
}
