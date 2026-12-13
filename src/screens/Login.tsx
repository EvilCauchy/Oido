import { useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { supabase } from '../lib/supabase';

const isIOS =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const standalone =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

export function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        /invalid/i.test(error.message)
          ? 'That email and password don’t match. Check both and try again.'
          : /fetch|network/i.test(error.message)
            ? 'No connection. Signing in needs the internet once; after that the app works offline.'
            : error.message,
      );
      return;
    }
    onDone();
  };

  return (
    <main class="login">
      <p class="brand">{APP_NAME}</p>
      <p class="muted" style={{ marginTop: '10px' }}>
        Spanish for working in Barcelona's bars, cafés and restaurants.
      </p>
      {isIOS && !standalone && (
        <p class="notice" style={{ marginTop: '24px' }}>
          On iPhone, add this page to your Home Screen first (••• or Share, then Add to Home Screen). Then open
          it from the new icon and sign in there.
        </p>
      )}
      <form class="pad stack" onSubmit={submit}>
        <div class="pad-head">
          <span>Sign in</span>
          <span class="pad-no">Nº 0001</span>
        </div>
        <label class="field">
          <span>Email</span>
          <input
            class="input"
            type="email"
            autocomplete="username"
            inputMode="email"
            value={email}
            onInput={(e) => setEmail(e.currentTarget.value)}
            required
          />
        </label>
        <label class="field">
          <span>Password</span>
          <input
            class="input"
            type="password"
            autocomplete="current-password"
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
            required
          />
        </label>
        {error && <p class="error">{error}</p>}
        <button class="btn block" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
