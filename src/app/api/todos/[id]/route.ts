import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isModuleMock } from '@/lib/config';
import { getTodoProvider } from '@/lib/integrations/flapNotes';
import { createClient } from '@/lib/supabase/server';

const patchSchema = z.object({
  isCompleted: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    if (isModuleMock('todos')) {
      return NextResponse.json({ id, isCompleted: parsed.data.isCompleted, source: 'mock' });
    }

    const provider = getTodoProvider();
    if (provider.source === 'flap_notes') {
      const updated = await provider.toggle('api', id, parsed.data.isCompleted);
      return NextResponse.json(updated);
    }

    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Unable to update task right now.' }, { status: 503 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const updated = await provider.toggle(user.id, id, parsed.data.isCompleted);
    return NextResponse.json(updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update todo';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (isModuleMock('todos')) {
      return NextResponse.json({ deleted: true, id });
    }

    const provider = getTodoProvider();
    if (provider.source === 'flap_notes') {
      await provider.remove('api', id);
      return NextResponse.json({ deleted: true, id });
    }

    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Unable to remove task right now.' }, { status: 503 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    await provider.remove(user.id, id);
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to delete todo';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
