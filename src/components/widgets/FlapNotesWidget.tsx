'use client';

import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import type { TodoItem, TodosBriefing } from '@/types/briefing';

export function FlapNotesWidget({ initial }: { initial: TodosBriefing }) {
  const [items, setItems] = useState<TodoItem[]>(initial.items);
  const [newTitle, setNewTitle] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [showAddInput, setShowAddInput] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openCount = items.filter((item) => !item.isCompleted).length;

  const handleToggle = async (id: string, nextCompleted: boolean) => {
    setErrorMsg(null);
    const prev = items;
    setItems((curr) =>
      curr.map((item) =>
        item.id === id
          ? {
              ...item,
              isCompleted: nextCompleted,
              tag: nextCompleted ? 'DONE · NOW' : item.tag.replace(/^DONE\s*·\s*/i, '') || 'TODAY',
            }
          : item
      )
    );

    try {
      const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });
      if (!res.ok) throw new Error('Could not update item');
    } catch {
      setItems(prev);
      setErrorMsg('Sync failed. Change reverted.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || isAdding) return;

    setIsAdding(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, tag: 'TODAY', priority: 'normal' }),
      });
      if (!res.ok) throw new Error('Could not add item');
      const created = (await res.json()) as TodoItem;
      setItems((curr) => [created, ...curr]);
      setNewTitle('');
      setShowAddInput(false);
    } catch {
      setErrorMsg('Unable to add item right now.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    const prev = items;
    setItems((curr) => curr.filter((i) => i.id !== id));
    try {
      const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
    } catch {
      setItems(prev);
      setErrorMsg('Unable to remove item.');
    }
  };

  const completedCount = items.filter((item) => item.isCompleted).length;
  const statusLabel =
    items.length > 0 && openCount === 0
      ? 'ALL CLEAR'
      : `${completedCount} COMPLETED`;

  return (
    <Card variant="action" className="h-full">
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <h2 className="font-headline text-headline-md text-on-surface">
            Today&apos;s Tasks
          </h2>
          <span className="font-mono text-label-sm uppercase text-primary tabular-nums">
            {openCount} OF {items.length} OPEN
          </span>
        </header>

        {initial.requiresAuth ? (
          <p className="font-body text-body-sm text-on-surface-variant">
            Sign in to view and update today&apos;s tasks.
          </p>
        ) : initial.boardMissing ? (
          <div className="flex flex-col gap-gutter-sm py-gutter-sm">
            <p className="font-body text-body-sm text-on-surface-variant text-pretty">
              No task board linked yet. Tag any Kanban board with &ldquo;morning&rdquo; in your notes, or choose one in Preferences.
            </p>
            <Link
              href="/settings#tasks"
              className="font-label text-label-lg text-primary hover:underline w-fit"
            >
              Choose board
            </Link>
          </div>
        ) : (
          <fieldset className="flex flex-col gap-1">
            <legend className="sr-only">Today&apos;s tasks</legend>
            {items.length === 0 ? (
              <p className="font-body text-body-sm text-outline py-gutter-sm">
                Nothing open for today. Add a task below or on your board.
              </p>
            ) : (
              items.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 group/row">
                  <div className="min-w-0 flex-1">
                    <Checkbox
                      name="daily-tasks"
                      checked={item.isCompleted}
                      onChange={(checked) => handleToggle(item.id, checked)}
                      title={item.title}
                      meta={item.tag}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Archive ${item.title}`}
                    title="Archive task"
                    className="mt-1 p-1.5 inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-outline opacity-65 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100 focus-visible:opacity-100 hover:text-error transition-opacity duration-120 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </fieldset>
        )}

        {showAddInput ? (
          <form onSubmit={handleCreate} className="flex items-center gap-gutter-sm pt-1">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add today's item..."
              autoFocus
              className="flex-1 min-w-0 min-h-[40px] bg-surface-container-lowest border border-outline-variant rounded-sm px-2.5 py-1.5 font-body text-base md:text-body-sm text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAdding || !newTitle.trim()}
              className="px-2.5 py-1.5 rounded-sm bg-primary text-on-primary font-mono text-label-sm uppercase hover:bg-primary-container disabled:opacity-50 cursor-pointer"
            >
              Add
            </button>
          </form>
        ) : null}

        {errorMsg ? (
          <p className="font-mono text-label-sm text-error">{errorMsg}</p>
        ) : null}
      </div>

      <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-between gap-gutter-sm">
        <span className="font-mono text-label-sm text-outline tabular-nums truncate">
          {initial.boardTitle
            ? `${initial.boardTitle.toUpperCase()} · ${statusLabel}`
            : statusLabel}
        </span>
        <div className="flex items-center gap-gutter-md shrink-0">
          {!initial.requiresAuth && !initial.boardMissing ? (
            <button
              type="button"
              onClick={() => setShowAddInput((v) => !v)}
              className="inline-flex items-center gap-1 font-label text-label-lg text-on-surface-variant hover:text-primary transition-colors duration-120 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          ) : null}
          {initial.externalUrl ? (
            <a
              href={initial.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-label text-label-lg text-primary hover:underline"
            >
              Open board
            </a>
          ) : null}
        </div>
      </footer>
    </Card>
  );
}
