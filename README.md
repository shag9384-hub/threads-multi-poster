# ThreadsDeck

스레드 계정 여러 개를 한 화면에서 1탭으로 바꿔가며, **글과 타래(연속 답글)를 바로 발행**하는 모바일 퍼스트 무서버 웹앱.

- 서버·DB·유료 서비스 없음 → Vercel 무료 플랜에 그대로 올리면 끝
- 아이폰 390px 기준 한 손 조작에 맞춘 레이아웃 (PC에서도 가운데 정렬로 깔끔)
- 계정별 액세스 토큰은 **사용자 브라우저(localStorage)에만** 저장
- 같은 계정에 짧은 간격으로 연속 발행하지 않도록 **10분 텀 가드** 안내

## 구성

```
threads-multi-poster/
├── api/
│   ├── _lib.js        # 공용: Graph API 호출, 에러 → 한국어 변환, CORS
│   ├── verify.js      # POST /api/verify  → 토큰으로 계정(id·@username) 확인
│   └── publish.js     # POST /api/publish → 컨테이너 생성 → 발행 → 타래 연결
├── public/
│   └── index.html     # 화면 전체(HTML+CSS+JS 한 파일)
├── dev-server.js      # (선택) 로컬 미리보기용 의존성 0개 서버
├── package.json
└── vercel.json        # api 함수 maxDuration=60 (public/ 은 Vercel이 자동으로 정적 서빙)
```

## 배포 (Vercel)

1. GitHub에 이 폴더를 푸시한다.
2. <https://vercel.com/new> → **Import Git Repository** → 이 저장소 선택.
3. Framework Preset: **Other**, Build Command / Install Command / Output Directory: **비워 둔다**
   (`public/` 폴더는 Vercel이 자동으로 정적 서빙하고, `api/` 폴더는 서버리스 함수로 잡힌다)
4. 환경변수 없음. 배포된 주소를 아이폰 홈 화면에 추가하면 앱처럼 쓸 수 있다.

로컬 미리보기:

```bash
node dev-server.js   # http://localhost:3000
```

## 사용법

1. **+ 계정 추가** → 스레드 액세스 토큰 붙여넣기 → **연결 테스트** → 이름·ID가 확인되면 **이 계정 저장**.
   (토큰 없이 화면만 둘러보려면 **데모 계정으로 체험하기** — 데모는 실제로 발행되지 않는다)
2. 본문을 쓰고 필요하면 **+ 타래 이어쓰기**로 2번·3번 글을 붙인다. 글자수는 500자 기준으로 표시된다.
3. **지금 발행하기** → `1/3 발행 중…` 진행 표시 → 성공하면 게시물 링크와 최근 발행 기록이 남는다.
4. 2번 이후 글은 직전에 발행된 게시물의 `reply_to_id`로 이어져 **하나의 타래**가 된다.

## API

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

이미 발행된 부분을 `results`로 돌려주므로, 화면에서 "남은 N개 이어서 발행"으로 안전하게 이어갈 수 있다.

## 토큰 발급 (처음 한 번, 약 3분)

1. <https://developers.facebook.com> 에 스레드 계정으로 로그인 → **내 앱 → 앱 만들기** → 사용 사례 **Threads API**
2. 앱 대시보드 **Threads API → 설정**에서 **Threads 테스터**에 내 계정 추가 → 스레드 앱에서 초대 수락
   (앱 검수 전에는 테스터로 등록한 계정에만 발행된다)
3. **사용자 토큰 생성**에서 `threads_basic`, `threads_content_publish` 체크 후 생성
4. 토큰을 복사해 앱의 **계정 추가**에 붙여넣기 → **연결 테스트**

토큰 유효기간은 보통 60일. 계정마다 토큰을 따로 등록하면 이 화면에서 계정을 바꿔가며 쓸 수 있다.

## 참고

- 텍스트 500자 제한은 Threads API 규칙(이모지는 UTF-8 바이트로 계산)을 따른다.
- 이미지 URL은 **누구나 열 수 있는 공개 주소**여야 Meta가 가져갈 수 있다.
- 발행은 되돌릴 수 없다. 실패 후 재시도할 때는 스레드 앱에서 실제 게시 여부를 먼저 확인하는 게 안전하다.
- 이 앱은 토큰을 서버에 저장하지 않는다. 다만 배포 주소는 공개이므로, 이 화면은 개인용으로만 쓰고 주소를 공유하지 않는 것을 권한다.
