import { validateEnquiry } from './validation.js';

const MAX_BODY_BYTES = 7000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    }
  });
}

function allowedHosts(env) {
  return String(env.SITE_HOSTNAMES || 'stratax.tech,www.stratax.tech')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);
}

async function readBoundedBody(request) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_BODY_BYTES) return { ok: false };
  if (!request.body) return { ok: true, text: '' };

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return { ok: false };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

async function verifyTurnstile(token, request, env) {
  const form = new FormData();
  form.set('secret', env.TURNSTILE_SECRET_KEY);
  form.set('response', token);
  const remoteIp = request.headers.get('CF-Connecting-IP');
  if (remoteIp) form.set('remoteip', remoteIp);

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form
  });
  if (!response.ok) return false;

  const verification = await response.json();
  const hostname = String(verification.hostname || '').toLowerCase();
  return verification.success === true
    && verification.action === 'contact'
    && allowedHosts(env).includes(hostname);
}

async function sendNotification(enquiry, reference, env) {
  const contactLabel = enquiry.contactMethod === 'email' ? 'Email' : 'WhatsApp';
  const lines = [
    'A new enquiry has been submitted through stratax.tech.',
    '',
    `Reference: ${reference}`,
    `Name: ${enquiry.name}`,
    `Business: ${enquiry.organisation || 'Not provided'}`,
    `${contactLabel}: ${enquiry.contact}`,
    `Requirement: ${enquiry.area}`,
    '',
    'Message:',
    enquiry.message
  ];
  const payload = {
    from: env.EMAIL_FROM,
    to: [env.CONTACT_TO || 'hello@stratax.tech'],
    subject: `Website enquiry: ${enquiry.area}`,
    text: lines.join('\n')
  };
  if (enquiry.contactMethod === 'email') payload.reply_to = enquiry.contact;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => 'Email provider request failed');
    throw new Error(`Email notification failed (${response.status}): ${detail.slice(0, 240)}`);
  }
  return response.json();
}

async function handleEnquiry(request, env, ctx) {
  if (request.method !== 'POST') return json({ ok: false, message: 'Method not allowed.' }, 405);
  if (!env.DB || !env.FORM_LIMITER) {
    return json({ ok: false, message: 'The enquiry service is not configured.' }, 503);
  }
  if (!env.TURNSTILE_SECRET_KEY || !env.RESEND_API_KEY || !env.EMAIL_FROM || !env.TURNSTILE_SITE_KEY) {
    return json({ ok: false, message: 'The secure enquiry service is not fully configured. Please use the direct contact details.' }, 503);
  }

  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin || !allowedHosts(env).includes(url.hostname.toLowerCase())) {
    return json({ ok: false, message: 'The request origin could not be verified.' }, 403);
  }
  if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) {
    return json({ ok: false, message: 'Expected a JSON request.' }, 415);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rate = await env.FORM_LIMITER.limit({ key: `website-enquiry:${ip}` });
  if (!rate.success) {
    return json({ ok: false, message: 'Too many attempts. Please try again later or contact Stratax directly.' }, 429);
  }

  const body = await readBoundedBody(request);
  if (!body.ok) return json({ ok: false, message: 'The submitted information is too large.' }, 413);

  let input;
  try { input = JSON.parse(body.text); }
  catch { return json({ ok: false, message: 'The submitted information could not be read.' }, 400); }

  const validation = validateEnquiry(input);
  if (validation.ok && validation.spam) {
    return json({ ok: true, message: 'Your enquiry has been received.' }, 202);
  }
  if (!validation.ok) {
    return json({ ok: false, field: validation.field, message: validation.message }, 400);
  }

  let challengePassed = false;
  try {
    challengePassed = await verifyTurnstile(input.turnstileToken, request, env);
  } catch (error) {
    console.error('Turnstile verification error', error);
  }
  if (!challengePassed) {
    return json({ ok: false, message: 'The security check expired or could not be verified. Please try again.' }, 400);
  }

  const reference = crypto.randomUUID();
  const now = new Date().toISOString();
  const enquiry = validation.data;

  try {
    await env.DB.prepare(`
      INSERT INTO enquiries
        (id, name, organisation, contact_method, contact_value, service_area, message,
         privacy_accepted, status, notification_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'new', 'pending', ?, ?)
    `).bind(
      reference,
      enquiry.name,
      enquiry.organisation,
      enquiry.contactMethod,
      enquiry.contact,
      enquiry.area,
      enquiry.message,
      now,
      now
    ).run();
  } catch (error) {
    console.error('D1 enquiry insert failed', error);
    return json({ ok: false, message: 'We could not save the enquiry. Please contact Stratax by email or WhatsApp.' }, 500);
  }

  // Persist first. A temporary email-provider failure must never discard the enquiry.
  ctx.waitUntil((async () => {
    try {
      await sendNotification(enquiry, reference, env);
      await env.DB.prepare("UPDATE enquiries SET notification_status = 'sent', updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), reference).run();
    } catch (error) {
      console.error(`Notification delivery failed for ${reference}`, error);
      await env.DB.prepare("UPDATE enquiries SET notification_status = 'failed', updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), reference).run()
        .catch(updateError => console.error('Could not update notification status', updateError));
    }
  })());

  return json({ ok: true, reference, message: 'Your enquiry has been received.' }, 202);
}

function applySecurityHeaders(response, request) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data:",
    "connect-src 'self' https://challenges.cloudflare.com",
    "frame-src https://challenges.cloudflare.com",
    "form-action 'self' mailto:",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'"
  ].join('; '));
  if (new URL(request.url).protocol === 'https:') {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/config' && request.method === 'GET') {
      return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY || null });
    }
    if (url.pathname === '/api/health' && request.method === 'GET') {
      try {
        await env.DB.prepare('SELECT 1 AS ready').first();
        return json({ status: 'ok' });
      } catch (error) {
        console.error('D1 health check failed', error);
        return json({ status: 'degraded' }, 503);
      }
    }
    if (url.pathname === '/api/enquiries') return handleEnquiry(request, env, ctx);

    if (url.pathname.startsWith('/api/')) {
      return json({ ok: false, message: 'Not found.' }, 404);
    }
    const assetResponse = await env.ASSETS.fetch(request);
    return applySecurityHeaders(assetResponse, request);
  }
};
