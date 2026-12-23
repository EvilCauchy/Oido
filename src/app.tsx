import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { User } from '@supabase/supabase-js';
import { route } from './lib/router';
import { initSpeech } from './lib/speech';
import { closeUserData, openUserData, syncState } from './lib/store';
import { supabase } from './lib/supabase';
import { startAutoSync } from './lib/sync';
import type { Profile } from './lib/types';
import { LEARNER_NAME } from './config';
import { TabBar } from './components/TabBar';
import { UpdateBanner } from './components/UpdateBanner';
import { Home } from './screens/Home';
import { Study } from './screens/Study';
import { Sort } from './screens/Sort';
import { PackDetail, PackList } from './screens/Packs';
import { Numbers } from './screens/Numbers';
import { VerbList, VerbScreen } from './screens/Verbs';
import { WordList, WordScreen } from './screens/Words';
import { Comanda } from './screens/Comanda';
import { ProgressScreen } from './screens/ProgressScreen';
import { TeacherHome, TeacherNotes, TeacherProgress } from './screens/Teacher';
import { TeacherPackDetail, TeacherPackList } from './screens/TeacherPacks';
import { initTeacherMode, resetTeacherData, teacherMode } from './lib/teacher';
import { loadSeen } from './lib/updates';
import { closeStartupMessages } from './lib/messages';
import { christmasDay } from './lib/season';
import { Notes } from './screens/Notes';
import { About } from './screens/About';
import { Settings } from './screens/Settings';
import { Login } from './screens/Login';

type Phase = 'loading' | 'signed-out' | 'ready';
const phase = signal<Phase>('loading');
let stopSync: (() => void) | null = null;

const FOCUS = new Set(['study', 'sort', 'comanda', 'numbers']);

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
  // The app has one learner: every learner account is greeted by her name.
  if (prof.role === 'learner') prof = { ...prof, displayName: LEARNER_NAME };
  await openUserData(prof);
  loadSeen();
  initTeacherMode();
  phase.value = 'ready';
  stopSync?.();
  stopSync = startAutoSync();
}

async function boot(): Promise<void> {
  initSpeech();
  if (demoRequested()) {
    await openUserData({ id: 'demo', email: 'Demo mode', displayName: LEARNER_NAME, role: 'learner' });
    loadSeen();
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
      resetTeacherData();
      closeStartupMessages();
      phase.value = 'signed-out';
    }
  });
}

/** Teacher mode: the same tabs, showing the learner's data. Anything else falls through to the learner app. */
function teacherScreen(first: string, second?: string) {
  switch (first) {
    case '':
    case 'teacher':
    case 'about':
      return <TeacherHome />;
    case 'packs':
      return second ? <TeacherPackDetail packId={second} /> : <TeacherPackList />;
    case 'notes':
    case 'capture':
      return <TeacherNotes />;
    case 'progress':
      return <TeacherProgress />;
    default:
      return null;
  }
}

function Screen() {
  const { parts, query } = route.value;
  const [first, second] = parts;
  const t = teacherMode.value ? teacherScreen(first ?? '', second) : null;
  if (t) return t;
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
      return second ? <PackDetail packId={second} key={second} /> : <PackList />;
    case 'verbs':
      return second ? <VerbScreen base={second} query={query} /> : <VerbList />;
    case 'words':
      return second ? <WordScreen base={second} query={query} /> : <WordList query={query} />;
    case 'comanda':
      return <Comanda />;
    case 'numbers':
      return <Numbers key={query.get('drill') ?? 'numbers'} />;
    case 'progress':
      return <ProgressScreen />;
    case 'teacher':
      return <Home />;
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
    <div class={`app${christmasDay() ? ' xmas' : ''}`}>
      <Screen />
      {!focus && <TabBar />}
      {!focus && <UpdateBanner />}
    </div>
  );
}
