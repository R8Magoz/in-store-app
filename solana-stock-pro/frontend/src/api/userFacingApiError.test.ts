import { describe, expect, it } from 'vitest';
import { ApiError, MSG_NETWORK, MSG_SERVER, userFacingApiError } from './client';

describe('userFacingApiError', () => {
  it('maps Failed to fetch / TypeError to Spanish network copy', () => {
    expect(userFacingApiError(new TypeError('Failed to fetch'))).toBe(MSG_NETWORK);
    expect(userFacingApiError(new Error('Failed to fetch'))).toBe(MSG_NETWORK);
  });

  it('maps 5xx ApiError and English server strings', () => {
    expect(userFacingApiError(new ApiError(MSG_SERVER, 500))).toBe(MSG_SERVER);
    expect(userFacingApiError(new Error('Internal Server Error'))).toBe(MSG_SERVER);
  });

  it('keeps Spanish ApiError messages', () => {
    expect(userFacingApiError(new ApiError('Indica la contraseña actual', 400))).toBe(
      'Indica la contraseña actual',
    );
  });
});
