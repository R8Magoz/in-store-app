import type { StockStatus } from '../../api/client';

export function statusBadge(status: StockStatus): { label: string; className: string } {
  switch (status) {
    case 'sin_stock':
      return { label: 'Sin stock', className: 'badge badge--rejected' };
    case 'bajo_minimo':
      return { label: 'Bajo mínimo', className: 'badge badge--pending' };
    case 'sobre_objetivo':
      // target_stock unused; treat as OK if ever returned
      return { label: 'OK', className: 'badge badge--approved' };
    default:
      return { label: 'OK', className: 'badge badge--approved' };
  }
}
