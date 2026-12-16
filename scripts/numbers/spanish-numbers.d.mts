export function numberWords(n: number, form?: 'noun' | 'm' | 'f'): string;
export function priceWords(cents: number, style?: 'con' | 'short'): string;
export function timeWords(h: number, m: number): string;
export function clockWords(h: number, m: number, style?: 'trad' | 'digital' | '24h'): string;
export function ordinal(n: number): string;
