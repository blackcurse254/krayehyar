import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDigits,
  normalizeIranMobile,
  isValidIranMobile,
  validatePasswordStrength,
  normalizePlateNumber,
  isValidIranPlate,
  validatePaymentLink,
  analyzeQrPayload,
  evaluateTechnicalCheck,
  detectImageMagicBytes,
  isValidUuid,
  isValidVehicleType,
  mergeDefinedSettings,
} from './validation';

test('normalizes Persian and Arabic digits to English ASCII digits', () => {
  assert.equal(normalizeDigits('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
  assert.equal(normalizeDigits('٠٩١٢٣٤٥٦٧٨٩'), '09123456789');
});

test('validates and normalizes Iranian mobile numbers', () => {
  assert.equal(normalizeIranMobile('+98 912 345 6789'), '09123456789');
  assert.equal(normalizeIranMobile('۰۹۳۵۱۱۱۲۲۳۳'), '09351112233');
  assert.equal(isValidIranMobile('09123456789'), true);
  assert.equal(isValidIranMobile('08123456789'), false);
  assert.equal(isValidIranMobile('0912345'), false);
});

test('enforces strong password rules', () => {
  assert.equal(validatePasswordStrength('1234567').valid, false);
  assert.equal(validatePasswordStrength('abcdefgh').valid, false);
  assert.equal(validatePasswordStrength('12345678').valid, false);
  assert.equal(validatePasswordStrength('Taxi1404').valid, true);
});

test('normalizes and validates Iranian license plates', () => {
  const plate = normalizePlateNumber('۱۲', 'ت', '۳۴۵', '۱۱');
  assert.equal(plate, '12-ت-345-ایران11');
  assert.equal(isValidIranPlate(plate), true);
  assert.equal(isValidIranPlate('invalid-plate'), false);
});

test('blocks unsafe or non-HTTPS payment links and detects shorteners', () => {
  assert.equal(validatePaymentLink('javascript:alert(1)').valid, false);
  assert.equal(validatePaymentLink('http://idpay.ir/test').valid, false);
  assert.equal(validatePaymentLink('https://127.0.0.1/pay').valid, false);
  assert.equal(validatePaymentLink('https://pay.ir/taxi?cvv2=123').valid, false);

  const shortener = validatePaymentLink('https://bit.ly/taxi123');
  assert.equal(shortener.valid, true);
  assert.equal(shortener.warnings.length > 0, true);

  const clean = validatePaymentLink('https://idpay.ir/driver-ali');
  assert.equal(clean.valid, true);
  assert.equal(clean.domain, 'idpay.ir');
  assert.equal(clean.errors.length, 0);
});

test('analyzes QR payloads without altering content', () => {
  const urlQr = analyzeQrPayload('https://zarinp.al/driver42');
  assert.equal(urlQr.decoded, true);
  assert.equal(urlQr.payloadType, 'url');
  assert.equal(urlQr.errors.length, 0);

  const ibanQr = analyzeQrPayload('IR120170000000123456789012');
  assert.equal(ibanQr.decoded, true);
  assert.equal(ibanQr.payloadType, 'iban');

  const emptyQr = analyzeQrPayload(null);
  assert.equal(emptyQr.decoded, false);
  assert.equal(emptyQr.errors.length > 0, true);
});

test('evaluates technical check separately from ownership proof', () => {
  const res = evaluateTechnicalCheck(
    'https://app.blubank.com/s/EiMIFiqQ3vf7',
    'https://app.blubank.com/s/EiMIFiqQ3vf7',
    true
  );
  assert.equal(res.status, 'valid');
  assert.equal(res.details.linkValid, true);
  assert.equal(res.details.linkDomain, 'app.blubank.com');
  assert.equal(res.details.qrDecoded, true);
  assert.equal(res.details.linkMatchesQr, true);

  const mismatch = evaluateTechnicalCheck(
    'https://app.blubank.com/s/EiMIFiqQ3vf7',
    'https://app.blubank.com/s/DIFFERENT',
    true
  );
  assert.equal(mismatch.status, 'warning');
  assert.equal(mismatch.details.linkMatchesQr, false);
  assert.equal(mismatch.details.qrWarnings.length > 0, true);
});

test('detects PNG and JPEG magic bytes accurately', () => {
  assert.equal(detectImageMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d])), 'image/png');
  assert.equal(detectImageMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(detectImageMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67])), null);
});

test('validates UUIDs, vehicle types, and merges partial settings without undefined clobbering', () => {
  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidVehicleType('yellow_taxi'), true);
  assert.equal(isValidVehicleType('spaceship'), false);

  const merged = mergeDefinedSettings(
    {
      registrationOpen: true,
      maintenanceMode: false,
      maxQrSizeKb: 5120,
      supportPhone: '021-91001234',
      publicNotice: 'اطلاعیه',
    },
    {
      registrationOpen: false,
      maintenanceMode: undefined,
      maxQrSizeKb: Number.NaN,
      supportPhone: undefined,
      publicNotice: '  اعلان جدید  ',
    }
  );
  assert.deepEqual(merged, {
    registrationOpen: false,
    maintenanceMode: false,
    maxQrSizeKb: 5120,
    supportPhone: '021-91001234',
    publicNotice: 'اعلان جدید',
  });
});
