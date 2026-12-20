import { isHeard, speakerLabel } from '../lib/content';
import type { Speaker } from '../lib/types';
import { Bubble } from './icons';

/** On a card: who says the line. Lines she hears get a speech bubble; her own lines say "You say". */
export function WhoChip({ speaker }: { speaker?: Speaker }) {
  if (!speaker) return null;
  const heard = isHeard(speaker);
  return (
    <span class={`chip who${heard ? ' heard' : speaker === 'you' ? ' you' : ''}`}>
      {heard && <Bubble width={16} height={16} />}
      {speakerLabel[speaker]}
    </span>
  );
}

/** In a list of lines: who says it, above the Spanish. Nothing for her own lines. */
export function WhoLine({ speaker }: { speaker?: Speaker }) {
  if (!speaker || speaker === 'you') return null;
  const heard = isHeard(speaker);
  return (
    <span class={`who-line${heard ? ' heard' : ''}`}>
      {heard && <Bubble width={14} height={14} />}
      {speakerLabel[speaker]}
    </span>
  );
}
