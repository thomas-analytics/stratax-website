import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnquiry } from '../src/validation.js';

const base = {
  name: 'Ayesha Khan',
  organisation: 'Northstar Distribution',
  contactMethod: 'email',
  contact: 'ayesha@example.com',
  area: 'Management reporting and dashboards',
  message: 'We prepare sales and stock reports manually every week and need a consistent management view.',
  privacyAccepted: true,
  turnstileToken: 'a-valid-turnstile-token-value'
};

test('accepts a valid email enquiry', () => {
  const result = validateEnquiry(base);
  assert.equal(result.ok, true);
  assert.equal(result.spam, false);
  assert.equal(result.data.contact, 'ayesha@example.com');
});

test('accepts a valid WhatsApp enquiry', () => {
  const result = validateEnquiry({ ...base, contactMethod: 'whatsapp', contact: '+92 300 1234567' });
  assert.equal(result.ok, true);
  assert.equal(result.data.contactMethod, 'whatsapp');
});

test('rejects an invalid reply method', () => {
  const result = validateEnquiry({ ...base, contactMethod: 'telegram' });
  assert.equal(result.ok, false);
  assert.equal(result.field, 'contactMethod');
});

test('rejects malformed email addresses', () => {
  const result = validateEnquiry({ ...base, contact: 'not-an-email' });
  assert.equal(result.ok, false);
  assert.equal(result.field, 'contact');
});

test('rejects short messages', () => {
  const result = validateEnquiry({ ...base, message: 'Need a report.' });
  assert.equal(result.ok, false);
  assert.equal(result.field, 'message');
});

test('requires privacy acknowledgement', () => {
  const result = validateEnquiry({ ...base, privacyAccepted: false });
  assert.equal(result.ok, false);
  assert.equal(result.field, 'privacyAccepted');
});

test('rejects unapproved service values', () => {
  const result = validateEnquiry({ ...base, area: 'AI transformation' });
  assert.equal(result.ok, false);
  assert.equal(result.field, 'area');
});

test('marks honeypot submissions as spam without storing data', () => {
  const result = validateEnquiry({ ...base, website: 'bot-filled-field' });
  assert.deepEqual(result, { ok: true, spam: true });
});

test('rejects non-object input', () => {
  const result = validateEnquiry('not a request');
  assert.equal(result.ok, false);
});
