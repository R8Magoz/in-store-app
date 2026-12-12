import { describe, expect, it } from 'vitest';
import {
  TIME_OPTIONS,
  addSlot,
  copySlots,
  newSlotError,
  removeSlot,
  envioDayLabel,
  envioResult,
  newRecipientError,
} from './emailDiario';

describe('Email diario helpers', () => {
  it('offers 15-minute steps from 00:00 to 23:45', () => {
    expect(TIME_OPTIONS).toHaveLength(96);
    expect(TIME_OPTIONS[0]).toBe('00:00');
    expect(TIME_OPTIONS[88]).toBe('22:00');
    expect(TIME_OPTIONS[95]).toBe('23:45');
  });

  it('checks a new address: format, duplicates and at most 10', () => {
    expect(newRecipientError(' Marc@Solana.example ', [])).toBeNull();
    expect(newRecipientError('marc@solana', [])).toBe('El email “marc@solana” no es válido');
    expect(newRecipientError('MARC@solana.example', ['marc@solana.example'])).toBe(
      'El email “marc@solana.example” ya está en la lista',
    );
    const ten = Array.from({ length: 10 }, (_, i) => `p${i}@solana.example`);
    expect(newRecipientError('otro@solana.example', ten)).toBe('Como máximo 10 destinatarios');
  });

  it('send times: add in order, no repeats, at most 24, remove, copy to other days', () => {
    const slots = { 1: ['22:00'], 2: ['22:00'], 3: [], 4: ['22:00'], 5: ['22:00'], 6: ['22:00'], 7: [] };
    const monday = addSlot(addSlot(slots, '1', '06:00'), '1', '16:00');
    expect(monday['1']).toEqual(['06:00', '16:00', '22:00']);
    expect(addSlot(monday, '1', '06:00')).toBe(monday);
    expect(removeSlot(monday, '1', '16:00')['1']).toEqual(['06:00', '22:00']);
    const copied = copySlots(monday, '1', ['3', '7', '1']);
    expect(copied['3']).toEqual(['06:00', '16:00', '22:00']);
    expect(copied['7']).toEqual(['06:00', '16:00', '22:00']);
    expect(copied['2']).toEqual(['22:00']);
    // A copy is its own list: changing it leaves Monday alone.
    expect(removeSlot(copied, '3', '06:00')['1']).toEqual(['06:00', '16:00', '22:00']);
    expect(newSlotError('06:00', ['06:00'])).toBe('Las 06:00 ya están en la lista');
    expect(newSlotError('06:10', [])).toBe('Elige una hora');
    expect(newSlotError('06:00', TIME_OPTIONS.slice(0, 24))).toBe('Como máximo 24 horas al día');
    expect(newSlotError('23:00', [])).toBeNull();
  });

  it('labels the day and the result of each send', () => {
    expect(envioDayLabel('2026-12-10')).toBe('Jueves 10 dic');
    expect(envioResult({ status: 'sent', reason: 'a_la_hora', recipients: ['a@b.es', 'c@d.es'] })).toBe(
      'Enviado a 2 destinatarios',
    );
    expect(envioResult({ status: 'sent', reason: 'a_la_hora', recipients: ['a@b.es'] })).toBe('Enviado a 1 destinatario');
    expect(envioResult({ status: 'sent', reason: 'correccion', recipients: ['a@b.es'] })).toBe('Corrección enviada');
    expect(envioResult({ status: 'sent', reason: 'tarde', recipients: ['a@b.es'] })).toBe(
      'Enviado tarde: el conteo llegó después de la hora',
    );
    expect(envioResult({ status: 'skipped', reason: 'a_la_hora', recipients: ['a@b.es'] })).toBe(
      'Solo registrado, envío desactivado',
    );
    expect(envioResult({ status: 'unchanged', reason: 'sin_cambios', recipients: [] })).toBe('Sin cambios');
    expect(envioResult({ status: 'sent', reason: 'hora', recipients: ['a@b.es'] })).toBe('Enviado a 1 destinatario');
    expect(envioResult({ status: 'failed', reason: 'correccion', recipients: ['a@b.es'] })).toBe(
      'Corrección. No se pudo enviar',
    );
  });
});
