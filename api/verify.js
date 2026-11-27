'use strict';

/**
 * POST /api/verify
 * body: { accessToken }
 * → GET /v1.0/me?fields=id,username,name,threads_profile_picture_url,...
 *
 * 붙여넣은 액세스 토큰이 실제로 어떤 스레드 계정인지 확인한다.
 * 토큰은 서버에 저장하지 않고, 응답으로 프로필 정보만 돌려준다.
 */

const { applyCors, send, readBody, graph, friendly, accessError } = require('./_lib.js');

const FIELDS = [
  'id',
  'username',
  'name',
  'threads_profile_picture_url',
  'threads_biography',
  'is_verified',
].join(',');

module.exports = async function handler(req, res) {
  applyCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    return send(res, 405, { ok: false, error: 'POST 요청만 받아요.' });
  }

  const locked = accessError(req);
  if (locked) return send(res, 401, locked);

  const body = readBody(req);
  const accessToken = String(body.accessToken || '').trim();

  if (!accessToken) {
    return send(res, 400, { ok: false, error: '액세스 토큰을 입력해 주세요.' });
  }
  if (accessToken.length < 20) {
    return send(res, 400, {
      ok: false,
      error: '토큰이 너무 짧아요. Meta 콘솔에서 복사한 액세스 토큰 전체를 붙여넣어 주세요.',
    });
  }

  try {
    const me = await graph('/me', {
      params: { fields: FIELDS, access_token: accessToken },
      timeoutMs: 12000,
    });

    if (!me || !me.id) {
      return send(res, 400, {
        ok: false,
        error: '토큰은 유효하지만 스레드 계정 정보를 받지 못했어요. threads_basic 권한을 확인해 주세요.',
      });
    }

    return send(res, 200, {
      ok: true,
      user: {
        id: String(me.id),
        username: me.username || '',
        name: me.name || '',
        picture: me.threads_profile_picture_url || '',
        biography: me.threads_biography || '',
        isVerified: !!me.is_verified,
        // 프로필 조회만으로는 게시 권한 여부를 확정할 수 없다 (게시 시점에 확인됨)
        canPublish: true,
      },
    });
  } catch (e) {
    const f = friendly(e, 'verify');
    return send(res, 400, { ok: false, error: f.message, detail: f });
  }
};

// 발행 API가 도는 시간을 고려해 여유를 둔다
module.exports.config = { maxDuration: 30 };
