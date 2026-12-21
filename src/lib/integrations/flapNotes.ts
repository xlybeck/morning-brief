import 'server-only';
import { HELSINKI_TIMEZONE, getIntegrationEnvDefaults, isModuleMock } from '@/lib/config';
import { getMockTodos } from '@/lib/mocks/morningData';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';
import type { KanbanBoardOption, TodoItem, TodosBriefing } from '@/types/briefing';

export interface CreateTodoInput {
  title: string;
  tag?: string;
  priority?: 'low' | 'normal' | 'high';
}

export interface TodoProvider {
  readonly source: 'flap_notes' | 'supabase';
  listToday(userId: string, preferredBoardId?: string): Promise<TodoItem[]>;
  toggle(userId: string, id: string, completed: boolean): Promise<TodoItem>;
  create(userId: string, input: CreateTodoInput, preferredBoardId?: string): Promise<TodoItem>;
  remove(userId: string, id: string): Promise<void>;
}

export interface FlapNoteRow {
  id: string;
  title?: string | null;
  tags?: string[] | null;
  content_json?: unknown;
  is_pinned?: boolean | null;
  is_archived?: boolean | null;
  updated_at?: string | null;
}

interface TipTapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
}

export interface KanbanTask {
  id?: string;
  title?: string;
  description?: string;
  status?: string;
  labels?: string[];
  due_date?: string;
  order?: number;
  created_at?: string;
  updated_at?: string;
  completed_at?: string;
}

interface KanbanDoc {
  meta?: Record<string, unknown>;
  type?: string;
  tasks?: KanbanTask[];
  archived_tasks?: KanbanTask[];
}

const DESIGNATED_BOARD_TAGS = new Set([
  'morning',
  'morning-brief',
  'today',
  'daily',
  'daily-tasks',
]);

function collectPlainText(node: TipTapNode | undefined): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.content)) return '';
  return node.content.map(collectPlainText).join('').replace(/\s+/g, ' ').trim();
}

function makeNoteTag(title?: string | null, fallback: string = 'TASK'): string {
  const clean = (title || '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim();
  const base = clean || fallback;
  return base.slice(0, 18).toUpperCase();
}

function isKanbanDoc(contentJson: unknown): contentJson is KanbanDoc {
  return Boolean(
    contentJson &&
      typeof contentJson === 'object' &&
      (contentJson as { type?: unknown }).type === 'kanban_board'
  );
}

/**
 * Pure helper (exported for unit tests): detects whether a Kanban board is
 * designated for the Morning Edition "Today's Tasks" module via tag or title.
 */
export function isDesignatedMorningBoard(note: FlapNoteRow): boolean {
  if (!isKanbanDoc(note.content_json)) return false;
  const tags = Array.isArray(note.tags) ? note.tags : [];
  if (tags.some((t) => DESIGNATED_BOARD_TAGS.has(t.trim().toLowerCase()))) {
    return true;
  }
  const title = (note.title || '').trim();
  return /^(today'?s?\s*tasks|morning\s*tasks|morning\s*brief)$/i.test(title);
}

/**
 * Pure helper (exported for unit tests): selects the designated Kanban board.
 * Priority: explicit `preferredBoardId` > board tagged `morning` (or titled
 * "Today's Tasks") > null (never pulls unrelated boards or regular notes).
 */
export function selectDesignatedKanbanBoard(
  notes: FlapNoteRow[],
  preferredBoardId?: string
): FlapNoteRow | null {
  const boards = notes.filter(
    (n) => !n.is_archived && isKanbanDoc(n.content_json)
  );
  if (boards.length === 0) return null;

  const trimmedPref = (preferredBoardId || '').trim();
  if (trimmedPref) {
    const exact = boards.find((b) => b.id === trimmedPref);
    if (exact) return exact;
  }

  return boards.find(isDesignatedMorningBoard) ?? null;
}

/**
 * Pure helper (exported for unit tests): builds Flap Notes search/metadata text.
 */
export function buildKanbanContentText(
  title: string,
  tasks: KanbanTask[]
): { contentText: string; wordCount: number; charCount: number } {
  const lines: string[] = [title.trim() || "Today's Tasks"];
  for (const task of tasks) {
    const t = (task.title || '').trim();
    if (!t) continue;
    const status = (task.status || 'todo').toUpperCase();
    lines.push(`[${status}] ${t}`);
    const desc = (task.description || '').trim();
    if (desc) lines.push(desc);
  }
  const contentText = lines.join('\n');
  const words = contentText.trim() ? contentText.trim().split(/\s+/).length : 0;
  return { contentText, wordCount: words, charCount: contentText.length };
}

/**
 * Pure helper (exported for unit tests): extracts and sorts tasks from a single
 * designated Kanban board (`in_progress` -> `todo` -> `done`).
 */
export function extractTasksFromKanbanBoard(
  board: FlapNoteRow,
  todayIso: string = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate
): TodoItem[] {
  if (!isKanbanDoc(board.content_json) || !Array.isArray(board.content_json.tasks)) {
    return [];
  }

  const mapTask = (task: KanbanTask, idx: number): TodoItem | null => {
    const title = (task.title || '').trim();
    if (!title || !task.id) return null;
    const labels = Array.isArray(task.labels) ? task.labels : [];
    const isHigh = labels.some((l) => /high|urgent|p0|p1/i.test(l));
    const isInProgress = task.status === 'in_progress';
    const isCompleted = task.status === 'done';

    let tag = 'TASK';
    if (isInProgress) {
      tag = 'IN PROGRESS';
    } else if (isCompleted) {
      tag = 'DONE';
    } else if (labels[0]?.trim()) {
      tag = makeNoteTag(labels[0], 'TASK');
    } else if (task.due_date) {
      tag = task.due_date === todayIso ? 'TODAY' : task.due_date.slice(5);
    }

    return {
      id: `flap-kb:${board.id}:${task.id}`,
      externalId: `${board.id}:${task.id}`,
      source: 'flap_notes',
      title,
      tag,
      priority: isHigh ? 'high' : 'normal',
      isCompleted,
      dueDate: task.due_date || todayIso,
      sortOrder: typeof task.order === 'number' ? task.order : idx,
    };
  };

  const mapped = board.content_json.tasks
    .map((task, idx) => ({ task, item: mapTask(task, idx) }))
    .filter((entry): entry is { task: KanbanTask; item: TodoItem } => entry.item !== null);

  const inProgress = mapped
    .filter((e) => e.task.status === 'in_progress')
    .sort((a, b) => a.item.sortOrder - b.item.sortOrder)
    .map((e) => e.item);

  const todo = mapped
    .filter((e) => e.task.status !== 'in_progress' && e.task.status !== 'done')
    .sort((a, b) => a.item.sortOrder - b.item.sortOrder)
    .map((e) => e.item);

  const done = mapped
    .filter((e) => e.task.status === 'done')
    .sort((a, b) => {
      const aTime = new Date(a.task.completed_at || a.task.updated_at || 0).getTime();
      const bTime = new Date(b.task.completed_at || b.task.updated_at || 0).getTime();
      return bTime - aTime;
    })
    .map((e) => e.item);

  return [...[...inProgress, ...todo].slice(0, 10), ...done.slice(0, 3)];
}

/**
 * Pure helper (exported for unit tests): extracts checklist items from Flap Notes
 * TipTap `taskItem` nodes and `kanban_board` `tasks[]`.
 */
export function extractTasksFromFlapNote(
  note: FlapNoteRow,
  todayIso: string = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate
): TodoItem[] {
  const doc = note.content_json as
    | { type?: string; content?: TipTapNode[]; tasks?: KanbanTask[] }
    | null
    | undefined;
  if (!doc || typeof doc !== 'object') return [];

  if (doc.type === 'kanban_board') {
    return extractTasksFromKanbanBoard(note, todayIso);
  }

  const items: TodoItem[] = [];
  if (doc.type === 'doc' && Array.isArray(doc.content)) {
    const tag = makeNoteTag(note.title, 'NOTE');
    let taskIdx = 0;

    const walk = (nodes: TipTapNode[]) => {
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (node.type === 'taskItem') {
          const text = collectPlainText(node);
          const currentIdx = taskIdx;
          taskIdx += 1;
          if (text) {
            items.push({
              id: `flap-tip:${note.id}:${currentIdx}`,
              externalId: `${note.id}:${currentIdx}`,
              source: 'flap_notes',
              title: text,
              tag,
              priority: 'normal',
              isCompleted: Boolean(node.attrs?.checked),
              dueDate: todayIso,
              sortOrder: currentIdx,
            });
          }
          continue;
        }
        if (Array.isArray(node.content)) {
          walk(node.content);
        }
      }
    };

    walk(doc.content);
  }

  return items;
}

/**
 * Pure helper (exported for unit tests): toggles a single task inside a cloned
 * Flap Notes `content_json` payload.
 */
export function toggleTaskInFlapContentJson(
  contentJson: unknown,
  kind: 'tip' | 'kb',
  key: string,
  completed: boolean
): { updated: unknown; title: string } {
  const cloned = JSON.parse(JSON.stringify(contentJson ?? {})) as {
    type?: string;
    content?: TipTapNode[];
    tasks?: KanbanTask[];
  };

  let matchedTitle = '';
  const nowIso = new Date().toISOString();

  if (kind === 'kb' && Array.isArray(cloned.tasks)) {
    cloned.tasks = cloned.tasks.map((task) => {
      if (task.id === key) {
        matchedTitle = (task.title || '').trim();
        const nextTask: KanbanTask = {
          ...task,
          status: completed ? 'done' : 'todo',
          updated_at: nowIso,
        };
        if (completed) {
          nextTask.completed_at = nowIso;
        } else {
          delete nextTask.completed_at;
        }
        return nextTask;
      }
      return task;
    });
    return { updated: cloned, title: matchedTitle };
  }

  if (kind === 'tip' && Array.isArray(cloned.content)) {
    const targetIdx = Number(key);
    let currentIdx = 0;

    const walk = (nodes: TipTapNode[]) => {
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (node.type === 'taskItem') {
          if (currentIdx === targetIdx) {
            matchedTitle = collectPlainText(node);
            node.attrs = { ...(node.attrs ?? {}), checked: completed };
          }
          currentIdx += 1;
          continue;
        }
        if (Array.isArray(node.content)) {
          walk(node.content);
        }
      }
    };

    walk(cloned.content);
  }

  return { updated: cloned, title: matchedTitle };
}

/**
 * Pure helper (exported for unit tests): appends a new task to a Kanban board JSON.
 */
export function addTaskToKanbanContentJson(
  contentJson: unknown,
  input: CreateTodoInput,
  todayIso: string = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate
): { updated: KanbanDoc; task: KanbanTask } {
  const cloned = JSON.parse(JSON.stringify(contentJson ?? {})) as KanbanDoc;
  const tasks = Array.isArray(cloned.tasks) ? cloned.tasks : [];
  const maxOrder = tasks.reduce(
    (max, t) => (typeof t.order === 'number' && t.order > max ? t.order : max),
    -1
  );
  const nowIso = new Date().toISOString();
  const task: KanbanTask = {
    id: `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    order: maxOrder + 1,
    title: input.title.trim(),
    description: '',
    status: 'todo',
    labels: input.priority === 'high' ? ['High Priority'] : [],
    due_date: todayIso,
    created_at: nowIso,
    updated_at: nowIso,
  };
  cloned.type = 'kanban_board';
  cloned.tasks = [...tasks, task];
  if (!Array.isArray(cloned.archived_tasks)) {
    cloned.archived_tasks = [];
  }
  return { updated: cloned, task };
}

/**
 * Pure helper (exported for unit tests): archives a task inside a Kanban board JSON
 * (non-destructive, matching the board's native `archived_tasks` list).
 */
export function archiveTaskInKanbanContentJson(
  contentJson: unknown,
  taskId: string
): KanbanDoc {
  const cloned = JSON.parse(JSON.stringify(contentJson ?? {})) as KanbanDoc;
  const tasks = Array.isArray(cloned.tasks) ? cloned.tasks : [];
  const archived = Array.isArray(cloned.archived_tasks) ? cloned.archived_tasks : [];

  const target = tasks.find((t) => t.id === taskId);
  cloned.tasks = tasks.filter((t) => t.id !== taskId);
  if (target) {
    cloned.archived_tasks = [
      { ...target, updated_at: new Date().toISOString() },
      ...archived,
    ];
  } else {
    cloned.archived_tasks = archived;
  }
  return cloned;
}

class FlapNotesApiAdapter implements TodoProvider {
  readonly source = 'flap_notes' as const;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string
  ) {}

  private get headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  async listToday(): Promise<TodoItem[]> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/todos?scope=today`, {
      headers: this.headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new Error('Unable to load tasks right now.');
    }
    const data = (await res.json()) as {
      items?: Array<{
        id: string;
        title: string;
        tag?: string;
        priority?: 'low' | 'normal' | 'high';
        completed?: boolean;
        due_date?: string;
      }>;
    };
    const today = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;
    return (data.items ?? []).map((item, idx) => ({
      id: item.id,
      externalId: item.id,
      source: 'flap_notes',
      title: item.title,
      tag: item.tag || 'TODAY',
      priority: item.priority || 'normal',
      isCompleted: Boolean(item.completed),
      dueDate: item.due_date || today,
      sortOrder: idx + 1,
    }));
  }

  async toggle(_userId: string, id: string, completed: boolean): Promise<TodoItem> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/todos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: this.headers,
      body: JSON.stringify({ completed }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new Error('Unable to update task right now.');
    }
    const updated = (await res.json()) as {
      id: string;
      title: string;
      tag?: string;
      completed?: boolean;
    };
    return {
      id: updated.id,
      externalId: updated.id,
      source: 'flap_notes',
      title: updated.title,
      tag: updated.tag || 'TODAY',
      priority: 'normal',
      isCompleted: Boolean(updated.completed),
      dueDate: getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate,
      sortOrder: 0,
    };
  }

  async create(_userId: string, input: CreateTodoInput): Promise<TodoItem> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/todos`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({
        title: input.title,
        tag: input.tag || 'TODAY',
        priority: input.priority || 'normal',
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new Error('Unable to add task right now.');
    }
    const created = (await res.json()) as {
      id: string;
      title: string;
      tag?: string;
      completed?: boolean;
    };
    return {
      id: created.id,
      externalId: created.id,
      source: 'flap_notes',
      title: created.title,
      tag: created.tag || input.tag || 'TODAY',
      priority: input.priority || 'normal',
      isCompleted: Boolean(created.completed),
      dueDate: getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate,
      sortOrder: 0,
    };
  }

  async remove(_userId: string, id: string): Promise<void> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/todos/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: this.headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      throw new Error('Unable to remove task right now.');
    }
  }
}

async function fetchUserFlapNotesForBoards(userId: string): Promise<FlapNoteRow[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .schema('flap')
    .from('notes')
    .select('id, title, tags, content_json, is_pinned, is_archived, updated_at')
    .eq('user_id', userId)
    .or('is_archived.is.null,is_archived.eq.false')
    .order('is_pinned', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(50);

  if (error || !data) return [];
  return (data as FlapNoteRow[]).filter((n) => isKanbanDoc(n.content_json));
}

export async function listUserKanbanBoards(): Promise<KanbanBoardOption[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const boards = await fetchUserFlapNotesForBoards(user.id);
  return boards.map((board) => {
    const tasks =
      isKanbanDoc(board.content_json) && Array.isArray(board.content_json.tasks)
        ? board.content_json.tasks
        : [];
    return {
      id: board.id,
      title: (board.title || 'Untitled Board').trim(),
      tags: Array.isArray(board.tags) ? board.tags : [],
      isTaggedMorning: isDesignatedMorningBoard(board),
      taskCount: tasks.filter((t) => (t.title || '').trim().length > 0).length,
    };
  });
}

class SupabaseTodoAdapter implements TodoProvider {
  readonly source = 'supabase' as const;

  async listToday(userId: string, preferredBoardId?: string): Promise<TodoItem[]> {
    const res = await this.listTodayWithMeta(userId, preferredBoardId);
    return res.items;
  }

  async listTodayWithMeta(
    userId: string,
    preferredBoardId?: string
  ): Promise<{ items: TodoItem[]; boardTitle: string | null; boardMissing: boolean }> {
    const today = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;
    const boards = await fetchUserFlapNotesForBoards(userId);
    const board = selectDesignatedKanbanBoard(boards, preferredBoardId);

    if (!board) {
      return { items: [], boardTitle: null, boardMissing: true };
    }

    return {
      items: extractTasksFromKanbanBoard(board, today),
      boardTitle: (board.title || "Today's Tasks").trim(),
      boardMissing: false,
    };
  }

  async toggle(userId: string, id: string, completed: boolean): Promise<TodoItem> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Unable to update task right now.');

    const flapMatch = id.match(/^flap-(tip|kb):([^:]+):(.+)$/);
    if (flapMatch) {
      const kind = flapMatch[1] as 'tip' | 'kb';
      const noteId = flapMatch[2];
      const key = flapMatch[3];

      const { data: note, error: fetchErr } = await supabase
        .schema('flap')
        .from('notes')
        .select('id, title, content_json')
        .eq('id', noteId)
        .eq('user_id', userId)
        .single();

      if (fetchErr || !note) {
        throw new Error('Unable to update task right now.');
      }

      const { updated, title } = toggleTaskInFlapContentJson(
        note.content_json,
        kind,
        key,
        completed
      );

      const updatePayload: Record<string, unknown> = {
        content_json: updated,
        updated_at: new Date().toISOString(),
      };

      if (kind === 'kb' && isKanbanDoc(updated)) {
        const meta = buildKanbanContentText(
          note.title || "Today's Tasks",
          Array.isArray(updated.tasks) ? updated.tasks : []
        );
        updatePayload.content_text = meta.contentText;
        updatePayload.word_count = meta.wordCount;
        updatePayload.char_count = meta.charCount;
      }

      const { error: updateErr } = await supabase
        .schema('flap')
        .from('notes')
        .update(updatePayload)
        .eq('id', noteId)
        .eq('user_id', userId);

      if (updateErr) {
        throw new Error('Unable to update task right now.');
      }

      return {
        id,
        externalId: `${noteId}:${key}`,
        source: 'flap_notes',
        title,
        tag: completed ? 'DONE' : 'TODAY',
        priority: 'normal',
        isCompleted: completed,
        dueDate: getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate,
        sortOrder: 0,
      };
    }

    const { data, error } = await supabase
      .from('todos')
      .update({
        is_completed: completed,
        completed_at: completed ? new Date().toISOString() : null,
      })
      .eq('id', Number(id))
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) throw new Error('Unable to update task right now.');
    return {
      id: String(data.id),
      externalId: data.external_id ? String(data.external_id) : null,
      source: 'supabase',
      title: String(data.title),
      tag: data.tag ? String(data.tag) : 'TODAY',
      priority: (data.priority as 'low' | 'normal' | 'high') || 'normal',
      isCompleted: Boolean(data.is_completed),
      dueDate: String(data.due_date),
      sortOrder: Number(data.sort_order ?? 0),
    };
  }

  async create(
    userId: string,
    input: CreateTodoInput,
    preferredBoardId?: string
  ): Promise<TodoItem> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Unable to add task right now.');
    const today = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;

    const boards = await fetchUserFlapNotesForBoards(userId);
    const board = selectDesignatedKanbanBoard(boards, preferredBoardId);

    if (!board) {
      throw new Error('Tag a board with "morning" in your notes to add tasks.');
    }

    const { updated, task } = addTaskToKanbanContentJson(board.content_json, input, today);
    const meta = buildKanbanContentText(
      board.title || "Today's Tasks",
      Array.isArray(updated.tasks) ? updated.tasks : []
    );

    const { error } = await supabase
      .schema('flap')
      .from('notes')
      .update({
        content_json: updated,
        content_text: meta.contentText,
        word_count: meta.wordCount,
        char_count: meta.charCount,
        updated_at: new Date().toISOString(),
      })
      .eq('id', board.id)
      .eq('user_id', userId);

    if (error) throw new Error('Unable to add task right now.');

    return {
      id: `flap-kb:${board.id}:${task.id}`,
      externalId: `${board.id}:${task.id}`,
      source: 'flap_notes',
      title: task.title || input.title,
      tag: input.priority === 'high' ? 'HIGH PRIORITY' : 'TODAY',
      priority: input.priority || 'normal',
      isCompleted: false,
      dueDate: today,
      sortOrder: task.order ?? 0,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Unable to archive task right now.');

    const kbMatch = id.match(/^flap-kb:([^:]+):(.+)$/);
    if (kbMatch) {
      const noteId = kbMatch[1];
      const taskId = kbMatch[2];

      const { data: note, error: fetchErr } = await supabase
        .schema('flap')
        .from('notes')
        .select('id, title, content_json')
        .eq('id', noteId)
        .eq('user_id', userId)
        .single();

      if (fetchErr || !note) {
        throw new Error('Unable to archive task right now.');
      }

      const updated = archiveTaskInKanbanContentJson(note.content_json, taskId);
      const meta = buildKanbanContentText(
        note.title || "Today's Tasks",
        Array.isArray(updated.tasks) ? updated.tasks : []
      );

      const { error: updateErr } = await supabase
        .schema('flap')
        .from('notes')
        .update({
          content_json: updated,
          content_text: meta.contentText,
          word_count: meta.wordCount,
          char_count: meta.charCount,
          updated_at: new Date().toISOString(),
        })
        .eq('id', noteId)
        .eq('user_id', userId);

      if (updateErr) throw new Error('Unable to archive task right now.');
      return;
    }

    if (id.startsWith('flap-tip:')) {
      return;
    }

    const { error } = await supabase
      .from('todos')
      .delete()
      .eq('id', Number(id))
      .eq('user_id', userId);
    if (error) throw new Error('Unable to remove task right now.');
  }
}

export function getTodoProvider(): TodoProvider {
  const env = getIntegrationEnvDefaults();
  if (env.flapNotesApiUrl && env.flapNotesApiKey) {
    return new FlapNotesApiAdapter(env.flapNotesApiUrl, env.flapNotesApiKey);
  }
  return new SupabaseTodoAdapter();
}

export async function fetchTodosBriefing(
  externalUrlOverride?: string,
  preferredBoardId?: string
): Promise<TodosBriefing> {
  const env = getIntegrationEnvDefaults();
  const externalUrl = externalUrlOverride || env.flapNotesPublicUrl || null;

  if (isModuleMock('todos')) {
    const mock = getMockTodos();
    return { ...mock, externalUrl };
  }

  const provider = getTodoProvider();
  if (provider.source === 'flap_notes') {
    const items = await provider.listToday('api', preferredBoardId);
    return {
      items,
      source: 'flap_notes',
      externalUrl,
      isMock: false,
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { ...getMockTodos(), externalUrl };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      items: [],
      source: 'supabase',
      externalUrl,
      requiresAuth: true,
      isMock: false,
    };
  }

  const adapter = provider as SupabaseTodoAdapter;
  const result = await adapter.listTodayWithMeta(user.id, preferredBoardId);
  return {
    items: result.items,
    source: 'flap_notes',
    externalUrl,
    boardTitle: result.boardTitle,
    boardMissing: result.boardMissing,
    isMock: false,
  };
}
