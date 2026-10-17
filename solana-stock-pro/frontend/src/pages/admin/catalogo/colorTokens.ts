import type { ColorToken } from '../../../api/client';

export const COLOR_TOKENS: { value: ColorToken; label: string; swatch: string }[] = [
  { value: 'oliva', label: 'Oliva', swatch: 'bg-oliva' },
  { value: 'azulejo', label: 'Azulejo', swatch: 'bg-azulejo' },
  { value: 'teja', label: 'Teja', swatch: 'bg-teja' },
  { value: 'sol', label: 'Sol', swatch: 'bg-sol' },
  { value: 'harina', label: 'Harina', swatch: 'bg-harina border border-border' },
];

export function tokenSwatch(token: string | null | undefined): string {
  const found = COLOR_TOKENS.find((t) => t.value === token);
  return found?.swatch ?? 'bg-surface-warm';
}
