import { NextResponse } from 'next/server';
import { z } from 'zod';
import { HELSINKI_TIMEZONE, isModuleMock } from '@/lib/config';
import { fetchTodosBriefing, getTodoProvider } from '@/lib/integrations/flapNotes';
import { getEffectivePreferences } from '@/lib/preferences-server';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  tag: z.string().trim().max(24).optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
});

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchTodosBriefing(
      prefs.flapNotesUrl || undefined,
      prefs.tasksBoardId || undefined
    );
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load todos';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid todo' }, { status: 400 });
    }

    if (isModuleMock('todos')) {
      return NextResponse.json(
        {
          id: `mock-${Date.now()}`,
          source: 'mock',
          title: parsed.data.title,
          tag: parsed.data.tag || 'TODAY',
          priority: parsed.data.priority || 'normal',
          isCompleted: false,
          dueDate: getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate,
          sortOrder: 0,
        },
        { status: 201 }
      );
    }

    const provider = getTodoProvider();
    if (provider.source === 'flap_notes') {
      const created = await provider.create('api', parsed.data);
      return NextResponse.json(created, { status: 201 });
    }

    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Unable to save task right now.' }, { status: 503 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const prefs = await getEffectivePreferences();
    const created = await provider.create(
      user.id,
      parsed.data,
      prefs.tasksBoardId || undefined
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create todo';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
