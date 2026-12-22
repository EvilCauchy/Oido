import { content } from '../lib/content';
import { say, spanishVoices, unlockSpeech } from '../lib/speech';
import { profile, saveSettings, settings, syncState } from '../lib/store';
import { supabase } from '../lib/supabase';
import { syncNow } from '../lib/sync';
import { relativeTime } from '../lib/time';
import { go } from '../lib/router';
import { resetWelcome } from '../components/Welcome';
import { isAdmin, learnerName, setPractising, teacherMode } from '../lib/teacher';
import { isChristmas } from '../lib/season';

function Choice<T extends number | string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: { v: T; label: string }[];
  onPick: (v: T) => void;
}) {
  return (
    <div class="field">
      <span>{label}</span>
      <div class="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button aria-pressed={value === o.v} onClick={() => onPick(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const standalone =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone);

export function Settings() {
  const s = settings.value;
  const sync = syncState.value;
  const voices = spanishVoices.value;
  const p = profile.value;
  const teacher = teacherMode.value;

  return (
    <main class="page">
      <h1>Settings</h1>

      {isAdmin.value && (
        <section class="section stack">
          <h2>Teacher</h2>
          <label class="toggle">
            <input type="checkbox" checked={!teacher} onChange={(e) => setPractising(e.currentTarget.checked)} />
            <span>Practise as a learner</span>
          </label>
          <p class="small muted">
            {teacher
              ? `Off: the tabs show ${learnerName.value}'s data. On: the app looks the way she sees it, with your own test progress.`
              : `On: you see the app the way she does, with your own test progress. Switch it off to see ${learnerName.value}'s data again.`}
          </p>
          <label class="toggle">
            <input
              type="checkbox"
              checked={!!s.previewChristmas}
              onChange={(e) => saveSettings({ previewChristmas: e.currentTarget.checked })}
            />
            <span>Preview the Christmas look</span>
          </label>
          <p class="small muted">
            Only on your account. {learnerName.value} sees it from 23 December to 1 January, unless she turns it off in
            her Settings.
          </p>
        </section>
      )}

      {!standalone && (
        <section class="section">
          <h2>Put it on your home screen</h2>
          <p class="notice">
            In Safari, tap the Share button, then "Add to Home Screen". Open it from there: it works offline and your
            progress stays safe.
          </p>
        </section>
      )}

      <section class="section stack">
        <h2>Voice</h2>
        {voices.length === 0 ? (
          <p class="muted">No Spanish voice found on this device yet.</p>
        ) : (
          <label class="field">
            <span>Phone voice (for lines without a recording)</span>
            <select
              class="input"
              value={s.voiceURI ?? voices[0]?.voiceURI}
              onChange={(e) => saveSettings({ voiceURI: e.currentTarget.value })}
            >
              {voices.map((v) => (
                <option value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        )}
        <Choice
          label="Recorded voice"
          value={s.voicePref ?? 'mix'}
          options={[
            { v: 'f', label: 'Female' },
            { v: 'm', label: 'Male' },
            { v: 'mix', label: 'Mix' },
          ]}
          onPick={(voicePref) => saveSettings({ voicePref })}
        />
        <p class="small muted">
          Mix switches between a female and a male speaker from card to card. On any card you can also replay the line
          in the other voice.
        </p>
        <Choice
          label="Speed"
          value={s.rate}
          options={[
            { v: 0.8, label: 'Slower' },
            { v: 0.9, label: 'A bit slower' },
            { v: 1, label: 'Normal' },
            { v: 1.1, label: 'Fast' },
          ]}
          onPick={(rate) => saveSettings({ rate })}
        />
        <button
          class="btn quiet"
          onClick={() => {
            unlockSpeech();
            void say('Hola, ¿qué te pongo?');
          }}
        >
          Test the voice
        </button>
        <p class="small muted">
          For a more natural voice on iPhone: open the Settings app, search for "Voices", choose Spanish (Spain) and
          download an "Enhanced" or "Premium" voice. Then close and reopen this app and pick it here.
        </p>
      </section>

      {!teacher && (
        <section class="section stack">
          <h2>Daily practice</h2>
          <Choice
            label="New cards per day (each mode)"
            value={s.newPerDay}
            options={[5, 10, 15, 20].map((v) => ({ v, label: String(v) }))}
            onPick={(newPerDay) => saveSettings({ newPerDay })}
          />
          <Choice
            label="Cards per session"
            value={s.sessionSize}
            options={[10, 20, 30].map((v) => ({ v, label: String(v) }))}
            onPick={(sessionSize) => saveSettings({ sessionSize })}
          />
          <label class="toggle">
            <input
              type="checkbox"
              checked={s.autoPlayRead}
              onChange={(e) => saveSettings({ autoPlayRead: e.currentTarget.checked })}
            />
            <span>Play the Spanish on Read cards</span>
          </label>
          <p class="small muted">
            Plays the recording as soon as the whole Spanish line is on the screen, so you hear it while you read.
          </p>
        </section>
      )}

      {(isChristmas() || (isAdmin.value && s.previewChristmas)) && (
        <section class="section stack">
          <h2>Christmas</h2>
          <label class="toggle">
            <input
              type="checkbox"
              checked={s.christmasLook !== false}
              onChange={(e) => saveSettings({ christmasLook: e.currentTarget.checked })}
            />
            <span>Christmas look</span>
          </label>
          <p class="small muted">Red colours, lights and a greeting on Today, from 23 December to 1 January.</p>
        </section>
      )}

      {!teacher && (
        <section class="section stack">
          <h2>Help</h2>
          <p class="small muted">A short tour of how the app works and what each part of the menu does.</p>
          <button
            class="btn quiet"
            onClick={() => {
              resetWelcome();
              go('');
            }}
          >
            Show the welcome screens again
          </button>
        </section>
      )}

      <section class="section stack">
        <h2>Sync</h2>
        <p>
          {sync.status === 'local'
            ? 'Demo mode: nothing is saved online.'
            : sync.status === 'syncing'
              ? 'Syncing…'
              : sync.status === 'offline'
                ? 'Offline. Progress is saved on this phone and syncs when you reconnect.'
                : `Last synced ${relativeTime(sync.last)}.`}
          {sync.pending > 0 && sync.status !== 'local' ? ` ${sync.pending} changes waiting.` : ''}
        </p>
        {sync.error && <p class="error">Sync error: {sync.error}</p>}
        <button class="btn quiet" onClick={() => void syncNow()} disabled={sync.status === 'syncing'}>
          Sync now
        </button>
      </section>

      <section class="section stack">
        <h2>Account</h2>
        <p class="muted">{p?.email}</p>
        <button
          class="btn quiet"
          onClick={async () => {
            if (
              sync.pending > 0 &&
              !confirm('Some progress has not synced yet and will stay on this phone. Sign out anyway?')
            )
              return;
            await supabase.auth.signOut();
            localStorage.removeItem('oido-demo');
            location.hash = '';
            location.reload();
          }}
        >
          Sign out
        </button>
      </section>

      <p class="small muted section">
        Content version {content.version}, {Object.keys(content.items).length} items.
      </p>
    </main>
  );
}
