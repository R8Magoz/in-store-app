/**
 * Table: the one table style of the app (BRAND.md, "Tables").
 * - Header: 15px semibold, `table-head-text` on `table-head-bg` with a 1px bottom border, so it never
 *   matches the cream page or a white card.
 * - Rows 44px high, 1px horizontal dividers only, no vertical lines.
 * - Column kinds: `main` (the text column that takes the leftover width), `fit` (short text, as narrow
 *   as its content, left-aligned) and `num` (numbers and statuses: centred, header and value, as narrow
 *   as their content, never stretched). `wrap` lets a centred column wrap (Estado on a phone, Calendario days).
 * - The first column stays put when the table scrolls sideways on a phone.
 * Usage: <Table><thead><tr><Th main>Producto</Th><Th num>Stock</Th></tr></thead><tbody>…<Td num>…</Td></tbody></Table>
 */
import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

type Kind = { main?: boolean; fit?: boolean; num?: boolean; wrap?: boolean };

function kindClass({ main, fit, num, wrap }: Kind, extra?: string) {
  return [main && 'main', fit && 'fit', num && 'num', wrap && 'wrap', extra].filter(Boolean).join(' ') || undefined;
}

export function Table({
  children,
  className = '',
  testId,
  label,
}: {
  children: ReactNode;
  /** Classes on the scroll wrapper (for example `hidden sm:block` or a max height). */
  className?: string;
  testId?: string;
  label?: string;
}) {
  return (
    <div className={`data-table-wrap ${className}`.trim()} data-testid={testId}>
      <table className="data-table" aria-label={label}>
        {children}
      </table>
    </div>
  );
}

/** A column header (scope col). */
export function Th({ main, fit, num, wrap, className, children, ...rest }: Kind & ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th scope="col" className={kindClass({ main, fit, num, wrap }, className)} {...rest}>
      {children}
    </th>
  );
}

/** A row header: the first cell of a body row (scope row). */
export function RowTh({ main, fit, num, wrap, className, children, ...rest }: Kind & ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th scope="row" className={kindClass({ main, fit, num, wrap }, className)} {...rest}>
      {children}
    </th>
  );
}

export function Td({ main, fit, num, wrap, className, children, ...rest }: Kind & TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={kindClass({ main, fit, num, wrap }, className)} {...rest}>
      {children}
    </td>
  );
}
