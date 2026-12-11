/**
 * Two counts a day on the Conteo screen (pure, unit-tested): one card per turn that is not the
 * open count. A sent turn shows who and when with Corregir; a turn not sent yet shows its
 * start time and "Empezar conteo de …". Only one count can be open, so while one is open the
 * other turn's buttons are off.
 */
import type { CountsToday, SentTurn, Turno } from '../api/client';

export const TURNOS: Turno[] = ['mediodia', 'noche'];

/** "mediodía" / "noche", for "Conteo de mediodía". */
export const TURNO_NAME: Record<Turno, string> = { mediodia: 'mediodía', noche: 'noche' };

/** "Mediodía" / "Noche", for Historial. */
export const TURNO_LABEL: Record<Turno, string> = { mediodia: 'Mediodía', noche: 'Noche' };

export type TurnCard =
  | {
      turno: Turno;
      state: 'sent';
      title: string;
      sent: SentTurn;
      /** Corregir is off while another count is open. */
      canCorrect: boolean;
    }
  | {
      turno: Turno;
      state: 'pending';
      title: string;
      /** "A partir de las 20:00." */
      fromText: string;
      action: string;
      canStart: boolean;
      /** Why the button is off: another turn is still open. */
      blockedText: string | null;
    };

export function turnCards(today: CountsToday | null, openTurno: Turno | null | undefined, hasOpen: boolean): TurnCard[] {
  if (!today?.twoCounts) return [];
  const cards: TurnCard[] = [];
  for (const turno of TURNOS) {
    if (hasOpen && openTurno === turno) continue;
    const sent = today.sent.find((s) => s.turno === turno);
    if (sent) {
      cards.push({ turno, state: 'sent', title: `Conteo de ${TURNO_NAME[turno]} enviado`, sent, canCorrect: !hasOpen });
      continue;
    }
    const from = turno === 'mediodia' ? today.mediodiaDesde : today.nocheDesde;
    cards.push({
      turno,
      state: 'pending',
      title: `Conteo de ${TURNO_NAME[turno]}`,
      fromText: `A partir de las ${from}.`,
      action: `Empezar conteo de ${TURNO_NAME[turno]}`,
      canStart: !hasOpen,
      blockedText:
        hasOpen && openTurno && openTurno !== turno
          ? `Termina o envía antes el conteo de ${TURNO_NAME[openTurno]}.`
          : null,
    });
  }
  return cards;
}
