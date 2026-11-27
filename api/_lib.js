'use strict';

/**
 * ThreadsDeck 공용 모듈
 * - Meta Threads Graph API 호출 (fetch, Node 18+)
 * - CORS / JSON 응답 헬퍼
 * - Meta 에러 → 한국어 안내문 변환
 */

const GRAPH_BASE = 'https://graph.threads.net/v1.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

function applyCors(res) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    try { res.setHeader(k, v); } catch (_) { /* noop */ }
  }
}

function send(res, status, payload) {
  applyCors(res);
  try { res.setHeader('Content-Type', 'application/json; charset=utf-8'); } catch (_) {}
  const body = JSON.stringify(payload);
  // Vercel Node 런타임에서는 res.status(n).end(body) 형태가 가장 안전하다
  if (typeof res.status === 'function') {
    const r = res.status(status);
    return (r && typeof r.end === 'function' ? r : res).end(body);
  }
  res.statusCode = status;
  return res.end(body);
}

function readBody(req) {
  const raw = req && req.body;
  if (!raw) return {};
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch (_) { return {}; }
  }
  if (Buffer.isBuffer && Buffer.isBuffer(raw)) {
    try { return JSON.parse(raw.toString('utf8')); } catch (_) { return {}; }
  }
  return raw;
}

function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = String(v);
  }
  return out;
}

async function graph(path, opts = {}) {
  const { method = 'GET', params = {}, timeoutMs = 15000 } = opts;
  const url = new URL(GRAPH_BASE + path);
  if (method === 'GET') {
    for (const [k, v] of Object.entries(clean(params))) url.searchParams.set(k, v);
  }

  const init = { method, headers: {} };
  if (method !== 'GET') {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = new URLSearchParams(clean(params)).toString();
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url.toString(), { ...init, signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      const err = new Error('Meta 서버 응답이 늦어 시간이 초과됐어요.');
      err.kind = 'timeout';
      throw err;
    }
    const err = new Error('Meta 서버에 연결하지 못했어요. (네트워크 오류)');
    err.kind = 'network';
    throw err;
  }

  const text = await res.text();
  clearTimeout(timer);

  let data;
  try { data = JSON.parse(text); } catch (_) { data = { message: text }; }

  if (!res.ok || (data && data.error)) {
    const err = new Error((data && data.error && data.error.message) || 'Meta API 오류');
    err.status = res.status;
    err.meta = (data && data.error) || { message: text };
    throw err;
  }
  return data;
}

/** 같은 발행물을 다시 시도하면 안 되는 오류인지 (재시도하면 안 됨) */
function isFatal(err) {
  if (!err) return true;
  if (err.kind === 'timeout' || err.kind === 'network') return false;
  const m = String((err.meta && err.meta.message) || err.message || '');
  const code = Number((err.meta && err.meta.code) || 0);
  if ([4, 17, 32, 190, 368, 613].includes(code)) return true; // 한도/토큰/앱 제한
  return !/not ready|in progress|try again|being processed|temporarily|please retry/i.test(m);
}

function friendly(err, step) {
  const meta = (err && err.meta) || {};
  const raw = String(meta.message || (err && err.message) || '알 수 없는 오류');
  const code = Number(meta.code || 0);
  const t = raw.toLowerCase();

  let msg;
  if (err && err.kind === 'timeout') {
    msg = 'Meta 서버 응답이 늦어 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.';
  } else if (err && err.kind === 'network') {
    msg = 'Meta 서버에 연결하지 못했어요. 네트워크 상태를 확인하고 다시 시도해 주세요.';
  } else if (code === 190 || /expired|invalid oauth|invalid access token|access token.*invalid|session has been invalidated/.test(t)) {
    msg = '토큰이 만료됐거나 올바르지 않아요. Meta 개발자 콘솔에서 새 토큰을 발급해 다시 넣어 주세요.';
  } else if (code === 10 || code === 200 || /permission|\(#10\)|\(#200\)/.test(t)) {
    msg = '이 앱에 게시 권한(threads_content_publish)이 없어요. 앱 권한을 확인하거나, 발행할 계정을 앱의 Threads 테스터로 등록해 주세요.';
  } else if (code === 4 || code === 17 || code === 32 || code === 613 || /request limit|rate limit|too many/.test(t)) {
    msg = 'Meta 호출 한도를 넘었어요. 1~5분 뒤에 다시 시도해 주세요.';
  } else if (/maximum number of posts|posting limit|한도/.test(t)) {
    msg = '이 계정이 지금 게시 한도(24시간 기준)에 걸렸어요. 내일 다시 시도해 주세요.';
  } else if (/not ready|in progress|being processed|try again|temporarily/.test(t)) {
    msg = 'Meta가 아직 게시물을 처리 중이에요. 조금 뒤에 다시 시도해 주세요.';
  } else if (/image|media url|download|unsupported/.test(t)) {
    msg = '이미지 URL을 Meta가 불러오지 못했어요. 누구나 열 수 있는 공개 이미지 주소인지 확인해 주세요.';
  } else if (/already been published|duplicate/.test(t)) {
    msg = '방금 만든 게시물 컨테이너가 이미 발행됐어요. 새로 시도해 주세요.';
  } else {
    msg = raw;
  }

  return {
    message: msg,
    step: step || null,
    code: code || null,
    subcode: Number(meta.error_subcode || 0) || null,
    type: meta.type || null,
    raw,
  };
}

/** ACCESS_CODE 가 설정된 배포에서, 요청 헤더의 코드가 맞는지 확인한다 */
function safeEqual(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  if (x.length !== y.length) return false;
  try {
    return require('crypto').timingSafeEqual(x, y);
  } catch (_) {
    return false;
  }
}

function accessError(req) {
  const code = String(process.env.ACCESS_CODE || '').trim();
  if (!code) return null;
  const h = (req && req.headers) || {};
  const given = String(h['x-access-code'] || h['X-Access-Code'] || '').trim();
  if (given && safeEqual(given, code)) return null;
  return {
    ok: false,
    code: 'LOCKED',
    error: '입장코드가 필요해요. 새로고침 후 입장코드를 다시 입력해 주세요.',
  };
}

function charLimit(text) {
  // Threads는 이모지를 UTF-8 바이트로 계산 → 서로게이트 페어는 4로 센다
  let n = 0;
  for (const ch of String(text || '')) {
    n += ch.codePointAt(0) > 0xffff ? 4 : 1;
  }
  return n;
}

module.exports = {
  GRAPH_BASE,
  applyCors,
  send,
  readBody,
  graph,
  isFatal,
  friendly,
  charLimit,
  safeEqual,
  accessError,
};
