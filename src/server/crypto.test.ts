import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  RateLimiter,
} from './crypto';

test('hashes and verifies passwords with scrypt timingSafeEqual', async () => {
  const hash = await hashPassword('TaxiPass1404');
  assert.equal(hash.includes(':'), true);
  assert.equal(await verifyPassword('TaxiPass1404', hash), true);
  assert.equal(await verifyPassword('WrongPass123', hash), false);
});

test('signs, verifies, and rejects tampered or expired session tokens', () => {
  const now = 1_700_000_000_000;
  const token = signSessionToken('user-123', 'driver', 60_000);
  const decoded = verifySessionToken(token, Date.now());
  assert.equal(decoded?.sub, 'user-123');
  assert.equal(decoded?.role, 'driver');

  // Tamper check
  const parts = token.split('.');
  const tampered = `${parts[0]}.tamperedSig`;
  assert.equal(verifySessionToken(tampered), null);

  // Expiration check
  const expired = verifySessionToken(token, Date.now() + 120_000);
  assert.equal(expired, null);
  assert.ok(now > 0);
});

test('enforces rate limiting per key and resets after window', () => {
  const limiter = new RateLimiter();
  const base = 1_000_000;
  assert.equal(limiter.check('ip:1', 2, 10_000, base).allowed, true);
  assert.equal(limiter.check('ip:1', 2, 10_000, base + 100).allowed, true);
  const third = limiter.check('ip:1', 2, 10_000, base + 200);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);

  // After window expires
  assert.equal(limiter.check('ip:1', 2, 10_000, base + 10_001).allowed, true);
});
