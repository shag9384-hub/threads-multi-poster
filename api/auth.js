'use strict';

/**
 * POST /api/auth   { code }  → 입장코드 확인
 * GET  /api/auth             → 이 배포에 입장코드가 걸려 있는지 알려 준다
 *
 * 환경변수 ACCESS_CODE 가 설정되어 있으면 그 값과 비교하고,
 * 설정되어 있지 않으면 누구나 통과(잠금 없음)한다.
 */

const crypto = require('crypto');
const { applyCors, send, readBody } = require('./_lib.js');

function envCode() {
  return String(process.env.ACCESS_CODE || '').trim();
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  if (x.length !== y.length) return false;
  try {
    return crypto.timingSafeEqual(x, y);
  } catch (_) {
    return false;
  }
}

module.exports = async function handler(req, res) {
  applyCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const required = !!envCode();

  if (req.method === 'GET') {
    return send(res, 200, { ok: true, required });
  }
  if (req.method && req.method !== 'POST') {
    return send(res, 405, { ok: false, error: 'GET 또는 POST 요청만 받아요.' });
  }

  if (!required) {
    return send(res, 200, { ok: true, required: false });
  }

  const body = readBody(req);
  const code = String(body.code || '').trim();

  if (!code) {
    return send(res, 400, { ok: false, required: true, error: '입장코드를 입력해 주세요.' });
  }
  if (safeEqual(code, envCode())) {
    return send(res, 200, { ok: true, required: true });
  }
  return send(res, 401, { ok: false, required: true, error: '입장코드가 올바르지 않아요.' });
};

module.exports.config = { maxDuration: 10 };
