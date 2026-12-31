import type { Project } from '../types/project';
import { contentOf, printOf } from './fileSync.ts';
import { mergeProjects } from './mergeProjects.ts';

/** The project as the room has it. The number grows at each save, and says who has an old version. */
export interface RoomVersion {
  revision: number;
  project: Project;
}

/** The database answered no, and asking again does not change it. The message is for the person. */
export class RoomRefusal extends Error {}

export interface RoomLine {
  open: () => Promise<RoomVersion>;
  /** With the project when the room was no longer in `revision`: nothing was saved, and this is what it has. */
  save: (project: Project, revision: number) => Promise<{ revision: number } | RoomVersion>;
  announce: () => void;
}

export type RoomState = 'saved' | 'saving' | 'offline' | 'refused';

export interface RoomScreen {
  current: () => Project | undefined;
  receive: (join: (mine: Project) => Project) => void;
  show: (state: RoomState, reason?: string) => void;
  /** What the group had where both wrote at the same time, and what is here took its place. */
  keepCopy: (theirs: Project) => void;
  /** Both sides are equal now. */
  agree?: (project: Project) => void;
}

const WAITS = { edit: 400, retry: 2000, longestRetry: 30000 };
/** Two people writing in the same field meet at each save: one copy tells it, until they stop for a while. */
const SAME_MEETING = 60000;

/**
 * Keeps the project of the screen and the one of the room equal, one question to the database at a time, so that no answer
 * passes another. A save says which version it started from. If the room has moved on, the two changes are joined, and
 * the result is sent.
 */
export class RoomSync {
  private readonly line: RoomLine;
  private readonly screen: RoomScreen;
  private readonly waits: typeof WAITS;
  private agreed: RoomVersion;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What was sent and had no answer, short: any of them may have been saved. */
  private unanswered: string[] = [];
  /** Where both wrote, and when it last happened. */
  private readonly meetings = new Map<string, number>();
  private hasNews = false;
  private hasMore = false;
  private failures = 0;
  private isStopped = false;

  constructor(line: RoomLine, start: RoomVersion, screen: RoomScreen, waits = WAITS) {
    this.line = line;
    this.agreed = start;
    this.screen = screen;
    this.waits = waits;
  }

  /** Something may have changed here. */
  changed(): void {
    // Without network, the next attempt already takes it
    if (this.failures === 0) this.runAfter(this.waits.edit);
  }

  /** Something may have changed there: a colleague told, or this side was away. */
  news(): void {
    this.hasNews = true;
    void this.run();
  }

  /** Sends what is still only here. False when it could not. */
  async finish(): Promise<boolean> {
    await this.running;
    await this.run();
    return !this.isPending();
  }

  stop(): void {
    this.isStopped = true;
    clearTimeout(this.timer);
  }

  private isPending(): boolean {
    const mine = this.screen.current();
    return !!mine && contentOf(mine) !== contentOf(this.agreed.project);
  }

  private runAfter(wait: number): void {
    clearTimeout(this.timer);
    if (!this.isStopped) this.timer = setTimeout(() => void this.run(), wait);
  }

  private run(): Promise<void> {
    this.hasMore = true;
    if (!this.isStopped && this.isPending()) this.screen.show('saving');
    this.running ??= this.work().finally(() => { this.running = null; });
    return this.running;
  }

  private async work(): Promise<void> {
    clearTimeout(this.timer);
    try {
      while (this.hasMore && !this.isStopped) {
        this.hasMore = false;
        if (this.hasNews) {
          this.hasNews = false;
          const found = await this.line.open().catch((error: unknown) => {
            this.hasNews = true;
            throw error;
          });
          this.take(found);
        }
        const mine = this.screen.current();
        if (this.isStopped || !mine || !this.isPending()) continue;
        this.unanswered.push(printOf(contentOf(mine)));
        const answer = await this.line.save(mine, this.agreed.revision);
        if ('project' in answer) {
          this.take(answer);
          this.hasMore = true;
        } else {
          this.agree({ revision: answer.revision, project: mine });
          this.line.announce();
          // What was written in the meantime did not go
          if (this.isPending()) this.hasMore = true;
        }
      }
      this.failures = 0;
      if (!this.isStopped) this.screen.show('saved');
    } catch (error) {
      if (this.isStopped) return;
      if (error instanceof RoomRefusal) {
        this.failures = 0;
        this.screen.show('refused', error.message);
        return;
      }
      this.screen.show('offline');
      this.runAfter(Math.min(this.waits.longestRetry, this.waits.retry * 2 ** this.failures++));
    }
  }

  private take(found: RoomVersion): void {
    // The number only grows: a smaller one is an answer that came late
    if (this.isStopped || found.revision <= this.agreed.revision) return;
    // What this side saved without knowing is not the work of a colleague, and the colleagues were not told of it
    const isMine = this.unanswered.includes(printOf(contentOf(found.project)));
    const before = isMine ? found.project : this.agreed.project;
    if (isMine) this.line.announce();
    const mine = this.screen.current();
    if (mine && this.isNewMeeting(mergeProjects(before, mine, found.project).overlaps)) this.screen.keepCopy(found.project);
    this.screen.receive(current => mergeProjects(before, current, found.project).project);
    this.agree(found);
  }

  private isNewMeeting(places: string[]): boolean {
    const now = Date.now();
    const isNew = places.some(place => now - (this.meetings.get(place) ?? -Infinity) > SAME_MEETING);
    places.forEach(place => this.meetings.set(place, now));
    return isNew;
  }

  private agree(version: RoomVersion): void {
    this.unanswered = [];
    this.agreed = version;
    this.screen.agree?.(version.project);
  }
}
