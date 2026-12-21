import crypto from 'crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { decryptToken, encryptToken } from '@/lib/crypto';

describe('AES-256-GCM token encryption', () => {
  const key = crypto.randomBytes(32).toString('hex');

  it('round-trips a token cleanly', () => {
    const secret = 'ya29.test-google-refresh-token-12345';
    const encrypted = encryptToken(secret, key);
    expect(encrypted).not.toContain(secret);
    expect(decryptToken(encrypted, key)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptToken('sensitive-token', key);
    const parts = encrypted.split('.');
    parts[2] = parts[2].slice(0, -1) + (parts[2].endsWith('A') ? 'B' : 'A');
    expect(() => decryptToken(parts.join('.'), key)).toThrow();
  });
});
