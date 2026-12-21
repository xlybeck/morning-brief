-- =============================================================================
-- Morning Edition — Optional Seed Data
-- =============================================================================
-- Replace '00000000-0000-0000-0000-000000000000' with your real auth.users UUID
-- from the Supabase Dashboard (Authentication -> Users) before running.
-- =============================================================================

/*
do $$
declare
  v_user_id uuid := '00000000-0000-0000-0000-000000000000';
begin
  insert into morning_brief.user_settings (user_id, location_name, latitude, longitude)
  values (v_user_id, 'Helsinki', 60.1699, 24.9384)
  on conflict (user_id) do nothing;

  insert into morning_brief.todos (user_id, source, title, tag, priority, is_completed, sort_order)
  values
    (v_user_id, 'supabase', 'Verify Supabase RLS policies for morning feed', 'ANTIGRAVITY', 'high', false, 1),
    (v_user_id, 'supabase', 'Deploy 15-min Nord Pool price fetcher to Vercel', 'BACKEND', 'normal', false, 2),
    (v_user_id, 'supabase', 'Confirm Kyoto hotel booking dates for February', 'PERSONAL', 'normal', false, 3),
    (v_user_id, 'supabase', 'Cache yr.no Helsinki locationforecast endpoint', 'DONE', 'low', true, 4),
    (v_user_id, 'supabase', 'Order dark roast beans from Kaffa Roastery', 'DONE', 'low', true, 5);

  insert into morning_brief.training_sessions (
    user_id, session_date, scheduled_time, title, focus, duration_minutes,
    notes, readiness_score, week_label, metrics
  )
  values (
    v_user_id,
    current_date,
    '17:30',
    '5 x 4 min @ 4:05 /km (90s jog)',
    'Threshold Intervals',
    55,
    '12 min warm-up + 5 threshold blocks on indoor track or cleared coastal path. Target HR 164-172 bpm.',
    86,
    'WEEK 11 · BUILD',
    '{"volume": "11.4 km", "hrv": "68 ms", "sleep": "7h 42m"}'::jsonb
  );
end $$;
*/
