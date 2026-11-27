'use strict';

/**
 * POST /api/publish
 * body: { userId, accessToken, items: [{ text, imageUrl }], replyToId? }
 *
 * 1번 글: 컨테이너 생성 → threads_publish
 * 2번 이후: 직전에 발행된 게시물 id를 reply_to_id로 넘겨 타래(연속 답글)로 이어 발행
 *
 * 실패하면 어디까지 발행됐는지(results/failedIndex)를 함께 돌려준다.
 * (클라이언트가 "N번까지 발행됨 + 남은 글 이어서 발행"을 보여줄 수 있게)
 */

const { applyCors, send, readBody, graph, isFatal, friendly, charLimit, accessError } = require('./_lib.js');

const MAX_ITEMS = 10;
const LIMIT = 500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function containerStatus(userId, containerId, accessToken) {
  try {
    const data = await graph(`/${containerId}`, {
      params: { fields: 'status', access_token: accessToken },
      timeoutMs: 8000,
    });
    return String(data.status || '').toUpperCase();
  } catch (_) {
    return ''; // 상태 조회는 참고용 — 실패해도 발행은 시도한다
  }
}

async function waitUntilReady(userId, containerId, accessToken, maxMs) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const status = await containerStatus(userId, containerId, accessToken);
    if (status === 'FINISHED' || status === 'PUBLISHED') return true;
    if (status === 'ERROR' || status === 'EXPIRED') {
      const e = new Error('Meta가 게시물 준비에 실패했어요(상태: ' + status + ').');
      e.meta = { message: 'media container status ' + status, code: 0 };
      throw e;
    }
    await sleep(1500);
  }
  return false; // 시간 초과 → 그래도 발행 시도
}

async function publishContainer(userId, containerId, accessToken, attempts) {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const data = await graph(`/${userId}/threads_publish`, {
        method: 'POST',
        params: { creation_id: containerId, access_token: accessToken },
        timeoutMs: 20000,
      });
      if (data && data.id) return data;
      lastErr = Object.assign(new Error('게시물 id를 받지 못했어요.'), {
        meta: { message: 'publish returned no id' },
      });
    } catch (e) {
      lastErr = e;
      if (isFatal(e)) throw e;
    }
    if (i < attempts - 1) await sleep(2500);
  }
  throw lastErr || new Error('발행에 실패했어요.');
}

async function bestPermalink(mediaId, accessToken) {
  try {
    const data = await graph(`/${mediaId}`, {
      params: { fields: 'permalink', access_token: accessToken },
      timeoutMs: 6000,
    });
    return data && data.permalink ? String(data.permalink) : '';
  } catch (_) {
    return '';
  }
}

function normalizeItems(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .slice(0, MAX_ITEMS)
    .map((it) => ({
      text: String((it && it.text) || '').trim(),
      imageUrl: String((it && (it.imageUrl || it.image_url)) || '').trim(),
    }))
    .filter((it) => it.text || it.imageUrl);
}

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
  const userId = String(body.userId || '').trim();
  const replyToId = body.replyToId ? String(body.replyToId).trim() : '';
  const items = normalizeItems(body.items);

  if (!accessToken) {
    return send(res, 400, { ok: false, error: '액세스 토큰이 없어요. 계정을 다시 연결해 주세요.' });
  }
  if (!/^\d{5,}$/.test(userId)) {
    return send(res, 400, { ok: false, error: '계정 ID가 올바르지 않아요. 계정을 다시 연결해 주세요.' });
  }
  if (!items.length) {
    return send(res, 400, { ok: false, error: '발행할 글이 없어요.' });
  }

  for (let i = 0; i < items.length; i += 1) {
    if (!items[i].text) {
      return send(res, 400, { ok: false, error: `${i + 1}번 글이 비어 있어요.` });
    }
    if (charLimit(items[i].text) > LIMIT) {
      return send(res, 400, {
        ok: false,
        error: `${i + 1}번 글이 500자를 넘었어요. 줄이거나 타래로 나눠 주세요.`,
      });
    }
    if (items[i].imageUrl && !/^https?:\/\//i.test(items[i].imageUrl)) {
      return send(res, 400, {
        ok: false,
        error: `${i + 1}번 이미지 주소는 http(s)로 시작하는 공개 URL이어야 해요.`,
      });
    }
  }

  const results = [];
  let replyTo = replyToId || null;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    let containerId = '';
    try {
      // 1) 미디어 컨테이너 생성
      const params = {
        media_type: item.imageUrl ? 'IMAGE' : 'TEXT',
        access_token: accessToken,
        text: item.text,
        image_url: item.imageUrl || undefined,
        reply_to_id: replyTo || undefined,
      };
      const container = await graph(`/${userId}/threads`, {
        method: 'POST',
        params,
        timeoutMs: 20000,
      });
      containerId = container && container.id ? String(container.id) : '';
      if (!containerId) {
        const e = new Error('게시물 컨테이너를 만들지 못했어요.');
        e.meta = { message: 'no container id returned' };
        throw e;
      }

      // 2) 이미지일 때만 처리 상태를 잠깐 기다린다 (텍스트는 보통 즉시 완료)
      if (item.imageUrl) {
        await waitUntilReady(userId, containerId, accessToken, 12000);
      }

      // 3) 발행
      const published = await publishContainer(
        userId,
        containerId,
        accessToken,
        item.imageUrl ? 4 : 3
      );
      const mediaId = String(published.id);

      // 4) 게시물 링크 (실패해도 발행은 성공이므로 무시)
      const permalink = await bestPermalink(mediaId, accessToken);

      results.push({
        index: i,
        id: mediaId,
        containerId,
        permalink,
        text: item.text.slice(0, 80),
      });
      replyTo = mediaId;
    } catch (e) {
      const f = friendly(e, containerId ? 'publish' : 'container');
      return send(res, 502, {
        ok: false,
        failedIndex: i,
        results,
        lastId: results.length ? results[results.length - 1].id : replyToId || null,
        containerId: containerId || null,
        error: f.message,
        detail: f,
        hint:
          results.length > 0
            ? `앞의 ${results.length}개는 이미 발행됐어요. 남은 글부터 이어서 발행할 수 있어요.`
            : '아무것도 발행되지 않았어요. 안내를 확인한 뒤 다시 시도해 주세요.',
      });
    }
  }

  return send(res, 200, {
    ok: true,
    results,
    lastId: results.length ? results[results.length - 1].id : null,
  });
};

module.exports.config = { maxDuration: 60 };
