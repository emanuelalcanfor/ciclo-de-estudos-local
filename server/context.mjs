import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import { RequestError } from './contracts.ts';

const rememberedSessionAge = 30 * 24 * 60 * 60;

const noStore = {
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export function context(request) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const previewHost = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL;
  const origin = new URL(process.env.APP_URL || (previewHost ? `https://${previewHost}` : 'http://127.0.0.1:3000')).origin;
  const secure = origin.startsWith('https:');
  const preferenceCookie = secure ? '__Host-ciclo-remember' : 'ciclo-remember';
  const recoveryCookie = secure ? '__Host-ciclo-recovery' : 'ciclo-recovery';
  const sessionCookie = secure ? '__Host-ciclo-session' : 'ciclo-session';
  let remember = request.cookies.get(preferenceCookie)?.value === '1';
  let upstreamRetryAfter = 0;
  const queued = new Map();
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
  const nonce = randomBytes(18).toString('base64');

  function setCookie(name, value, options = {}) {
    queued.set(name, { name, value, ...options, ...cookieOptions });
  }
  function supabase() {
    if (!url || !key) throw new RequestError(503, 'Serviço de acesso indisponível.');
    return createServerClient(url, key, {
      global: { fetch: async (input, init) => {
        const response = await fetch(input, { ...init, cache: 'no-store' });
        if (response.status === 429) {
          const value = response.headers.get('Retry-After');
          upstreamRetryAfter = /^\d+$/.test(value ?? '') ? Number(value) :
            Math.ceil((Date.parse(value ?? '') - Date.now()) / 1000) || 0;
        }
        return response;
      } },
      cookieOptions: { ...cookieOptions, name: sessionCookie },
      cookies: {
        getAll() {
          const cookies = new Map(request.cookies.getAll().map(cookie => [cookie.name, cookie]));
          for (const cookie of queued.values()) {
            if (cookie.maxAge === 0) cookies.delete(cookie.name);
            else cookies.set(cookie.name, { name: cookie.name, value: cookie.value });
          }
          return [...cookies.values()];
        },
        setAll(cookies) {
          let wroteSession = false;
          for (const { name, value, options } of cookies) {
            const opts = { ...options };
            if (value && opts.maxAge !== 0) {
              if (remember) opts.maxAge = rememberedSessionAge;
              else delete opts.maxAge;
              delete opts.expires;
              if (name === sessionCookie || name.startsWith(sessionCookie + '.')) wroteSession = true;
            }
            setCookie(name, value, opts);
          }
          if (remember && wroteSession) setCookie(preferenceCookie, '1', { maxAge: rememberedSessionAge });
        },
      },
    });
  }
  function respond(body, status = 200, headers = {}) {
    const response = new NextResponse(body, {
      status,
      headers: { ...noStore, ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), ...headers },
    });
    for (const cookie of queued.values()) response.cookies.set(cookie);
    return response;
  }
  const csp = [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
    "object-src 'none'", "manifest-src 'self'", "connect-src 'self'", "img-src 'self' data: blob:",
    "font-src 'self' https://fonts.gstatic.com data:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `script-src 'nonce-${nonce}'`, "script-src-attr 'none'",
  ].join('; ');
  return {
    origin, url, key, nonce, supabase, respond,
    remembersSession: remember,
    hasSession: request.cookies.getAll().some(({ name }) => name === sessionCookie || /^\d+$/.test(name.slice(sessionCookie.length + 1)) && name.startsWith(sessionCookie + '.')),
    json: (body, status, headers = {}) => respond(JSON.stringify(body), status, {
      'Content-Type': 'application/json; charset=utf-8', ...headers,
    }),
    retryAfter: () => upstreamRetryAfter,
    html: (body, status) => respond(body, status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp }),
    redirect: path => respond(null, 303, { Location: path }),
    remember(value) {
      remember = value;
      if (!value) setCookie(preferenceCookie, '', { maxAge: 0 });
    },
    clearSession() {
      for (const { name } of [...request.cookies.getAll(), ...queued.values()]) {
        if (name === sessionCookie || name.startsWith(sessionCookie + '.') || name.startsWith(sessionCookie + '-')) {
          setCookie(name, '', { maxAge: 0 });
        }
      }
      setCookie(recoveryCookie, '', { maxAge: 0 });
    },
    recovery(session, issue = false) {
      const secret = process.env.RECOVERY_COOKIE_SECRET;
      if (!secret || secret.length < 32 || typeof session !== 'string') return false;
      const provided = request.cookies.get(recoveryCookie)?.value || '';
      const expires = issue ? Date.now() + 600_000 : Number(provided.split('.')[0]);
      if (!Number.isSafeInteger(expires) || expires < Date.now() || expires > Date.now() + 600_000) return false;
      const signature = createHmac('sha256', secret).update(`${session}:${expires}`).digest('hex');
      const expected = `${expires}.${signature}`;
      if (issue) {
        setCookie(recoveryCookie, expected, { maxAge: 600 });
        return true;
      }
      const actual = Buffer.from(provided);
      const signed = Buffer.from(expected);
      return actual.length === signed.length && timingSafeEqual(actual, signed);
    },
    clearRecovery() {
      setCookie(recoveryCookie, '', { maxAge: 0 });
    },
  };
}

export async function identity(client) {
  const { data, error } = await client.auth.getUser();
  if (!error) return data.user?.email_confirmed_at ? data.user : null;
  if ([400, 401, 403, 422].includes(error.status) || error.name === 'AuthSessionMissingError') return null;
  throw new RequestError(503, 'Não foi possível verificar a sessão.');
}

export async function account(client, user) {
  if (!user) return null;
  const { data, error } = await client.rpc('study_access_status');
  if (error) throw new RequestError(503, 'Não foi possível verificar o acesso.');
  return data;
}

export async function sessionId(client) {
  const { data, error } = await client.auth.getClaims();
  if (error || typeof data?.claims.session_id !== 'string') {
    throw new RequestError(401, 'Sessão inválida. Entre novamente.');
  }
  return data.claims.session_id;
}
