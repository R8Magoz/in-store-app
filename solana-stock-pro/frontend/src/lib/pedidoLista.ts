/** Formatters for Resumen de pedido lines and supplier-facing “Copiar lista”. */

export type PedidoLine = {
  productName: string;
  unitAbrev?: string | null;
  registrado: number;
  minStock: number;
  /** Base-unit shortfall (mínimo − registrado). */
  shortfallBase: number;
  /** Packs to order (suggested purchase qty). */
  pedir: number;
  purchaseFormat?: string | null;
  conversionToBase?: number | null;
};

function fmtQty(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

function withUnit(n: number, unit?: string | null) {
  const u = (unit || '').trim();
  return u ? `${fmtQty(n)} ${u}` : fmtQty(n);
}

/** Parse "Saco 25 kg" → { noun: "saco", size: "25 kg" }. */
export function parsePurchaseFormat(format: string | null | undefined): {
  noun: string;
  size: string;
} | null {
  const raw = String(format || '').trim();
  if (!raw) return null;
  const m = raw.match(/^(\S+)\s+(.+)$/);
  if (!m) return { noun: raw.toLowerCase(), size: '' };
  return { noun: m[1].toLowerCase(), size: m[2].trim() };
}

function pluralNoun(noun: string, count: number) {
  if (count === 1) return noun;
  if (noun.endsWith('z')) return `${noun.slice(0, -1)}ces`;
  if (noun.endsWith('s') || noun.endsWith('x')) return noun;
  return `${noun}s`;
}

/**
 * Supplier-facing pack phrase, e.g.
 * - 1 saco de 25 kg de harina de fuerza
 * - 1 bandeja de 30 huevos
 * - 8 bloques de 500 g de levadura fresca
 */
export function formatPackPhrase(line: PedidoLine): string | null {
  if (line.pedir <= 0) return null;
  const parsed = parsePurchaseFormat(line.purchaseFormat);
  if (!parsed) {
    return `${fmtQty(line.pedir)} × ${line.productName}`;
  }
  const noun = pluralNoun(parsed.noun, line.pedir);
  const name = line.productName.trim();
  const nameLower = name.toLocaleLowerCase('es');
  const size = parsed.size;
  if (!size) {
    return `${fmtQty(line.pedir)} ${noun} de ${nameLower}`;
  }
  // "30 ud" → use product name as the counting word: "30 huevos"
  if (/^\d+([.,]\d+)?\s*ud\.?$/i.test(size)) {
    const qty = size.replace(/\s*ud\.?$/i, '').trim();
    return `${fmtQty(line.pedir)} ${noun} de ${qty} ${nameLower}`;
  }
  return `${fmtQty(line.pedir)} ${noun} de ${size} de ${nameLower}`;
}

/** On-screen line under the product name. */
export function formatResumenLine(line: PedidoLine): string {
  const unit = line.unitAbrev || '';
  const parts = [
    `Registrado ${withUnit(line.registrado, unit)}`,
    `Mínimo ${withUnit(line.minStock, unit)}`,
    `Faltan ${withUnit(line.shortfallBase, unit)}`,
  ];
  let text = parts.join(' · ');
  if (line.pedir > 0) {
    const parsed = parsePurchaseFormat(line.purchaseFormat);
    if (parsed) {
      const noun = pluralNoun(parsed.noun, line.pedir);
      const size =
        parsed.size ||
        (line.conversionToBase != null && line.conversionToBase > 0
          ? withUnit(line.conversionToBase, unit)
          : '');
      const pedirPart = size
        ? `Pedir ${fmtQty(line.pedir)} ${noun} (${size})`
        : `Pedir ${fmtQty(line.pedir)} ${noun}`;
      text += ` → ${pedirPart}`;
    } else {
      text += ` → Pedir ${fmtQty(line.pedir)}`;
    }
  }
  return text;
}

/** Clipboard text for the supplier (no internal stock figures). */
export function formatSupplierOrderMessage(storeName: string, lines: PedidoLine[]): string {
  const store = (storeName || 'Solana').trim() || 'Solana';
  const bullets = lines
    .map((line) => formatPackPhrase(line))
    .filter((x): x is string => Boolean(x))
    .map((p) => `• ${p}`);
  if (bullets.length === 0) {
    return `Hola, pedido de ${store}: (sin líneas). Gracias.`;
  }
  return `Hola, pedido de ${store}: ${bullets.join(' ')}. Gracias.`;
}
