import { describe, expect, it } from 'vitest';
import {
  TIME_OPTIONS,
  applyMondayToAll,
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

  it('"Aplicar el lunes a todos" copies Monday, including Sin email', () => {
    const times = { 1: '20:00', 2: '22:00', 3: null, 4: '22:00', 5: '22:00', 6: '22:00', 7: null };
    expect(applyMondayToAll(times)).toEqual({ 1: '20:00', 2: '20:00', 3: '20:00', 4: '20:00', 5: '20:00', 6: '20:00', 7: '20:00' });
    expect(Object.values(applyMondayToAll({ ...times, 1: null })).every((v) => v === null)).toBe(true);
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
    expect(envioResult({ status: 'failed', reason: 'correccion', recipients: ['a@b.es'] })).toBe(
      'Corrección. No se pudo enviar',
    );
  });
});
