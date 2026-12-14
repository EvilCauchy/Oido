import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { User } from '@supabase/supabase-js';
import { route } from './lib/router';
import { initSpeech } from './lib/speech';
import { closeUserData, openUserData, syncState } from './lib/store';
import { supabase } from './lib/supabase';
import { startAutoSync } from './lib/sync';
import type { Profile } from './lib/types';
import { TabBar } from './components/TabBar';
import { UpdateBanner } from './components/UpdateBanner';
import { Home } from './screens/Home';
import { Study } from './screens/Study';
import { Sort } from './screens/Sort';
import { PackDetail, PackList } from './screens/Packs';
import { VerbList, VerbScreen } from './screens/Verbs';
import { Comanda } from './screens/Comanda';
import { ProgressScreen } from './screens/ProgressScreen';
import { Teacher } from './screens/Teacher';
import { Notes } from './screens/Notes';
import { About } from './screens/About';
import { Settings } from './screens/Settings';
import { Login } from './screens/Login';

type Phase = 'loading' | 'signed-out' | 'ready';
const phase = signal<Phase>('loading');
let stopSync: (() => void) | null = null;

const FOCUS = new Set(['study', 'sort', 'comanda']);

/** "?demo" in the address runs the app without an account (nothing is saved online). */
function demoRequested(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) localStorage.setItem('oido-demo', '1');
  return localStorage.getItem('oido-demo') === '1';
}

async function enter(user: User): Promise<void> {
  const cacheKey = `oido-profile-${user.id}`;
  const email = user.email ?? '';
  let prof: Profile = { id: user.id, email, displayName: email.split('@')[0], role: 'learner' };
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) prof = { ...prof, ...JSON.parse(cached) };
  } catch {
    /* ignore a broken cache */
  }
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('display_name, role')
      .eq('id', user.id)
      .maybeSingle();
    if (!error && data) {
      prof = {
        ...prof,
        displayName: data.display_name ?? prof.displayName,
        role: data.role === 'admin' ? 'admin' : 'learner',
      };
      localStorage.setItem(cacheKey, JSON.stringify(prof));
    }
  } catch {
    /* offline: use the cached profile */
  }
  await openUserData(prof);
  phase.value = 'ready';
  stopSync?.();
  stopSync = startAutoSync();
}

async function boot(): Promise<void> {
  initSpeech();
  if (demoRequested()) {
    await openUserData({ id: 'demo', email: 'Demo mode', displayName: '', role: 'learner' });
    syncState.value = { ...syncState.value, status: 'local' };
    phase.value = 'ready';
    return;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) await enter(data.session.user);
  else phase.value = 'signed-out';

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      stopSync?.();
      stopSync = null;
      closeUserData();
      phase.value = 'signed-out';
    }
  });
}

function Screen() {
  const { parts, query } = route.value;
  const [first, second] = parts;
  switch (first ?? '') {
    case '':
      return <Home />;
    case 'study':
      return (
        <Study
          key={location.hash}
          skill={second === 'listen' ? 'listen' : 'read'}
          packId={query.get('pack') ?? undefined}
        />
      );
    case 'sort':
      return <Sort key={second} packId={second ?? ''} />;
    case 'packs':
      return second ? <PackDetail packId={second} /> : <PackList />;
    case 'verbs':
      return second ? <VerbScreen base={second} query={query} /> : <VerbList />;
    case 'comanda':
      return <Comanda />;
    case 'progress':
      return <ProgressScreen />;
    case 'teacher':
      return <Teacher />;
    case 'notes':
    case 'capture':
      return <Notes />;
    case 'about':
      return <About />;
    case 'settings':
      return <Settings />;
    default:
      return <Home />;
  }
}

export function App() {
  useEffect(() => {
    void boot();
  }, []);

  if (phase.value === 'loading') return <div class="app" aria-busy="true" />;
  if (phase.value === 'signed-out')
    return (
      <Login
        onDone={async () => {
          const { data } = await supabase.auth.getUser();
          if (data.user) await enter(data.user);
        }}
      />
    );

  const focus = FOCUS.has(route.value.parts[0] ?? '');
  return (
    <div class="app">
      <Screen />
      {!focus && <TabBar />}
      {!focus && <UpdateBanner />}
    </div>
  );
}
