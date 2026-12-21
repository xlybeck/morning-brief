import { EditorialFooter } from '@/components/layout/EditorialFooter';
import { TopBar } from '@/components/layout/TopBar';
import { SettingsWorkbench } from '@/components/settings/SettingsWorkbench';
import { HELSINKI_TIMEZONE, hasSupabaseConfig, isMockMode } from '@/lib/config';
import { listUserKanbanBoards } from '@/lib/integrations/flapNotes';
import { getEffectivePreferences } from '@/lib/preferences-server';
import { createClient } from '@/lib/supabase/server';
import { formatMastheadDate } from '@/lib/time';
import type { KanbanBoardOption } from '@/types/briefing';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const prefs = await getEffectivePreferences();
  const mock = isMockMode();
  const hasSupabase = hasSupabaseConfig();
  let userEmail: string | null = null;
  let availableBoards: KanbanBoardOption[] = [];

  if (hasSupabase) {
    const supabase = await createClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userEmail = user?.email ?? null;
      if (user) {
        try {
          availableBoards = await listUserKanbanBoards();
        } catch {
          availableBoards = [];
        }
      }
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar
        initialTimestamp={formatMastheadDate(new Date(), prefs.timezone || HELSINKI_TIMEZONE)}
        showMarkets={prefs.showMarkets}
        isMock={mock}
        timezone={prefs.timezone || HELSINKI_TIMEZONE}
      />
      <main className="flex-1">
        <SettingsWorkbench
          initialPrefs={prefs}
          isMock={mock}
          hasSupabase={hasSupabase}
          userEmail={userEmail}
          availableBoards={availableBoards}
        />
      </main>
      <EditorialFooter isMock={mock} />
    </div>
  );
}
