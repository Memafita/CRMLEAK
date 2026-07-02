/*
 * Leak Stop CRM - API Netlify
 * Arquitetura: frontend estatico + API serverless + Supabase PostgREST.
 * Autenticacao: cookie HttpOnly assinado por HMAC; sem token exposto no frontend.
 */
const crypto = require('crypto');

const ENV = process.env;
const MAX_BODY_BYTES = 1_000_000;
const MAX_ROWS = 5000;
const COOKIE_NAME = '__Host-ls_session';
const SESSION_TTL_SECONDS = clampNumber(Number(ENV.SESSION_TTL_SECONDS || 60 * 60 * 12), 900, 60 * 60 * 24 * 7);

exports.handler = async (event) => {
  const origin = resolveAllowedOrigin(event);
  const baseHeaders = securityHeaders(origin);

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: origin ? 204 : 403, headers: baseHeaders, body: '' };
  }

  if (!origin && getHeader(event, 'origin')) {
    return json(403, { ok: false, error: 'origin_not_allowed' }, baseHeaders);
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(event.httpMethod) && !isAllowedStateChangingRequest(event)) {
    return json(403, { ok: false, error: 'invalid_origin' }, baseHeaders);
  }

  const route = parseRoute(event.path);

  try {
    if (route === 'health') return handleHealth(baseHeaders);
    if (route === 'login' && event.httpMethod === 'POST') return handleLogin(event, baseHeaders);
    if (route === 'logout' && event.httpMethod === 'POST') return handleLogout(baseHeaders);
    if (route === 'session' && event.httpMethod === 'GET') return handleSession(event, baseHeaders);
    if (route === 'sync' && event.httpMethod === 'POST') return handleSync(event, baseHeaders);

    return json(404, { ok: false, error: 'not_found' }, baseHeaders);
  } catch (error) {
    if (error && error.statusCode) {
      return json(error.statusCode, { ok: false, error: error.message || 'request_error' }, baseHeaders);
    }
    console.error('api_error', error && error.message ? error.message : error);
    return json(500, { ok: false, error: 'internal_error' }, baseHeaders);
  }
};

function handleHealth(headers) {
  return json(200, {
    ok: true,
    service: 'leak-stop-crm-api',
    timestamp: new Date().toISOString(),
    supabaseConfigured: Boolean(getSupabaseUrl() && ENV.SUPABASE_SERVICE_KEY),
    authConfigured: Boolean(getPasswordVerifier() && getSessionSecret())
  }, headers);
}

async function handleLogin(event, headers) {
  if (!getSessionSecret()) return json(500, { ok: false, error: 'missing_session_secret' }, headers);

  const verifier = getPasswordVerifier();
  if (!verifier) return json(500, { ok: false, error: 'missing_admin_password' }, headers);

  const body = parseBody(event);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const expectedEmail = normalizeEmail(ENV.ADMIN_EMAIL || '');

  if (!expectedEmail) return json(500, { ok: false, error: 'missing_admin_email' }, headers);

  if (!email || email !== expectedEmail || !password || !verifyPassword(password, verifier)) {
    await delay(250);
    return json(401, { ok: false, error: 'invalid_credentials' }, headers);
  }

  const session = createSession(expectedEmail);
  return json(200, {
    ok: true,
    user: { email: expectedEmail },
    expiresAt: new Date(session.exp * 1000).toISOString()
  }, { ...headers, 'Set-Cookie': buildCookie(serializeSession(session), SESSION_TTL_SECONDS) });
}

function handleLogout(headers) {
  return json(200, { ok: true }, { ...headers, 'Set-Cookie': expireCookie() });
}

function handleSession(event, headers) {
  const session = readSession(event);
  if (!session) return json(401, { ok: false, authenticated: false }, headers);
  return json(200, {
    ok: true,
    authenticated: true,
    user: { email: session.email },
    workspaceId: session.workspaceId,
    expiresAt: new Date(session.exp * 1000).toISOString()
  }, headers);
}

async function handleSync(event, headers) {
  const session = readSession(event);
  if (!session) return json(401, { ok: false, error: 'not_authenticated' }, headers);

  const supabaseUrl = getSupabaseUrl();
  const serviceKey = ENV.SUPABASE_SERVICE_KEY || '';
  if (!supabaseUrl || !serviceKey) {
    return json(500, { ok: false, error: 'missing_supabase_config' }, headers);
  }

  const body = parseBody(event);
  const clientLeads = Array.isArray(body.leads) ? body.leads.slice(0, MAX_ROWS).map(normalizeLead).filter(Boolean) : [];
  const clientDeleted = Array.isArray(body.deleted) ? body.deleted.slice(0, MAX_ROWS).map(normalizeDeleted).filter(Boolean) : [];
  const workspaceId = session.workspaceId;

  const existingRows = await supabaseGet(`leads?select=id,updated_at,deleted_at,organization,status&workspace_id=eq.${encodeURIComponent(workspaceId)}&limit=${MAX_ROWS}`);
  const existing = new Map((Array.isArray(existingRows) ? existingRows : []).map((row) => [String(row.id), row]));

  const activeRows = [];
  for (const lead of clientLeads) {
    const current = existing.get(lead.id);
    if (current && current.deleted_at && new Date(current.deleted_at) > new Date(lead.updatedAt)) continue;
    if (!current || new Date(lead.updatedAt) >= new Date(current.updated_at || 0)) {
      activeRows.push(toDatabaseLead(lead, workspaceId));
    }
  }

  const tombstones = [];
  for (const deleted of clientDeleted) {
    const current = existing.get(deleted.id);
    const currentStamp = maxDate(current && current.updated_at, current && current.deleted_at);
    if (!current || new Date(deleted.deletedAt) >= currentStamp) {
      tombstones.push({
        workspace_id: workspaceId,
        id: deleted.id,
        organization: current && current.organization ? current.organization : '',
        status: current && current.status ? current.status : 'lost',
        updated_at: deleted.deletedAt,
        deleted_at: deleted.deletedAt
      });
    }
  }

  if (activeRows.length) await supabaseUpsert('leads', activeRows, 'workspace_id,id');
  if (tombstones.length) await supabaseUpsert('leads', tombstones, 'workspace_id,id');

  const serverLeads = await supabaseGet(
    `leads?select=id,organization,contact_name,phone,email,segment,source,status,estimated_value,notes,created_at,updated_at&workspace_id=eq.${encodeURIComponent(workspaceId)}&deleted_at=is.null&order=updated_at.desc&limit=${MAX_ROWS}`
  );
  const serverDeleted = await supabaseGet(
    `leads?select=id,deleted_at&workspace_id=eq.${encodeURIComponent(workspaceId)}&deleted_at=not.is.null&order=deleted_at.desc&limit=${MAX_ROWS}`
  );

  return json(200, {
    ok: true,
    leads: (Array.isArray(serverLeads) ? serverLeads : []).map(fromDatabaseLead),
    deleted: (Array.isArray(serverDeleted) ? serverDeleted : [])
      .map((row) => ({ id: String(row.id || ''), deletedAt: toISO(row.deleted_at) }))
      .filter((row) => row.id && row.deletedAt),
    syncedAt: new Date().toISOString()
  }, headers);
}

function normalizeLead(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeId(raw.id);
  const organization = sanitizeText(raw.organization || raw.name, 140);
  if (!id || !organization) return null;

  return {
    id,
    organization,
    contactName: sanitizeText(raw.contactName || raw.contact_name, 120),
    phone: sanitizeText(raw.phone, 40),
    email: sanitizeEmail(raw.email),
    segment: sanitizeEnum(raw.segment, ['restaurant', 'beauty', 'health', 'pet', 'fitness', 'retail', 'services', 'other'], 'other'),
    source: sanitizeEnum(raw.source, ['google_maps', 'instagram', 'referral', 'website', 'event', 'other'], 'other'),
    status: sanitizeEnum(raw.status, ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'], 'new'),
    estimatedValue: sanitizeMoney(raw.estimatedValue ?? raw.estimated_value),
    notes: sanitizeText(raw.notes, 1600),
    createdAt: toISO(raw.createdAt || raw.created_at) || new Date().toISOString(),
    updatedAt: toISO(raw.updatedAt || raw.updated_at) || new Date().toISOString()
  };
}

function normalizeDeleted(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeId(raw.id);
  const deletedAt = toISO(raw.deletedAt || raw.deleted_at);
  return id && deletedAt ? { id, deletedAt } : null;
}

function toDatabaseLead(lead, workspaceId) {
  return {
    workspace_id: workspaceId,
    id: lead.id,
    organization: lead.organization,
    contact_name: lead.contactName,
    phone: lead.phone,
    email: lead.email,
    segment: lead.segment,
    source: lead.source,
    status: lead.status,
    estimated_value: lead.estimatedValue,
    notes: lead.notes,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
    deleted_at: null
  };
}

function fromDatabaseLead(row) {
  return normalizeLead({
    id: row.id,
    organization: row.organization,
    contactName: row.contact_name,
    phone: row.phone,
    email: row.email,
    segment: row.segment,
    source: row.source,
    status: row.status,
    estimatedValue: row.estimated_value,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function parseBody(event) {
  const rawBody = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    const error = new Error('payload_too_large');
    error.statusCode = 413;
    throw error;
  }
  try {
    return rawBody ? JSON.parse(rawBody) : {};
  } catch (_) {
    const error = new Error('invalid_json');
    error.statusCode = 400;
    throw error;
  }
}

async function supabaseGet(path) {
  const response = await fetch(`${getSupabaseUrl()}/rest/v1/${path}`, {
    method: 'GET',
    headers: supabaseHeaders()
  });
  return parseSupabaseResponse(response);
}

async function supabaseUpsert(table, rows, onConflict) {
  const response = await fetch(`${getSupabaseUrl()}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
    method: 'POST',
    headers: supabaseHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(rows)
  });
  await parseSupabaseResponse(response, true);
}

function supabaseHeaders(extra = {}) {
  return {
    apikey: ENV.SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${ENV.SUPABASE_SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

async function parseSupabaseResponse(response, allowEmpty = false) {
  const text = await response.text();
  if (!response.ok) throw new Error(`supabase_${response.status}: ${text.slice(0, 300)}`);
  if (!text) return allowEmpty ? null : [];
  try { return JSON.parse(text); } catch (_) { return allowEmpty ? null : []; }
}

function getPasswordVerifier() {
  if (ENV.ADMIN_PASSWORD_HASH) return { mode: 'hash', value: ENV.ADMIN_PASSWORD_HASH };
  return null;
}

function verifyPassword(password, verifier) {
  if (!password || !verifier || verifier.mode !== 'hash') return false;

  const parts = String(verifier.value).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return false;

  const salt = Buffer.from(parts[2], 'base64');
  const expected = Buffer.from(parts[3], 'base64');
  if (!salt.length || !expected.length) return false;

  const actual = crypto.pbkdf2Sync(password, salt, iterations, expected.length, 'sha256');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function createSession(email) {
  const now = Math.floor(Date.now() / 1000);
  return {
    v: 1,
    email,
    workspaceId: getWorkspaceId(email),
    iat: now,
    exp: now + SESSION_TTL_SECONDS
  };
}

function serializeSession(session) {
  const payload = base64urlEncode(JSON.stringify(session));
  const signature = sign(payload);
  return `${payload}.${signature}`;
}

function readSession(event) {
  if (!getSessionSecret()) return null;
  const raw = parseCookies(getHeader(event, 'cookie'))[COOKIE_NAME];
  if (!raw) return null;
  const [payload, signature] = raw.split('.');
  if (!payload || !signature || !timingSafeStringEqual(signature, sign(payload))) return null;

  try {
    const session = JSON.parse(base64urlDecode(payload));
    if (!session || session.v !== 1 || !session.email || !session.workspaceId || !session.exp) return null;
    if (session.exp <= Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch (_) {
    return null;
  }
}

function sign(payload) {
  return crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
}

function getSessionSecret() {
  const secret = String(ENV.SESSION_SECRET || '');
  return secret.length >= 32 ? secret : '';
}

function buildCookie(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

function expireCookie() {
  return `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

function getWorkspaceId(email) {
  const configured = sanitizeId(ENV.WORKSPACE_ID || '');
  if (configured) return configured;
  return sha256(`workspace:${email}`).slice(0, 64);
}

function parseRoute(path) {
  const clean = String(path || '').split('?')[0].replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  const idx = parts.lastIndexOf('api');
  if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
  return parts[parts.length - 1] || 'health';
}

function resolveAllowedOrigin(event) {
  const origin = getHeader(event, 'origin');
  const host = getHeader(event, 'host');
  const configured = String(ENV.ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);

  if (!origin) return '';
  if (configured.includes(origin)) return origin;

  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return origin;
  } catch (_) {
    return '';
  }

  return '';
}

function isAllowedStateChangingRequest(event) {
  const origin = getHeader(event, 'origin');
  if (!origin) return true;
  return Boolean(resolveAllowedOrigin(event));
}

function securityHeaders(origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Credentials': 'true'
  };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(statusCode, payload, headers) {
  return { statusCode, headers, body: JSON.stringify(payload) };
}

function getHeader(event, name) {
  const target = name.toLowerCase();
  const headers = event.headers || {};
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === target) return headers[key];
  }
  return '';
}

function parseCookies(header) {
  return String(header || '').split(';').reduce((acc, item) => {
    const idx = item.indexOf('=');
    if (idx > -1) acc[item.slice(0, idx).trim()] = decodeURIComponent(item.slice(idx + 1).trim());
    return acc;
  }, {});
}

function getSupabaseUrl() {
  return String(ENV.SUPABASE_URL || '').replace(/\/+$/, '');
}

function sanitizeId(value) {
  return String(value == null ? '' : value).trim().replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 96);
}

function sanitizeText(value, maxLength) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function sanitizeEmail(value) {
  const email = normalizeEmail(value);
  return email && email.length <= 160 ? email : '';
}

function normalizeEmail(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function sanitizeEnum(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function sanitizeMoney(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(number, 9999999)) : 0;
}

function toISO(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function maxDate(a, b) {
  const da = a ? new Date(a) : new Date(0);
  const db = b ? new Date(b) : new Date(0);
  return da > db ? da : db;
}

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function timingSafeStringEqual(a, b) {
  const ah = crypto.createHash('sha256').update(String(a)).digest();
  const bh = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ah, bh);
}

function base64urlEncode(value) {
  return Buffer.from(String(value), 'utf8').toString('base64url');
}

function base64urlDecode(value) {
  return Buffer.from(String(value), 'base64url').toString('utf8');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (process.env.NODE_ENV === 'test') {
  exports._private = { parseRoute, normalizeLead, normalizeDeleted, verifyPassword, createSession, serializeSession, readSession };
}
