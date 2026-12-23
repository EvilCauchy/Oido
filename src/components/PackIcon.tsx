import type { JSX } from 'preact';

/**
 * Small line pictures that say what a pack is about at a glance. A pack names
 * one with `icon:` in its YAML; an unknown name gets the plain stack.
 */
const PICTURES: Record<string, JSX.Element> = {
  // Survival phrases: two speech bubbles
  chat: (
    <>
      <path d="M3.5 5.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8l-3 2.5v-2.5H3.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" />
      <path d="M17 9.5h3.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H19v2.5l-3-2.5h-4.5a1 1 0 0 1-1-1V16" />
    </>
  ),
  // Café and bar: a coffee cup and a beer glass
  coffee: (
    <>
      <path d="M2.5 11h9v3.5a3.5 3.5 0 0 1-3.5 3.5h-2a3.5 3.5 0 0 1-3.5-3.5z" />
      <path d="M11.5 12.5h1a1.5 1.5 0 0 1 0 3h-1.2" />
      <path d="M5 8.5c0-1 1-1 1-2s-1-1-1-2M8.5 8.5c0-1 1-1 1-2s-1-1-1-2" />
      <path d="M15.5 6.5h5l-.8 13a1 1 0 0 1-1 1h-1.4a1 1 0 0 1-1-1z" />
      <path d="M15.7 10h4.6" />
    </>
  ),
  // Table service: plate with fork and knife
  plate: (
    <>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M3 4v4.5a1.2 1.2 0 0 0 2.4 0V4M4.2 9.7V20" />
      <path d="M20.5 20V4c-1.6 1-2.4 3-2.4 5.5v3.5h2.4" />
    </>
  ),
  // Bill and payment: card machine
  card: (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2" />
      <rect x="8.5" y="5" width="7" height="4" rx="0.8" />
      <path d="M9 12.5h.01M12 12.5h.01M15 12.5h.01M9 15.5h.01M12 15.5h.01M15 15.5h.01M9 18.5h6" />
    </>
  ),
  // Manager and kitchen: chef's hat
  chef: (
    <>
      <path d="M7 14.5c-2.4-.4-4-2.2-4-4.4A4.4 4.4 0 0 1 8.2 5.8a4.5 4.5 0 0 1 7.6 0A4.4 4.4 0 0 1 21 10.1c0 2.2-1.6 4-4 4.4V20H7z" />
      <path d="M7 17h10" />
    </>
  ),
  // Sushi buffet: a maki roll and chopsticks
  sushi: (
    <>
      <ellipse cx="10" cy="12.5" rx="7.5" ry="3.3" />
      <ellipse cx="10" cy="12.5" rx="3.2" ry="1.4" />
      <path d="M2.5 12.5v5c0 1.9 3.4 3.4 7.5 3.4s7.5-1.5 7.5-3.4v-5" />
      <path d="M12 7.5 21.5 2.5M14.5 8.8l7.5-3.6" />
    </>
  ),
  // Job hunting: briefcase
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
      <path d="M3 12.5h18M10.5 12.5v2h3v-2" />
    </>
  ),
  // Pharmacy and doctor: the pharmacy cross
  cross: (
    <>
      <path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z" />
    </>
  ),
  // Shops: a shopping bag
  bag: (
    <>
      <path d="M5 8h14l-1 12.5a1 1 0 0 1-1 .9H7a1 1 0 0 1-1-.9z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
  // Paperwork: an ID card
  id: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
      <circle cx="8" cy="10.5" r="2" />
      <path d="M4.8 15.8c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4" />
      <path d="M14 10h5M14 13.5h4" />
    </>
  ),
  // Meeting people: two people
  people: (
    <>
      <circle cx="8.5" cy="8" r="3" />
      <circle cx="16" cy="9" r="2.5" />
      <path d="M3 19.5c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5" />
      <path d="M14.5 14.3c.5-.2 1-.3 1.5-.3 2.6 0 4.5 1.9 4.5 4.8" />
    </>
  ),
  // Christmas and New Year: a present
  gift: (
    <>
      <rect x="3.5" y="9" width="17" height="11.5" rx="1.5" />
      <path d="M2.5 9h19M12 9v11.5" />
      <path d="M12 9C10.5 5.5 6.5 4.5 6.5 7S10 9 12 9zM12 9c1.5-3.5 5.5-4.5 5.5-2S14 9 12 9z" />
    </>
  ),
  // Catalan you'll see: a street sign
  sign: (
    <>
      <path d="M12 3v18M8.5 21h7" />
      <path d="M5 5.5h11.5l2.5 2.5-2.5 2.5H5z" />
      <path d="M19 12.5H7.5L5 15l2.5 2.5H19z" />
    </>
  ),
  pack: (
    <>
      <path d="m12 4 8 4-8 4-8-4z" />
      <path d="m4 12 8 4 8-4" />
      <path d="m4 16 8 4 8-4" />
    </>
  ),
};

export function PackIcon({ name }: { name: string }) {
  return (
    <svg
      class="pack-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={1.7}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {PICTURES[name] ?? PICTURES.pack}
    </svg>
  );
}
