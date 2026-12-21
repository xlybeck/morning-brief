import 'server-only';
import { HELSINKI_TIMEZONE, getIntegrationEnvDefaults, isModuleMock } from '@/lib/config';
import { getMockTodos } from '@/lib/mocks/morningData';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';
import type { TodoItem, TodosBriefing } from '@/types/briefing';

export interface CreateTodoInput {
  title: string;
  tag?: string;
  priority?: 'low' | 'normal' | 'high';
}

export interface TodoProvider {
  readonly source: 'flap_notes' | 'supabase';
  listToday(userId: string): Promise<TodoItem[]>;
  toggle(userId: string, id: string, completed: boolean): Promise<TodoItem>;
  create(userId: string, input: CreateTodoInput): Promise<TodoItem>;
  remove(userId: string, id: string): Promise<void>;
}

export interface FlapNoteRow {
  id: string;
  title?: string | null;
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

interface KanbanTask {
  id?: string;
  title?: string;
  status?: string;
  labels?: string[];
  due_date?: string;
  order?: number;
}

function collectPlainText(node: TipTapNode | undefined): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.content)) return '';
  return node.content.map(collectPlainText).join('').replace(/\s+/g, ' ').trim();
}

function makeNoteTag(title?: string | null, fallback: string = 'NOTE'): string {
  const clean = (title || '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim();
  const base = clean || fallback;
  return base.slice(0, 22).toUpperCase();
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

  const items: TodoItem[] = [];

  if (doc.type === 'kanban_board' && Array.isArray(doc.tasks)) {
    const tag = makeNoteTag(note.title, 'BOARD');
    doc.tasks.forEach((task, idx) => {
      const title = (task.title || '').trim();
      if (!title || !task.id) return;
      const labels = Array.isArray(task.labels) ? task.labels : [];
      const isHigh = labels.some((l) => /high|urgent|p0|p1/i.test(l));
      const isCompleted = task.status === 'done';
      items.push({
        id: `flap-kb:${note.id}:${task.id}`,
        externalId: `${note.id}:${task.id}`,
        source: 'flap_notes',
        title,
        tag,
        priority: isHigh ? 'high' : 'normal',
        isCompleted,
        dueDate: task.due_date || todayIso,
        sortOrder: typeof task.order === 'number' ? task.order : idx,
      });
    });
    return items;
  }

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

  if (kind === 'kb' && Array.isArray(cloned.tasks)) {
    cloned.tasks = cloned.tasks.map((task) => {
      if (task.id === key) {
        matchedTitle = (task.title || '').trim();
        return {
          ...task,
          status: completed ? 'done' : 'todo',
          updated_at: new Date().toISOString(),
        };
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

class SupabaseTodoAdapter implements TodoProvider {
  readonly source = 'supabase' as const;

  private mapRow(row: Record<string, unknown>): TodoItem {
    return {
      id: String(row.id),
      externalId: row.external_id ? String(row.external_id) : null,
      source: (row.source as 'flap_notes' | 'supabase') || 'supabase',
      title: String(row.title),
      tag: row.tag ? String(row.tag) : 'TODAY',
      priority: (row.priority as 'low' | 'normal' | 'high') || 'normal',
      isCompleted: Boolean(row.is_completed),
      completedLabel: row.completed_at
        ? new Intl.DateTimeFormat('en-GB', {
            timeZone: HELSINKI_TIMEZONE,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(String(row.completed_at)))
        : null,
      dueDate: String(row.due_date),
      sortOrder: Number(row.sort_order ?? 0),
    };
  }

  async listToday(userId: string): Promise<TodoItem[]> {
    const supabase = await createClient();
    if (!supabase) return [];
    const today = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;

    const [ownResult, flapResult] = await Promise.allSettled([
      supabase
        .from('todos')
        .select('*')
        .eq('user_id', userId)
        .lte('due_date', today)
        .order('is_completed', { ascending: true })
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(12),
      supabase
        .schema('flap')
        .from('notes')
        .select('id, title, content_json, is_pinned, is_archived, updated_at')
        .eq('user_id', userId)
        .or('is_archived.is.null,is_archived.eq.false')
        .order('is_pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(15),
    ]);

    const ownItems: TodoItem[] =
      ownResult.status === 'fulfilled' && !ownResult.value.error
        ? (ownResult.value.data ?? []).map((row) =>
            this.mapRow(row as Record<string, unknown>)
          )
        : [];

    const flapItems: TodoItem[] = [];
    if (flapResult.status === 'fulfilled' && !flapResult.value.error) {
      for (const note of (flapResult.value.data ?? []) as FlapNoteRow[]) {
        flapItems.push(...extractTasksFromFlapNote(note, today));
      }
    }

    const combined = [...ownItems, ...flapItems];
    const open = combined.filter((i) => !i.isCompleted).slice(0, 8);
    const done = combined.filter((i) => i.isCompleted).slice(0, 2);
    return [...open, ...done];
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

      const { error: updateErr } = await supabase
        .schema('flap')
        .from('notes')
        .update({
          content_json: updated,
          updated_at: new Date().toISOString(),
        })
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
        tag: makeNoteTag(note.title, kind === 'kb' ? 'BOARD' : 'NOTE'),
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
    return this.mapRow(data as Record<string, unknown>);
  }

  async create(userId: string, input: CreateTodoInput): Promise<TodoItem> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Unable to add task right now.');
    const today = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;
    const { data, error } = await supabase
      .from('todos')
      .insert({
        user_id: userId,
        source: 'supabase',
        title: input.title,
        tag: input.tag || 'TODAY',
        priority: input.priority || 'normal',
        due_date: today,
      })
      .select('*')
      .single();

    if (error) throw new Error('Unable to add task right now.');
    return this.mapRow(data as Record<string, unknown>);
  }

  async remove(userId: string, id: string): Promise<void> {
    if (id.startsWith('flap-tip:') || id.startsWith('flap-kb:')) {
      return;
    }
    const supabase = await createClient();
    if (!supabase) throw new Error('Unable to remove task right now.');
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

export async function fetchTodosBriefing(externalUrlOverride?: string): Promise<TodosBriefing> {
  const env = getIntegrationEnvDefaults();
  const externalUrl = externalUrlOverride || env.flapNotesPublicUrl || null;

  if (isModuleMock('todos')) {
    const mock = getMockTodos();
    return { ...mock, externalUrl };
  }

  const provider = getTodoProvider();
  if (provider.source === 'flap_notes') {
    const items = await provider.listToday('api');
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

  const items = await provider.listToday(user.id);
  return {
    items,
    source: 'supabase',
    externalUrl,
    isMock: false,
  };
}
