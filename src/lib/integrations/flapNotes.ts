import 'server-only';
import { HELSINKI_TIMEZONE, getIntegrationEnvDefaults, isMockMode } from '@/lib/config';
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

/**
 * Modular adapter for Flap Notes.
 * When FLAP_NOTES_API_URL and FLAP_NOTES_API_KEY are set in `.env.local`,
 * wire your exact API endpoints and payload schema inside these methods.
 */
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
      throw new Error(`Flap Notes API responded HTTP ${res.status}`);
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
      tag: item.tag || 'FLAP NOTES',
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
      throw new Error(`Flap Notes toggle failed HTTP ${res.status}`);
    }
    const updated = (await res.json()) as { id: string; title: string; tag?: string; completed?: boolean };
    return {
      id: updated.id,
      externalId: updated.id,
      source: 'flap_notes',
      title: updated.title,
      tag: updated.tag || 'FLAP NOTES',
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
      throw new Error(`Flap Notes create failed HTTP ${res.status}`);
    }
    const created = (await res.json()) as { id: string; title: string; tag?: string; completed?: boolean };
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
      throw new Error(`Flap Notes delete failed HTTP ${res.status}`);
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
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .eq('user_id', userId)
      .lte('due_date', today)
      .order('is_completed', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(12);

    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => this.mapRow(row as Record<string, unknown>));
  }

  async toggle(userId: string, id: string, completed: boolean): Promise<TodoItem> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Supabase client unavailable');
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

    if (error) throw new Error(error.message);
    return this.mapRow(data as Record<string, unknown>);
  }

  async create(userId: string, input: CreateTodoInput): Promise<TodoItem> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Supabase client unavailable');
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

    if (error) throw new Error(error.message);
    return this.mapRow(data as Record<string, unknown>);
  }

  async remove(userId: string, id: string): Promise<void> {
    const supabase = await createClient();
    if (!supabase) throw new Error('Supabase client unavailable');
    const { error } = await supabase
      .from('todos')
      .delete()
      .eq('id', Number(id))
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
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

  if (isMockMode()) {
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
