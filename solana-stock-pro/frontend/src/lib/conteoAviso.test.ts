import { describe, expect, it } from 'vitest';
import { avisoPendiente } from './conteoAviso';

describe('Conteo: pending notice', () => {
  it('today, with the compulsory products saved so far', () => {
    expect(avisoPendiente({ saved: 3, total: 12 })).toBe('El conteo de hoy está pendiente. 3 de 12 guardados.');
    expect(avisoPendiente({ saved: 0, total: 1 })).toBe('El conteo de hoy está pendiente. 0 de 1 guardado.');
  });

  it('names the turn on a two-count day', () => {
    expect(avisoPendiente({ turno: 'mediodia', saved: 0, total: 5 })).toBe('El conteo de mediodía está pendiente. 0 de 5 guardados.');
    expect(avisoPendiente({ turno: 'noche', saved: 5, total: 5 })).toBe('El conteo de noche está pendiente. 5 de 5 guardados.');
  });

  it('names the day of an open count from an earlier day', () => {
    expect(avisoPendiente({ oldDay: 'jueves 10', saved: 2, total: 4 })).toBe('El conteo del jueves 10 está pendiente. 2 de 4 guardados.');
  });

  it('leaves out the count when nothing is compulsory or no count is open', () => {
    expect(avisoPendiente({ saved: 0, total: 0 })).toBe('El conteo de hoy está pendiente.');
    expect(avisoPendiente({})).toBe('El conteo de hoy está pendiente.');
  });
});
