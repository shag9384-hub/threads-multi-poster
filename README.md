# ThreadsDeck

**스레드 발행 · AI 카피 · AI검색 노출**을 한 화면에 모은 모바일 퍼스트 웹앱.
서버·DB 없이 Vercel 무료 플랜에 그대로 올릴 수 있고, 단톡방 판매용 입장코드 잠금도 지원한다.

```
발행          스레드 여러 계정 1탭 전환 · 글/타래(연속 답글) 발행
AI 카피        프리셋 3종 — 바이럴 3종 세트 / 쿠팡 스레드 메이커(vs 밈 2단) / 일상글 ver04(500~900자 후기) (Gemini 2.5 Flash, 구매자 본인 키)
AI검색 노출    llms.txt + JSON-LD(WebSite·FAQPage) 1초 생성 · 복사/파일 저장
```

- 아이폰 390px 기준 한 손 조작에 맞춘 레이아웃 (PC에서는 가운데 정렬)
- 모든 키·토큰은 **사용자 브라우저(localStorage)에만** 저장 — 서버에 아무것도 남지 않는다
- 같은 계정에 짧은 간격으로 연속 발행하지 않도록 **10분 텀 가드**
- `만든사람` 표기 없음 · 판매용으로 바로 쓸 수 있는 톤

## 구성

```
threads-multi-poster/
├── public/
│   └── index.html     # 화면 전체(HTML+CSS+JS 한 파일) — 발행 / AI 카피 / AI검색 3탭 + 입장 게이트
├── api/
│   ├── _lib.js        # 공용: Graph API 호출, 에러 → 한국어, CORS, 입장코드 검사
│   ├── auth.js        # GET/POST /api/auth  — 입장코드 필요 여부 확인·검증
│   ├── verify.js      # POST /api/verify    — 토큰으로 계정(id·@username) 확인
│   └── publish.js     # POST /api/publish   — 컨테이너 생성 → 발행 → 타래 연결
├── dev-server.js      # (선택) 로컬 미리보기용 의존성 0개 서버
├── package.json
└── vercel.json        # api 함수 maxDuration=60
```

## 배포 (Vercel)

1. GitHub에 이 폴더를 푸시한다.
2. <https://vercel.com/new> → **Import Git Repository** → 이 저장소 선택.
3. Framework Preset: **Other**, Build / Install Command / Output Directory: **비워 둔다**
   (`public/`은 Vercel이 자동으로 정적 서빙하고 `api/`는 서버리스 함수가 된다)
4. **Deploy** → 배포 주소를 아이폰 홈 화면에 추가하면 앱처럼 쓴다.

### 입장코드(선택)

Vercel 프로젝트 → Settings → **Environment Variables**:

| 이름 | 값 | 설명 |
| --- | --- | --- |
| `ACCESS_CODE` | 예: `HANS-2026` | 비우거나 지우면 **잠금 없이** 누구나 입장 |

- `ACCESS_CODE`를 설정하면 첫 화면에 **멤버 입장** 게이트가 뜨고, 코드가 맞아야 앱이 열린다.
- 한 번 넣은 코드는 그 브라우저에 저장되어 다시 묻지 않는다(브라우저 데이터를 지우면 다시 입력).
- `/api/verify`, `/api/publish`도 같은 코드를 `x-access-code` 헤더로 확인하므로, 코드를 모르면 발행 API도 쓸 수 없다.
- 코드를 바꾸면 기존 구매자는 새 코드를 다시 입력해야 한다(그게 곧 회수 방법).

로컬 미리보기:

```bash
node dev-server.js                        # http://localhost:3000 (잠금 없음)
ACCESS_CODE=HANS-2026 node dev-server.js  # 잠금 켜고 확인
```

## 사용법

### 1) 발행 탭

1. **+ 계정 추가** → 스레드 액세스 토큰 붙여넣기 → **연결 테스트** → 이름·ID 확인 → **이 계정 저장**
   (토큰 없이 화면만 둘러보려면 **데모 계정으로 체험하기** — 데모는 실제로 발행되지 않는다)
2. 본문을 쓰고 **+ 타래 이어쓰기**로 2번·3번 글을 붙인다. 글자수는 500자 기준으로 표시.
3. **지금 발행하기** → `1/3 발행 중…` → 성공하면 게시물 링크와 최근 발행 기록이 남는다.
4. 2번 이후 글은 직전 발행물의 `reply_to_id`로 이어져 **하나의 타래**가 된다.

### 2) AI 카피 탭

1. **Gemini API 키**를 넣고 **키 저장** — <https://aistudio.google.com/apikey> 에서 무료 발급(카드 불필요).
2. **프리셋**을 고른다.

| 프리셋 | 입력 | 결과 |
| --- | --- | --- |
| 🎯 바이럴 3종 세트 | 주제·키워드, 벤치마킹(선택), 말투 | 후킹 카피 5 · 댓글 질문 3 · 타래 3~4단 |
| 🔥 쿠팡 스레드 메이커 (vs 밈 2단) | 상품명, 쿠팡 링크 (타깃·상황·강조점·톤 선택) | 1차 밈 글 40~120자 + 2차 글 `[광고] 상품명 링크` + 본문 + 고지 80~180자 |
| ✍️ 일상글 생성기 ver04 | 상품명, 링크, 가격·타깃·특징·장단점 (선택) | 500~900자 반말 후기 6단계 + 댓글 유도 |

3. 결과: 각 항목 `복사`, 후킹은 `본문 첫 줄로`, 타래·쿠팡 1+2차·일상 후기는 **발행 탭으로 보내기**로 바로 넘어간다.

쿠팡/일상글 프리셋은 결과 아래에 **글자수·금지어·긴 줄 검사 칩**을 보여 준다.
쿠팡 2차 글은 `[광고]` 표기·링크·`이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.`
고지가 빠지면 자동으로 채워 넣는다.

키는 브라우저에서 Google API로 **직접** 호출한다(우리 서버를 거치지 않으므로 서버 비용 0원).
본인 키를 쓰므로 무료 한도(분당 요청 수) 안에서 쓴다.

### 3) AI검색 노출 탭

사이트 이름 · 한 줄 소개 · 핵심 URL · 서비스/FAQ 3가지를 넣으면

- **llms.txt** — 챗GPT·퍼플렉시티 같은 AI가 읽는 사이트 안내 파일 (사이트 루트 `/llms.txt`로 올리기)
- **JSON-LD** — `WebSite` + `FAQPage` 구조화 데이터 (`<head>` 안에 붙여넣기)

를 만들어 `복사하기` / `파일로 저장`으로 바로 쓸 수 있다.

## API

### `GET /api/auth` · `POST /api/auth`

```json
{ "ok": true, "required": true }
```

```json
{ "code": "HANS-2026" }  →  { "ok": true, "required": true }
```

`ACCESS_CODE`가 없으면 `required: false`로 항상 통과한다.

### `POST /api/verify`

```json
{ "accessToken": "THAA..." }
```

→ `GET https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url,threads_biography,is_verified&access_token=...`

```json
{ "ok": true, "user": { "id": "1784...", "username": "my_threads", "name": "...", "picture": "https://..." } }
```

### `POST /api/publish`

```json
{
  "userId": "1784...",
  "accessToken": "THAA...",
  "replyToId": "1790...",
  "items": [{ "text": "첫 글", "imageUrl": "" }, { "text": "이어지는 글", "imageUrl": "" }]
}
```

동작:

1. `POST /{userId}/threads` (`media_type=TEXT|IMAGE`, `text`, `image_url`, `reply_to_id`)
2. 이미지면 컨테이너 `status`가 `FINISHED`가 될 때까지 최대 12초 대기
3. `POST /{userId}/threads_publish` (`creation_id`) — "아직 처리 중" 계열 오류는 몇 차례 재시도
4. 발행된 id로 `permalink` 조회 (실패해도 발행 성공으로 처리)

성공:

```json
{ "ok": true, "results": [{ "index": 0, "id": "1790...", "permalink": "https://www.threads.net/@me/post/..." }], "lastId": "1790..." }
```

실패:

```json
{ "ok": false, "failedIndex": 1, "results": [ ... ], "lastId": "1790...", "error": "안내문", "detail": { "code": 190, "raw": "..." }, "hint": "앞의 1개는 이미 발행됐어요..." }
```

이미 발행된 부분을 `results`로 돌려주므로, 화면에서 **남은 N개 이어서 발행**으로 안전하게 이어갈 수 있다.

## 토큰 발급 (처음 한 번, 약 3분)

1. <https://developers.facebook.com> 에 스레드 계정으로 로그인 → **내 앱 → 앱 만들기** → 사용 사례 **Threads API**
2. 앱 대시보드 **Threads API → 설정**에서 **Threads 테스터**에 내 계정 추가 → 스레드 앱에서 초대 수락
   (앱 검수 전에는 테스터로 등록한 계정에만 발행된다)
3. **사용자 토큰 생성**에서 `threads_basic`, `threads_content_publish` 체크 후 생성
4. 토큰을 복사해 앱의 **계정 추가**에 붙여넣기 → **연결 테스트**

토큰 유효기간은 보통 60일. 계정마다 토큰을 따로 등록하면 계정을 바꿔가며 쓸 수 있다.

## 참고

- 텍스트 500자 제한은 Threads API 규칙(이모지는 UTF-8 바이트 계산)을 따른다.
- 이미지 URL은 **누구나 열 수 있는 공개 주소**여야 Meta가 가져갈 수 있다.
- 발행은 되돌릴 수 없다. 실패 후 재시도할 때는 스레드 앱에서 실제 게시 여부를 먼저 확인하는 게 안전하다.
- Gemini 무료 키는 모델·지역에 따라 한도가 다르다. 한도 초과 시 앱이 안내문을 보여 준다.
- 이 앱은 토큰·키를 서버에 저장하지 않는다. 다만 배포 주소는 공개이므로 입장코드를 켜 두는 것을 권한다.
