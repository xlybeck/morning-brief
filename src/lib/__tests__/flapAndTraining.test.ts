import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  addTaskToKanbanContentJson,
  archiveTaskInKanbanContentJson,
  buildKanbanContentText,
  extractTasksFromFlapNote,
  extractTasksFromKanbanBoard,
  selectDesignatedKanbanBoard,
  toggleTaskInFlapContentJson,
} from '@/lib/integrations/flapNotes';
import { buildTrainingFromSportsDashboard } from '@/lib/integrations/training';

describe('flapNotes extraction and toggle', () => {
  it('extracts and toggles TipTap taskItem nodes', () => {
    const contentJson = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Shopping' }] },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Coffee beans' }] }],
            },
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oat milk' }] }],
            },
          ],
        },
      ],
    };

    const items = extractTasksFromFlapNote(
      { id: 'note-1', title: 'Groceries', content_json: contentJson },
      '2026-12-21'
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: 'flap-tip:note-1:0',
      title: 'Coffee beans',
      tag: 'GROCERIES',
      isCompleted: false,
      source: 'flap_notes',
    });
    expect(items[1].isCompleted).toBe(true);

    const toggled = toggleTaskInFlapContentJson(contentJson, 'tip', '0', true);
    expect(toggled.title).toBe('Coffee beans');
    const reExtracted = extractTasksFromFlapNote(
      { id: 'note-1', title: 'Groceries', content_json: toggled.updated },
      '2026-12-21'
    );
    expect(reExtracted[0].isCompleted).toBe(true);
    expect(reExtracted[1].isCompleted).toBe(true);
  });

  it('extracts and toggles kanban_board tasks', () => {
    const contentJson = {
      type: 'kanban_board',
      tasks: [
        {
          id: 't-1',
          title: 'Finalize quarterly roadmap',
          status: 'todo',
          labels: ['High Priority'],
          order: 0,
        },
        {
          id: 't-2',
          title: 'Archive old specs',
          status: 'done',
          labels: [],
          order: 1,
        },
      ],
    };

    const items = extractTasksFromFlapNote(
      { id: 'board-1', title: 'Task Board', content_json: contentJson },
      '2026-12-21'
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: 'flap-kb:board-1:t-1',
      priority: 'high',
      isCompleted: false,
    });
    expect(items[1].isCompleted).toBe(true);

    const toggled = toggleTaskInFlapContentJson(contentJson, 'kb', 't-1', true);
    const reExtracted = extractTasksFromFlapNote(
      { id: 'board-1', title: 'Task Board', content_json: toggled.updated },
      '2026-12-21'
    );
    expect(reExtracted[0].isCompleted).toBe(true);
  });

  it('selects designated Kanban board by explicit id, then morning tag, then title, never untagged boards', () => {
    const templateBoard = {
      id: 'b-template',
      title: 'Task Board',
      tags: ['tasks'],
      is_archived: false,
      content_json: { type: 'kanban_board', tasks: [] },
    };
    const morningBoard = {
      id: 'b-morning',
      title: 'My Focus',
      tags: ['morning'],
      is_archived: false,
      content_json: { type: 'kanban_board', tasks: [] },
    };
    const titledBoard = {
      id: 'b-titled',
      title: "Today's Tasks",
      tags: [],
      is_archived: false,
      content_json: { type: 'kanban_board', tasks: [] },
    };
    const regularNote = {
      id: 'n-shopping',
      title: 'Shopping',
      tags: ['morning'],
      is_archived: false,
      content_json: { type: 'doc', content: [] },
    };

    expect(selectDesignatedKanbanBoard([regularNote, templateBoard])).toBeNull();
    expect(selectDesignatedKanbanBoard([regularNote, templateBoard, titledBoard])?.id).toBe(
      'b-titled'
    );
    expect(
      selectDesignatedKanbanBoard([regularNote, templateBoard, morningBoard, titledBoard])?.id
    ).toBe('b-morning');
    expect(
      selectDesignatedKanbanBoard(
        [regularNote, templateBoard, morningBoard, titledBoard],
        'b-template'
      )?.id
    ).toBe('b-template');
  });

  it('sorts Kanban tasks (in_progress -> todo -> done) and supports add + archive', () => {
    const baseBoard = {
      id: 'b-1',
      title: "Today's Tasks",
      tags: ['morning'],
      content_json: {
        type: 'kanban_board',
        tasks: [
          { id: 'done-1', title: 'Finished item', status: 'done', order: 0 },
          { id: 'todo-1', title: 'Next item', status: 'todo', labels: ['High Priority'], order: 1 },
          { id: 'prog-1', title: 'Active item', status: 'in_progress', order: 0 },
        ],
        archived_tasks: [],
      },
    };

    const sorted = extractTasksFromKanbanBoard(baseBoard, '2026-12-21');
    expect(sorted.map((t) => t.title)).toEqual(['Active item', 'Next item', 'Finished item']);
    expect(sorted[0].tag).toBe('IN PROGRESS');
    expect(sorted[1].priority).toBe('high');
    expect(sorted[2].tag).toBe('DONE');

    const { updated: afterAdd, task: addedTask } = addTaskToKanbanContentJson(
      baseBoard.content_json,
      { title: 'Book flights', priority: 'normal' },
      '2026-12-21'
    );
    expect(addedTask.title).toBe('Book flights');
    expect(afterAdd.tasks).toHaveLength(4);

    const textMeta = buildKanbanContentText("Today's Tasks", afterAdd.tasks ?? []);
    expect(textMeta.contentText).toContain('[TODO] Book flights');
    expect(textMeta.wordCount).toBeGreaterThan(3);

    const afterArchive = archiveTaskInKanbanContentJson(afterAdd, String(addedTask.id));
    expect(afterArchive.tasks).toHaveLength(3);
    expect(afterArchive.archived_tasks).toHaveLength(1);
    expect(afterArchive.archived_tasks?.[0].title).toBe('Book flights');
  });
});

describe('buildTrainingFromSportsDashboard', () => {
  it('renders scheduled plan session with Garmin biometrics and 7D volume', () => {
    const result = buildTrainingFromSportsDashboard({
      plans: [
        {
          start_date: '2026-12-21',
          end_date: '2026-12-27',
          plan: {
            days: [
              {
                date: '2026-12-21',
                is_rest_day: false,
                sessions: [
                  {
                    sport: 'run',
                    title: 'Threshold Intervals',
                    intensity: 'threshold',
                    duration_min: 50,
                    description: '10 min warm-up + 4 x 5 min steady threshold.',
                  },
                ],
              },
            ],
          },
        },
      ],
      garmin: [
        {
          date: '2026-12-21',
          data: { hrv_ms: 48.2, sleep_hours: 7.5, sleep_score: 84 },
        },
      ],
      activities: [
        { name: 'Morning Ride', type: 'Ride', moving_time: 3600, start_date_local: '2026-12-19T08:00:00' },
        { name: 'Easy Run', type: 'Run', moving_time: 2700, start_date_local: '2026-12-20T09:00:00' },
      ],
      todayIso: '2026-12-21',
      dashboardUrl: 'https://training.example.com',
    });

    expect(result.title).toBe('Threshold Intervals');
    expect(result.focus).toBe('Run · Threshold');
    expect(result.durationMinutes).toBe(50);
    expect(result.readinessScore).toBe(84);
    expect(result.metrics).toEqual([
      { label: '7D VOLUME', value: '1h 45m' },
      { label: 'HRV', value: '48 ms' },
      { label: 'SLEEP', value: '7h 30m' },
    ]);
  });

  it('handles rest day and completed activity fallback cleanly', () => {
    const rest = buildTrainingFromSportsDashboard({
      plans: [
        {
          start_date: '2026-12-21',
          end_date: '2026-12-27',
          plan: {
            days: [{ date: '2026-12-21', is_rest_day: true, sessions: [] }],
          },
        },
      ],
      garmin: [],
      activities: [],
      todayIso: '2026-12-21',
      dashboardUrl: 'https://training.example.com',
    });
    expect(rest.title).toBe('Rest & Recovery Day');

    const completed = buildTrainingFromSportsDashboard({
      plans: [],
      garmin: [],
      activities: [
        {
          name: 'Lunch Tempo Run',
          type: 'Run',
          start_date_local: '2026-12-21T12:15:00',
          distance: 10200,
          moving_time: 2640,
          average_heartrate: 158,
        },
      ],
      todayIso: '2026-12-21',
      dashboardUrl: 'https://training.example.com',
    });
    expect(completed.title).toBe('Lunch Tempo Run');
    expect(completed.focus).toBe('Run · Completed');
    expect(completed.notes).toBe('10.2 km · Avg HR 158 bpm');
  });
});
