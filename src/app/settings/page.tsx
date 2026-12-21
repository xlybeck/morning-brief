import { EditorialFooter } from '@/components/layout/EditorialFooter';
import { TopBar } from '@/components/layout/TopBar';
import { SettingsWorkbench } from '@/components/settings/SettingsWorkbench';
import { HELSINKI_TIMEZONE, hasSupabaseConfig, isMockMode } from '@/lib/config';
import { getEffectivePreferences } from '@/lib/preferences-server';
import { createClient } from '@/lib/supabase/server';
import { formatMastheadDate } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const prefs = await getEffectivePreferences();
  const mock = isMockMode();
  const hasSupabase = hasSupabaseConfig();
  let userEmail: string | null = null;

  if (hasSupabase) {
    const supabase = await createClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userEmail = user?.email ?? null;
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
        />
      </main>
      <EditorialFooter isMock={mock} />
    </div>
  );
}
