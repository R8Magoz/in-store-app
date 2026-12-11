import { describe, expect, it } from 'vitest';
import type { CountsToday } from '../api/client';
import { turnCards } from './turnos';

const today = (sent: CountsToday['sent'] = []): CountsToday => ({
  twoCounts: true,
  mediodiaDesde: '15:00',
  nocheDesde: '20:00',
  obligatoriosMediodia: false,
  sent,
});
const midday = { id: 'm', turno: 'mediodia' as const, countedByName: 'Jordi', submittedAt: '2026-12-11T14:47:00Z', closedAt: null, startedAt: '2026-12-11T14:00:00Z' };

describe('Conteo turn cards', () => {
  it('one-count day: no cards', () => {
    expect(turnCards({ ...today(), twoCounts: false }, null, false)).toEqual([]);
  });

  it('nothing sent: both turns can start, from their times', () => {
    const cards = turnCards(today(), null, false);
    expect(cards.map((c) => [c.title, c.state === 'pending' && c.fromText, c.state === 'pending' && c.canStart])).toEqual([
      ['Conteo de mediodía', 'A partir de las 15:00.', true],
      ['Conteo de noche', 'A partir de las 20:00.', true],
    ]);
  });

  it('midday sent: Corregir, then Empezar conteo de noche', () => {
    const [sent, night] = turnCards(today([midday]), null, false);
    expect(sent).toMatchObject({ state: 'sent', title: 'Conteo de mediodía enviado', canCorrect: true });
    expect(night).toMatchObject({ state: 'pending', action: 'Empezar conteo de noche', canStart: true, blockedText: null });
  });

  it('midday open: the night button is off with the reason; the open turn has no card', () => {
    const cards = turnCards(today(), 'mediodia', true);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      turno: 'noche',
      canStart: false,
      blockedText: 'Termina o envía antes el conteo de mediodía.',
    });
  });

  it('night open after midday was sent: Corregir is off', () => {
    const cards = turnCards(today([midday]), 'noche', true);
    expect(cards).toEqual([expect.objectContaining({ state: 'sent', canCorrect: false })]);
  });
});
