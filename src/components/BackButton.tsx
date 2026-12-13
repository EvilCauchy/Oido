import { go } from '../lib/router';
import { Back } from './icons';

/** A labelled way out of a full-screen practice screen. */
export function BackButton({ to, label = 'Back' }: { to: string; label?: string }) {
  return (
    <button class="back-btn" onClick={() => go(to)}>
      <Back />
      {label}
    </button>
  );
}
