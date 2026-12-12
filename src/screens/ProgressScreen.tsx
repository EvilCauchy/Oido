import { cards, events } from '../lib/store';
import { ProgressView } from '../components/Progress';

export function ProgressScreen() {
  return (
    <main class="page">
      <h1>Progress</h1>
      <p class="muted" style={{ marginTop: '6px', marginBottom: '20px' }}>
        Your teacher sees the same page.
      </p>
      <ProgressView cards={cards.value} events={events.value} />
    </main>
  );
}
