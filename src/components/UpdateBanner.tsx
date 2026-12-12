import { signal } from '@preact/signals';

/** Set by main.tsx when the service worker has a new version waiting. */
export const updateReady = signal<null | (() => void)>(null);

export function UpdateBanner() {
  const apply = updateReady.value;
  if (!apply) return null;
  return (
    <div class="banner" role="status">
      <span style={{ flex: 1 }}>A new version of the app is ready.</span>
      <button class="btn small" onClick={apply}>
        Update
      </button>
    </div>
  );
}
