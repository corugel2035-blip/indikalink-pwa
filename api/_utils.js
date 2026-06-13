const crypto = require('crypto');

function env(name, fallback = '') {
  return process.env[name] || fallback;
}

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function getRequiredEnv() {
  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase não configurado. Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  return { url: url.replace(/\/$/, ''), key };
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (_) { return {}; }
}

async function supabase(path, options = {}) {
  const { url, key } = getRequiredEnv();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }

  if (!response.ok) {
    const message = data?.message || data?.error || `Erro Supabase ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.details = data;
    throw err;
  }
  return data;
}

async function rpc(functionName, body) {
  const { url, key } = getRequiredEnv();
  const response = await fetch(`${url}/rest/v1/rpc/${functionName}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body || {})
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!response.ok) {
    const message = data?.message || data?.error || `Erro RPC ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.details = data;
    throw err;
  }
  return data;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hashToken(token) {
  return sha256(`${token}:${env('ADMIN_SECRET', 'dev-secret')}`);
}

function hashDocument(document) {
  return sha256(`${document}:${env('DOCUMENT_HASH_SECRET', env('ADMIN_SECRET', 'dev-secret'))}`);
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function randomRefCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function cleanDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function moneyEnv(name, fallback) {
  const n = Number(env(name, fallback));
  return Number.isFinite(n) ? n : Number(fallback);
}

function intEnv(name, fallback) {
  const n = parseInt(env(name, fallback), 10);
  return Number.isFinite(n) ? n : Number(fallback);
}

function getBearer(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

function makeMockPixCode(externalId, amount) {
  const cents = String(Math.round(Number(amount) * 100)).padStart(6, '0');
  return `00020126580014br.gov.bcb.pix0136mock-${externalId.slice(0, 24)}52040000530398654${cents}5802BR5910INDICALINK6009SAO PAULO62070503***6304ABCD`;
}

module.exports = {
  env,
  json,
  readBody,
  supabase,
  rpc,
  hashToken,
  hashDocument,
  randomToken,
  randomRefCode,
  normalizeEmail,
  cleanDigits,
  moneyEnv,
  intEnv,
  getBearer,
  makeMockPixCode
};
