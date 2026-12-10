export const ALLOWED_AREAS = new Set([
  'Management reporting and dashboards',
  'Data consolidation and preparation',
  'Reporting and workflow automation',
  'Business software and integrations',
  'Not sure yet'
]);

const cleanText = (value, maximum) => String(value ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, maximum);

const cleanMessage = value => String(value ?? '')
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
  .trim();

const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;
const validPhone = value => {
  const digits = value.replace(/[^0-9]/g, '');
  return digits.length >= 8 && digits.length <= 15;
};

export function validateEnquiry(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, field: null, message: 'The submitted information could not be read.' };
  }

  const website = cleanText(input.website, 160);
  if (website) return { ok: true, spam: true };

  const name = cleanText(input.name, 100);
  const organisation = cleanText(input.organisation, 120);
  const contactMethod = cleanText(input.contactMethod, 16).toLowerCase();
  const contact = cleanText(input.contact, 254);
  const area = cleanText(input.area, 80);
  const message = cleanMessage(input.message);
  const privacyAccepted = input.privacyAccepted === true;
  const turnstileToken = String(input.turnstileToken ?? '').trim();

  if (name.length < 2) return { ok: false, field: 'name', message: 'Enter a name with at least two characters.' };
  if (!['email', 'whatsapp'].includes(contactMethod)) {
    return { ok: false, field: 'contactMethod', message: 'Choose email or WhatsApp as the reply method.' };
  }
  if (contactMethod === 'email' && !validEmail(contact)) {
    return { ok: false, field: 'contact', message: 'Enter a valid email address.' };
  }
  if (contactMethod === 'whatsapp' && !validPhone(contact)) {
    return { ok: false, field: 'contact', message: 'Enter a valid WhatsApp number, including its country code.' };
  }
  if (!ALLOWED_AREAS.has(area)) {
    return { ok: false, field: 'area', message: 'Choose a valid area of interest.' };
  }
  if (message.length < 20 || message.length > 2500) {
    return { ok: false, field: 'message', message: 'The message must be between 20 and 2,500 characters.' };
  }
  if (!privacyAccepted) {
    return { ok: false, field: 'privacyAccepted', message: 'Please acknowledge the privacy notice.' };
  }
  if (turnstileToken.length < 10 || turnstileToken.length > 2048) {
    return { ok: false, field: 'turnstileToken', message: 'Complete the security check and try again.' };
  }

  return {
    ok: true,
    spam: false,
    data: { name, organisation, contactMethod, contact, area, message }
  };
}
