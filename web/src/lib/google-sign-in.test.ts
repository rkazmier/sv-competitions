import { describe, expect, it } from 'vitest';
import {
  buttonOptions,
  buttonWidth,
  createNonce,
  idTokenFailure,
  initializeOptions,
  sha256Hex,
} from './google-sign-in';

describe('SPEC-019 AC-18: nonce', () => {
  it('AC-18: 32 losowe bajty jako base64url, za każdym razem inny', () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bajty = 43 znaki base64url bez dopełnienia
    expect(b).not.toBe(a);
  });

  it('AC-18: SHA-256 hex — znany wektor testowy', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});

describe('SPEC-019 AC-18: szerokość przycisku (AC-2)', () => {
  it.each([
    [150, 200],
    [320, 320],
    [480, 400],
    [333.7, 333],
  ])('AC-2: kontener %s px → %s px', (container, width) => {
    expect(buttonWidth(container)).toBe(width);
  });
});

describe('SPEC-019 AC-18: konfiguracja GSI (AC-11, §8.2)', () => {
  it('AC-11: initialize bez automatycznego logowania, popup, FedCM, skrót nonce', () => {
    const callback = () => undefined;
    expect(initializeOptions('id.apps.googleusercontent.com', 'abc123', callback)).toEqual({
      client_id: 'id.apps.googleusercontent.com',
      callback,
      nonce: 'abc123',
      auto_select: false,
      ux_mode: 'popup',
      use_fedcm_for_button: true,
    });
  });

  it('AC-18: renderButton — biały przycisk „Kontynuuj z Google” po polsku', () => {
    expect(buttonOptions(320)).toEqual({
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      text: 'continue_with',
      locale: 'pl',
      logo_alignment: 'left',
      width: 320,
    });
  });

  it('AC-6: limit prób → rateLimited, pozostałe błędy → genericError', () => {
    expect(idTokenFailure('rateLimited')).toBe('rateLimited');
    expect(idTokenFailure('invalidCredentials')).toBe('genericError');
    expect(idTokenFailure('genericError')).toBe('genericError');
  });
});
