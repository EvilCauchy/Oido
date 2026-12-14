import { isPackOn } from '../lib/content';
import { cards, events, settings } from '../lib/store';
import { ProgressView } from '../components/Progress';
import { TEACHER_NAME } from '../config';

export function ProgressScreen() {
  return (
    <main class="page">
      <h1>Progress</h1>
      <p class="muted" style={{ marginTop: '6px', marginBottom: '20px' }}>
        {TEACHER_NAME} sees this page too, so you can talk it over in your lessons.
      </p>
      <ProgressView cards={cards.value} events={events.value} isOn={(pk) => isPackOn(pk.id, settings.value)} />
    </main>
  );
}
