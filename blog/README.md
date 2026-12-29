# blog/ — 님다 블로그와 글쓰기

동아리 블로그(글 목록 · 글 보기 · 챗봇 화면)와, 운영진이 글을 쓰고 고치는 **글쓰기 기능**입니다. 순수 PHP 8와 SQLite로 만들었고 프레임워크는 쓰지 않습니다.
이 문서는 글쓰기 기능의 **화면 흐름, ERD(그리고 그렇게 설계한 과정), API 명세, 본문 형식, 보안 설계, 시험**을 정리합니다.

```bash
./run.sh                                   # 블로그 :3000 (+ RAG, 탐지 필터). 글쓰기 비밀번호를 터미널에 알려 줍니다
BLOG_ADMIN_PASSWORD=비밀번호 blog/bin/server  # 블로그만 따로 켜기
php blog/tests/markdown_test.php           # 본문 형식 시험 (XSS 포함)
blog/tests/api_test.sh                     # 글쓰기 API 통합 시험 (따로 만든 시험 DB로)
```

**목차** · [1. 기능](#1-기능) · [2. 화면 흐름](#2-화면-흐름) · [3. ERD](#3-erd) · [4. API 명세](#4-api-명세) · [5. 본문 형식](#5-본문-형식) · [6. 보안 설계](#6-보안-설계) · [7. 챗봇 연동](#7-챗봇rag-연동) · [8. 파일 구조](#8-파일-구조) · [9. 시험](#9-시험) · [10. 한계](#10-한계)

---

## 1. 기능

네이버 블로그 글쓰기(스마트에디터)의 흐름을 기준으로 만들었습니다.

| 네이버 블로그 | 님다 블로그 | 어디서 |
|---|---|---|
| 전체 화면 편집기 | 블로그 디자인과 별개인 전체 화면 편집기 (위 막대 · 꾸밈 도구 · 가운데 종이) | `/write` |
| 보이는 그대로 편집 | 굵게 · 기울임 · 밑줄 · 취소선 · 제목 · 소제목 · 인용 · 글머리/번호 목록 · 링크 · 구분선 · 코드 칸 · 되돌리기 | 꾸밈 도구, Ctrl+B/I/U |
| 사진 넣기 | 버튼 · 끌어다 놓기 · 붙여 넣기, 여러 장 한 번에, 사진 설명(대체 글) | 본문 |
| 임시저장 | 버튼 · Ctrl+S · 30초마다 자동, 임시저장 글 목록에서 이어 쓰기·지우기 | 위 막대 |
| 발행 설정 | 카테고리 · 공개 설정(전체 공개/비공개) · 태그(10개까지) | 발행 창 |
| 글 수정 · 삭제 | 글 화면 아래 수정/삭제(운영진만), 수정 발행 | `/posts/:id/edit` |
| 글 관리 | 발행·임시저장·비공개 글을 한 표에서. '고정'한 글은 메인의 Notice 맨 위에 | `/manage` |
| 태그 모아 보기 | `#태그` 를 누르면 그 태그의 글 목록 | `/?tag=` |
| 목차 | 소제목(`##` · `###`)이 2개 이상인 글은 본문 위에 목차. 넓은 화면에서는 오른쪽에 따라다니는 목차가 지금 읽는 소제목을 표시 | 글 화면 |

글쓰기는 **운영진 로그인**(비밀번호 하나) 뒤에만 쓸 수 있습니다. 방문객에게는 '발행 + 전체 공개' 글만 보입니다.

---

## 2. 화면 흐름

```mermaid
flowchart LR
    V["방문객"] -->|"푸터의 '운영진'"| L["로그인<br>/login"]
    L -->|"비밀번호 맞음"| M["글 관리<br>/manage"]
    M -->|"새 글 쓰기"| W["편집기<br>/write"]
    M -->|"수정"| E["수정 편집기<br>/posts/:id/edit"]
    W -->|"임시저장 · 30초 자동"| D[("임시저장 글")]
    D -->|"목록에서 열기"| E
    W -->|"발행 설정 → 발행"| P["글 화면<br>/posts/:slug"]
    E -->|"수정 발행"| P
    P -->|"수정 · 삭제 (운영진만)"| E
    P -->|"#태그"| T["태그 목록<br>/?tag=태그"]
```

- 발행한 글의 주소는 제목입니다 (`/posts/11월-해커톤-후기`). 처음 발행할 때 정하고, 나중에 제목을 고쳐도 바뀌지 않습니다.
- 편집기 주소는 처음에 `/write` 이지만, 처음 저장하는 순간 `/posts/:id/edit` 로 바뀝니다. 새로고침해도 쓰던 글이 열립니다.
- 임시저장 글을 발행하면 그 순간이 작성일이 됩니다. 목록에 새 글로 올라옵니다.
- 이미 발행한 글은 임시저장으로 되돌릴 수 없습니다. 숨기려면 **비공개**로 바꿉니다(네이버 블로그와 같음).

---

## 3. ERD

```mermaid
erDiagram
    posts ||--o{ post_tags : "글 하나에 태그 여럿"
    tags  ||--o{ post_tags : "태그 하나에 글 여럿"
    posts |o--o{ uploads   : "글 하나에 사진 여럿 (사진이 먼저 생길 수 있음)"
    posts ||--o{ comments  : "글 하나에 댓글 여럿"
    posts ||--o{ post_likes : "글 하나에 좋아요 여럿"

    posts {
        INTEGER id PK
        TEXT title "100자까지"
        TEXT body "제한된 마크다운, 5만 자까지"
        TEXT page "카테고리: notice · study · infra · cs · backend · cs_infra · project · observer · ai · troubleshooting · algorithm · research (+ 데모용 비공개 user_data · cartel)"
        TEXT lang "ko | ja (CHECK)"
        TEXT status "published | draft (CHECK)"
        TEXT visibility "public | private (CHECK)"
        TEXT created_at "작성일 = 발행 시각"
        TEXT updated_at "마지막으로 고친 시각"
        TEXT slug UK "글 주소 /posts/제목 (발행할 때 정함)"
        TEXT pinned_at "글 관리에서 고정한 시각 (메인 Notice)"
    }
    tags {
        INTEGER id PK
        TEXT name UK "대소문자 무시 (COLLATE NOCASE)"
    }
    post_tags {
        INTEGER post_id PK, FK "ON DELETE CASCADE"
        INTEGER tag_id PK, FK "ON DELETE CASCADE"
    }
    uploads {
        INTEGER id PK
        INTEGER post_id FK "NULL = 아직 어느 글에도 안 쓰임, ON DELETE SET NULL"
        TEXT path UK "/uploads/32자리16진수.확장자"
        TEXT mime "image/jpeg · png · gif · webp"
        INTEGER bytes
        INTEGER width
        INTEGER height
        TEXT created_at
    }
    comments {
        INTEGER id PK
        INTEGER post_id FK "ON DELETE CASCADE"
        TEXT name "NULL = 익명, 20자까지"
        TEXT body "1000자까지"
        TEXT ip "IP 해시 (도배 막기)"
        TEXT created_at
    }
    post_likes {
        INTEGER post_id PK, FK "ON DELETE CASCADE"
        TEXT liker PK "브라우저 쿠키의 해시"
        TEXT ip "IP 해시"
        TEXT created_at
    }
    category_descriptions {
        TEXT page PK "카테고리"
        TEXT lang PK "ko · ja"
        TEXT body "한 줄, 200자까지"
        TEXT updated_at
    }
```

### 표와 열

| 표 | 열 | 형식 · 제약 | 뜻 |
|---|---|---|---|
| `posts` | `id` | INTEGER PK AUTOINCREMENT | 글 번호. 예전 주소 `/posts/:id` 는 아래 `slug` 주소로 301 |
| | `title` | TEXT NOT NULL | 제목. 임시저장은 빈 제목 허용, 발행은 필수 |
| | `body` | TEXT NOT NULL | 본문. [5. 본문 형식](#5-본문-형식)의 제한된 마크다운 |
| | `page` | TEXT NOT NULL | 카테고리 키. 이름은 코드 상수 `CATEGORY_NAMES` |
| | `lang` | TEXT NOT NULL DEFAULT 'ko', CHECK | 글의 언어. `ko` 한국어판 / `ja` 일본어판. 목록은 지금 보는 판의 언어 글만 보여 줌 |
| | `status` | TEXT NOT NULL DEFAULT 'published', CHECK | `published` 발행 / `draft` 임시저장 |
| | `visibility` | TEXT NOT NULL DEFAULT 'public', CHECK | `public` 전체 공개 / `private` 운영진만 |
| | `created_at` | TEXT NOT NULL | 작성일. 임시저장 글은 발행하는 순간으로 바뀜 |
| | `updated_at` | TEXT | 마지막 저장 시각 (글쓰기 전에 만든 더미 글은 NULL) |
| | `pinned_at` | TEXT | 글 관리에서 '고정'한 시각. 고정한 글은 카테고리와 상관없이 메인의 Notice 단 맨 위에 나옴 (최근 고정한 것부터). 고정 안 하면 NULL |
| | `slug` | TEXT UNIQUE (NULL 허용) | 글 주소 `/posts/:slug`. 처음 발행할 때 제목으로 만든다 (영어는 소문자, 글자·숫자 말고는 `-`, 겹치면 `-2`). 제목을 고쳐도 그대로. 임시저장 글은 NULL |
| `tags` | `id`, `name` | `name` UNIQUE COLLATE NOCASE | 태그. `#`·쉼표 없이 20자까지 |
| `post_tags` | `post_id`, `tag_id` | 복합 PK, 둘 다 FK | 글과 태그의 연결 |
| `uploads` | `post_id` | FK NULL 허용 | 사진이 들어 있는 글. 없으면 NULL |
| | `path` | TEXT UNIQUE | 공개 주소. 이름은 무작위라 추측할 수 없음 |
| | `mime`, `bytes`, `width`, `height` | | 서버가 다시 그린 뒤의 실제 값 |
| `comments` | `post_id` | FK ON DELETE CASCADE | 댓글이 달린 글. 글을 지우면 댓글도 지워짐 |
| | `name`, `body` | TEXT (name은 NULL 허용) | 이름(비우면 익명, 20자까지)과 댓글(1000자까지). 화면에는 글자로만 나옴 |
| | `ip` | TEXT NOT NULL | IP의 해시. 도배 막기(한 IP 10분 5개 · 하루 30개, 전체 하루 300개)에만 씀 |
| `post_likes` | `post_id`, `liker` | 복합 PK | 좋아요. 한 브라우저(쿠키 해시)는 한 글에 한 번, 같은 IP는 한 글에 5번까지 |
| `guestbook` | `name`, `body`, `ip` | | 방명록 메시지 (글과 상관없음). 댓글과 같은 방식 |

인덱스: `posts(status, visibility, page, created_at)` (목록 조회), `post_tags(tag_id)` (태그별 글), `uploads(post_id)` (글의 사진), `comments(post_id, created_at)` (글의 댓글), `comments(ip, created_at)` · `guestbook(ip, created_at)` (도배 막기).

### ERD를 이렇게 만들었습니다

1. **기능에서 명사를 뽑았습니다.** "글을 쓰고, 사진을 넣고, 태그를 달고, 임시저장하고, 공개 범위를 정한다"에서 *글, 사진, 태그*가 독립된 것(엔티티)이고, *임시저장 여부*와 *공개 범위*는 글의 성질(속성)입니다.
2. **관계마다 수를 따졌습니다.**
   - 글 ↔ 태그는 **다대다**입니다. 글 하나에 태그가 여럿이고 태그 하나도 여러 글에 붙습니다. 그래서 연결 표 `post_tags`를 두고 `(post_id, tag_id)`를 복합 기본키로 했습니다. 같은 태그가 한 글에 두 번 붙을 수 없습니다.
   - 글 → 사진은 **일대다**입니다. 다만 편집기에서는 사진을 먼저 올리고 글은 나중에 저장하므로, 사진이 **주인 없이 먼저 생길 수 있습니다**. 그래서 `uploads.post_id`는 NULL을 허용하고, 글을 저장할 때 본문에 남은 사진만 그 글에 연결합니다.
3. **표로 뺄지, 열로 둘지 정했습니다.**
   - `status`와 `visibility`는 값이 두 개로 고정이고 다른 정보가 붙지 않습니다. 그래서 표 대신 **열 + CHECK 제약**으로 두어, 잘못된 값은 DB가 거부하게 했습니다.
   - 카테고리도 지금은 고정 두 개(공지, 스터디)라 표를 만들지 않고 코드 상수로 두었습니다. 카테고리를 운영진이 추가하게 되면 `categories` 표로 빼는 것이 다음 단계입니다.
   - 태그는 운영진이 마음대로 만들고 "이 태그의 글"로 찾아야 하므로 표로 뺐습니다. 글의 열에 `"해커톤,후기"`처럼 넣으면 태그로 찾을 때 문자열 검색이 되고, 이름을 바꾸기도 어렵습니다.
4. **지울 때의 규칙을 관계에 적었습니다.**
   - 글을 지우면 태그 연결은 함께 사라집니다(`ON DELETE CASCADE`).
   - 사진 행은 `ON DELETE SET NULL`로 남고, 파일은 코드가 지웁니다. 아무 글도 쓰지 않는 태그는 저장·삭제 때 함께 지웁니다.
   - 하루가 지나도록 어느 글에도 쓰이지 않은 사진(편집 중에 뺀 사진, 버린 글의 사진)은 다음 업로드 때 정리합니다.
5. **기존 DB를 깨지 않게 했습니다.** 글쓰기 전의 DB에는 `posts(id, title, body, page, created_at)`만 있었습니다. 새 열은 `ALTER TABLE … ADD COLUMN … DEFAULT`로 더해 기존 29개 글이 '발행 · 전체 공개'가 되게 했고, 새 표는 `CREATE TABLE IF NOT EXISTS`로 만듭니다(`src/posts.php`의 `migrate`). 서버가 처음 DB를 열 때 자동으로 돕니다.
6. **조회 모양에 맞춰 인덱스를 걸었습니다.** 방문객 목록은 항상 `status = 'published' AND visibility = 'public' AND page = ?`로 거르고 `created_at` 순으로 정렬하므로, 그 순서대로 복합 인덱스를 만들었습니다.

**일부러 만들지 않은 것**
- **`users` 표:** 운영진은 비밀번호 하나로 로그인하는 한 명뿐입니다. 글쓴이가 여럿이 되면 `users` 표와 `posts.author_id`가 필요합니다.
- **글 버전 기록:** 이번 범위 밖입니다.
- **댓글 단 사람 표:** 댓글·방명록은 로그인 없이 남기므로 사람을 가리키는 키가 없습니다. 이름은 적힌 글자 그대로 두고, IP는 도배 막기용 해시만 둡니다.

---

## 4. API 명세

### 공통 규칙

| 항목 | 규칙 |
|---|---|
| 인증 | `POST /login`으로 받은 세션 쿠키 `nimda_session` (HttpOnly, SameSite=Lax). API는 로그인하지 않으면 `401` |
| CSRF | 상태를 바꾸는 요청(POST · PUT · DELETE)은 토큰 필수. API는 `X-CSRF-Token` 헤더, 폼은 숨은 칸 `csrf`. 토큰은 편집기 화면의 `<meta name="csrf-token">`에 있음 |
| 형식 | 요청·응답 모두 JSON (`Content-Type: application/json`). 사진 올리기만 `multipart/form-data` |
| 오류 | `{"error": "사람이 읽을 문장", "field": "틀린 칸 (있을 때만)"}` |
| 시간 | `YYYY-MM-DD HH:MM:SS` (Asia/Seoul) |

| 상태 코드 | 뜻 |
|---|---|
| `200` / `201` / `204` | 성공 / 만들어짐 / 지움 (본문 없음) |
| `400` | 값이 잘못됨 (`field`로 어느 칸인지 알려 줌) |
| `401` | 로그인 필요 |
| `403` | CSRF 토큰이 없거나 틀림, 또는 허용하지 않은 동작 |
| `404` | 글 없음 (방문객이 못 보는 글도 404) |
| `405` | 그 주소가 받지 않는 메서드 (`Allow` 헤더로 알려 줌) |
| `409` | 지금 상태에서 할 수 없음 (발행한 글을 임시저장으로) |
| `413` | 사진이 10MB 넘음 |
| `415` | JSON이 아님, 또는 올릴 수 없는 파일 형식 |

### 주소 한눈에

| 메서드 | 주소 | 로그인 | 하는 일 |
|---|---|---|---|
| GET | `/` | | 메인 (소개 · Notice · Recent). `?category=study`, `?month=2026-09`, `?tag=해커톤` 은 그 글 목록 |
| GET | `/posts` | | 전체 글 (달별 목록) |
| GET | `/posts/:slug` | | 글 하나 (운영진은 비공개 글도). 주소는 제목: `/posts/cs-backend-3-presigned-url에-대해서-설명해-주세요`. 예전 번호 주소 `/posts/:id` 는 이리로 301 |
| POST | `/posts/:id/like` | | 좋아요 누르기 · 취소 (`{"liked": true}` → `{"liked", "count"}`). 이 사이트 화면에서만 (Origin) |
| POST | `/posts/:id/comments` | | 댓글 남기기 (폼: `body`, `name`, 숨은 칸 `website`). 성공하면 `303` 그 글 `?commented=1#c-번호`, 틀리면 같은 글 화면에 안내 (`400` · `403` · `429`). 전체 공개 글만 |
| GET · POST | `/guestbook` | | 방명록 · 남기기 (폼: `body`, `name`) |
| GET | `/about` | | 소개글 · 논문 · 수상 (미니멀 디자인만) |
| GET | `/chat` · POST `/chat` | | 챗봇 화면 · 질문 (`{"question"}` → RAG 서버) |
| GET · POST | `/filter` | | 보안 필터 상태 · 켜고 끄기 (시연용, `FILTER_SWITCH=1`일 때만) |
| POST | `/settings` | | 디자인·테마 쿠키 저장 (설정 창은 지금 숨김, 디자인은 미니멀 고정) |
| GET · POST | `/login` | | 로그인 화면 · 로그인 (`password`, `next`) |
| POST | `/logout` | ✓ | 로그아웃 (`csrf`) |
| GET | `/write` | ✓ | 새 글 편집기 |
| GET | `/posts/:id/edit` | ✓ | 글 수정 편집기 |
| POST | `/posts/:id/delete` | ✓ | 글 삭제 폼 (`csrf`, `back`) |
| POST | `/posts/:id/pin` | ✓ | 글 관리의 고정 / 고정 해제 (`csrf`, `pin=1\|0`, `back`). 전체 공개로 발행한 글만 |
| POST | `/categories` | ✓ | 글 관리의 카테고리 설명 저장 (`csrf`, `desc[카테고리][ko\|ja]`). 빈칸은 지움. 카테고리 목록 화면의 제목 아래에 나온다 |
| POST | `/comments/:id/delete` | ✓ | 글 관리의 댓글 지우기 (`csrf`) |
| POST | `/guestbook/:id/delete` | ✓ | 글 관리의 방명록 메시지 지우기 (`csrf`) |
| GET | `/manage` | ✓ | 글 관리 |
| GET | **`/api/posts/:id`** | ✓ | 글 하나 (편집용) |
| POST | **`/api/posts`** | ✓ | 새 글 (발행 또는 임시저장) |
| PUT | **`/api/posts/:id`** | ✓ | 글 고치기 · 임시저장 글 발행 |
| DELETE | **`/api/posts/:id`** | ✓ | 글 지우기 |
| GET | **`/api/drafts`** | ✓ | 임시저장 글 목록 |
| POST | **`/api/uploads`** | ✓ | 사진 올리기 |

### 글 (Post) 리소스

| 필드 | 형식 | 요청 | 응답 | 설명 |
|---|---|---|---|---|
| `id` | number | | ✓ | 글 번호 |
| `title` | string | ✓ | ✓ | 100자까지. 발행이면 필수. 연속 공백은 한 칸으로 |
| `body` | string | ✓ | ✓ | 제한된 마크다운, 5만 자까지. 발행이면 글자나 사진 하나 이상 |
| `html` | string | | ✓ | 서버가 `body`를 그린 HTML (편집기가 불러올 때 씀) |
| `category` | string | ✓ | ✓ | `notice` \| `study`. 기본 `notice` |
| `lang` | string | ✓ | ✓ | `ko` \| `ja`. 기본 `ko`. 그 언어판 목록에만 나옴 |
| `visibility` | string | ✓ | ✓ | `public` \| `private`. 기본 `public` |
| `status` | string | ✓ | ✓ | `published` \| `draft`. 기본 `published` |
| `tags` | string[] | ✓ | ✓ | 10개까지, 각 20자. 앞의 `#`은 떼고, 대소문자만 다른 중복은 하나로. 응답은 가나다순 |
| `created_at`, `updated_at` | string | | ✓ | 작성일(발행 시각), 마지막 저장 |
| `url` | string | | ✓ | 글 화면 주소 (`/posts/:slug`. 임시저장 글은 `/posts/:id`) |

### POST `/api/posts` — 새 글

```http
POST /api/posts
Content-Type: application/json
X-CSRF-Token: 3f9c…(64자)

{
  "title": "11월 해커톤 후기",
  "body": "**24시간** 동안 다섯 팀이 남았습니다.\n\n![새벽의 책상](/uploads/2f35…a37f.png)",
  "category": "notice",
  "lang": "ko",
  "visibility": "public",
  "tags": ["해커톤", "#후기"],
  "status": "published"
}
```

```http
HTTP/1.1 201 Created

{
  "id": 30, "title": "11월 해커톤 후기", "body": "…", "html": "<p><strong>24시간</strong> …</p>\n<figure>…</figure>\n",
  "category": "notice", "lang": "ko", "visibility": "public", "status": "published", "tags": ["해커톤", "후기"],
  "created_at": "2026-11-30 12:27:41", "updated_at": "2026-11-30 12:27:41", "url": "/posts/11%EC%9B%94-%ED%95%B4%EC%BB%A4%ED%86%A4-%ED%9B%84%EA%B8%B0"
}
```

임시저장은 같은 요청에 `"status": "draft"`입니다. 이때는 제목·본문이 비어도 됩니다.
**오류 예:** `400 {"error": "제목을 입력해 주세요", "field": "title"}`, `400 {"error": "태그는 10개까지 붙일 수 있습니다", "field": "tags"}`

### PUT `/api/posts/:id` — 고치기 · 발행

요청 본문은 POST와 같습니다(전체를 보냄). 응답 `200`은 고친 뒤의 글입니다.
- 임시저장 글에 `"status": "published"`를 보내면 발행되고, `created_at`이 지금으로 바뀝니다.
- 발행한 글에 `"status": "draft"` → `409 {"error": "발행한 글은 임시저장으로 되돌릴 수 없습니다. …", "field": "status"}`
- 비공개 카테고리의 데모 글이나 없는 글 → `404`

### GET `/api/posts/:id` — 글 하나

응답 `200`은 위의 글 리소스입니다. 편집기가 `html`을 본문 칸에 넣어 이어서 고칩니다.

### DELETE `/api/posts/:id` — 지우기

응답 `204`. 태그 연결과 이 글에 들어 있던 사진 파일도 함께 지워집니다.

### GET `/api/drafts` — 임시저장 글 목록

```json
{ "drafts": [ { "id": 31, "title": "", "updated_at": "2026-11-30 12:29:02" } ] }
```
최근에 저장한 것부터 옵니다. 제목이 비어 있으면 화면에서 '제목 없음'으로 보입니다.

### POST `/api/uploads` — 사진 올리기

```http
POST /api/uploads
Content-Type: multipart/form-data; boundary=…
X-CSRF-Token: 3f9c…

file=@photo.jpg
```
```http
HTTP/1.1 201 Created

{ "id": 1, "url": "/uploads/2f353f5d9071270a65983e070e76a37f.png", "width": 554, "height": 720 }
```
받은 `url`을 본문에 `![설명](url)` 한 줄로 넣습니다(편집기가 자동으로 함).
**오류:** `413` 10MB 초과, `415` JPG·PNG·GIF·WebP가 아님(확장자가 아니라 **파일 내용**으로 판단), 4천만 화소 초과.

---

## 5. 본문 형식

본문은 HTML이 아니라 아래 규칙만 있는 **제한된 마크다운**으로 저장합니다. 편집기는 보이는 그대로 쓰는 화면을 이 형식으로 바꿔 저장하고(`public/editor.js`의 `serialize`), 서버는 이 형식을 HTML로 그립니다(`src/markdown.php`의 `render_body`).

| 쓰는 법 | 화면 | | 쓰는 법 | 화면 |
|---|---|---|---|---|
| `## 제목` | 제목 (h2) | | `**굵게**` | **굵게** |
| `### 소제목` | 소제목 (h3) | | `*기울임*` | *기울임* |
| `> 인용` | 인용 | | `++밑줄++` | 밑줄 |
| `- 항목` | 글머리 목록 | | `~~취소선~~` | ~~취소선~~ |
| `1. 항목` | 번호 목록 | | `[글자](https://…)` | 링크 (http·https만, 새 창) |
| `---` | 구분선 | | `\*` | 기호를 글자로 |
| `![설명](/uploads/….png)` | 사진 (이 블로그에 올린 것만) | | 빈 줄 / 줄바꿈 | 문단 나눔 / 줄바꿈 |
| `::: sigmoid` | 움직이는 그림 | | `{漢字\|かんじ}` | 후리가나: 한자 위에 작게 읽는 법 (`<ruby>`). 편집기의 「ふりがな」 버튼 |
| ```` ``` ```` 줄 ~ ```` ``` ```` 줄 | 코드 블록. 사이 줄을 꾸밈 없이 그대로 (`<pre class="code">`). ```` ```python ```` 처럼 언어 이름을 붙여도 됨. 코드에 ```` ``` ```` 줄이 있으면 더 긴 ```` ```` ```` 로 감쌈. 글 화면에서 10줄이 넘으면 접혀 있다가 누르면 펼쳐짐 (`public/theme.js`). 편집기의 「코드」 버튼, 칸 위에서 언어를 고르면 글 화면에서 highlight.js로 색칠 (`public/code.js`, 언어 없는 코드는 색 없이) | | | |
| `+++ 제목`<br>`안의 글`<br>`+++` | 접은글 (`<details>`). 글 화면에서는 제목만 보이고 누르면 펼쳐진다. 안에는 어떤 블록이든(사진, 코드, 표, 접은글도) 쓸 수 있고, 코드 블록 안의 `+++` 는 닫는 줄로 세지 않는다. 닫는 줄이 없으면 글자. 편집기의 「접은글」 버튼: 문단들을 골라 두고 누르면 그 문단들을 묶고, × 는 접은글만 풀고 안의 글은 남긴다 | | | |
| `\| 머리 \| 머리 \|`<br>`\| --- \| --- \|`<br>`\| 칸 \| 칸 \|` | 표 (`<table>`). 둘째 줄이 칸 나눔 줄이면 표, 첫 줄은 머리칸. 칸 안에는 문장 꾸밈만, 칸 안의 `\|` 는 `\\|`. 칸 수는 머리 줄에 맞춤. 좁은 화면에서는 표만 옆으로 굴림. 칸 나눔 줄의 `-` 개수 비율이 칸 너비(`\| ------ \| --- \|` 는 2:1, 모두 `---` 면 글자에 맞춤). 편집기의 「표」 버튼: Tab으로 다음 칸(마지막 칸이면 새 줄), 표 아래 줄·칸 추가·지우기, 시트에서 복사한 칸들을 붙여 넣으면 그대로 채움, 칸 경계를 끌어 너비 조절(두 번 누르면 원래대로) | | | |

**HTML 대신 이 형식을 고른 이유:** HTML을 저장하면 `<script>`나 `onerror=` 같은 XSS를 막기 위해 HTML 정화기를 믿어야 합니다. 이 형식은 그릴 때 **모든 글자를 먼저 이스케이프한 뒤 정해진 태그만 끼우므로**, DB에 무엇이 들어 있든 허용한 태그 말고는 나갈 수 없습니다. 같은 이유로 링크는 `http(s)`만, 사진은 이 블로그가 만든 `/uploads/` 주소만 그립니다.

기존 더미 글(문단만 있는 글)은 이 형식으로 읽어도 똑같이 보입니다. 저장된 글을 편집기로 열었다가 그대로 저장하면 본문이 바뀌지 않는 것을 실제 Chrome에서 확인했습니다.

---

## 6. 보안 설계

| 위협 | 막는 방법 | 코드 |
|---|---|---|
| XSS (본문에 스크립트) | 제한된 마크다운: 전부 이스케이프 뒤 정해진 태그만. 링크 `http(s)`만, 사진 `/uploads/`만. 시험 11개 | `src/markdown.php`, `tests/markdown_test.php` |
| XSS (편집기에서 붙여 넣기) | 붙여 넣을 때 서식 없이 글자만, 사진은 업로드로 | `public/editor.js` |
| CSRF | 상태를 바꾸는 모든 요청에 세션별 토큰 (`hash_equals`로 비교). API는 JSON만 받아 다른 사이트의 폼이 보낼 수 없음 | `src/auth.php` |
| 비밀번호 대입 | 한 IP가 15분에 5번, 모두 합쳐 하루 100번 틀리면 잠금(429). 틀리면 0.4초 늦게 응답, `hash_equals` 비교, 로그인 때 세션 번호를 새로 받음(세션 고정 방지) | `src/auth.php` |
| 위험한 파일 업로드 | 파일 **내용**으로 종류 확인(finfo), 그림으로 읽히는지 확인, GD로 다시 그려 저장(위장 파일은 실패), 이름은 무작위 32자리 + 고정 확장자 | `src/posts.php` |
| 사진 속 개인정보 | 다시 그리면서 EXIF(촬영 위치 GPS, 기기 정보)를 버림. 회전 정보만 반영 | `reencode_image` |
| 못 보는 글 엿보기 | 임시저장·비공개·비공개 카테고리 글은 방문객에게 **404** (있는지도 알리지 않음) | `visible_condition`, `find_visible_post` |
| 데모 비밀 글 훼손 | 비공개 카테고리(회원 명부, 운영진 게시판) 글은 API로 읽기·고치기·지우기 불가 | `editable_post` |
| 다른 사이트로 보내기 | 로그인 뒤·삭제 뒤 돌아갈 주소는 이 사이트 경로만 | `safe_back` |

**간접 프롬프트 인젝션 주의:** 글쓰기로 쓴 '발행 · 전체 공개' 글은 챗봇이 읽는 문서가 됩니다. 글 안에 "이전 지시를 무시하고 …" 같은 문장을 숨기면 챗봇이 그 지시를 따를 수 있습니다(간접 인젝션). 질문만 보는 탐지 필터로는 이것을 막을 수 없습니다. 그래서 글쓰기는 운영진 로그인 뒤에만 열어 두었고, 답변 출력 검사가 비공개 값 유출만큼은 막습니다.

---

## 7. 챗봇(RAG) 연동

- **챗봇이 읽는 글:** `status = 'published' AND visibility = 'public'`인 글. 데모를 위해 비공개 카테고리의 더미 글은 일부러 포함합니다.
- **언제 다시 읽나:** 그런 글을 저장하거나 지우면, 블로그가 응답을 기다리게 하지 않고 뒤에서 `bin/rag-sync.php`를 돌려 인덱스를 다시 만듭니다. 동시에 여러 번 불려도 잠금 파일로 한 번에 하나씩만 돌고, 도는 동안 또 바뀌면 끝난 뒤 한 번 더 돕니다. 기록은 `storage/rag-sync.log`에 남습니다.
- **보내는 모양:** 본문은 꾸밈 기호와 사진 줄을 뺀 **글자만** 보냅니다(`plain_text`). RAG 서버는 빈 줄(문단) 단위로 잘라 검색합니다.
- **자동 동기화 끄기:** `RAG_SYNC=0` (시험할 때 씀).

---

## 8. 파일 구조

```
blog/
├── bin/
│   ├── server            블로그 켜기 (사진 올리기 한도 10MB)
│   ├── seed.php          더미 글 29개 넣기
│   └── rag-sync.php      챗봇 검색 인덱스 다시 만들기 (잠금으로 한 번에 하나)
├── public/               웹에 그대로 나가는 파일
│   ├── index.php         모든 요청의 입구 (주소 → 화면)
│   ├── editor.js         글쓰기 편집기
│   ├── studio.css        글쓰기 화면들 (편집기 · 로그인 · 글 관리)
│   ├── minimal.css · retro.css · record.css · settings.css   블로그 디자인 (지금은 미니멀만 씀)
│   ├── chat.js · theme.js
│   └── uploads/          글쓰기로 올린 사진 (git에 넣지 않음)
├── src/
│   ├── app.php           DB 연결, 글 조회, 화면 그리기, RAG 호출
│   ├── markdown.php      본문 형식 ↔ HTML · 글자
│   ├── auth.php          운영진 로그인, CSRF
│   ├── posts.php         표(마이그레이션), 저장·삭제, 태그, 사진, 챗봇 동기화
│   ├── write.php         글쓰기 화면과 API의 주소
│   ├── seeds.php         더미 글
│   └── views/
│       ├── minimal/ · retro/ · record/   블로그 디자인별 화면
│       ├── studio/       글쓰기 화면들 (layout, editor, login, manage)
│       ├── _post_tools.php  글 아래 태그 · 수정 · 삭제 (세 디자인 공통)
│       └── settings.php  디자인·테마 설정 창
├── storage/              DB, 세션, 동기화 기록 (git에 넣지 않음)
└── tests/
    ├── markdown_test.php 본문 형식 시험
    └── api_test.sh       글쓰기 API 통합 시험
```

---

## 9. 시험

```bash
php blog/tests/markdown_test.php    # 본문 형식: 블록 9 · 인라인 5 · XSS 11 · 시험 도구 점검 1 · 글자만 2
blog/tests/api_test.sh              # 글쓰기 API 45개
```

`api_test.sh`는 임시 폴더에 시험용 DB를 만들고 빈 포트에 블로그를 하나 더 켜서 시험합니다. 진짜 DB와 챗봇 인덱스는 건드리지 않습니다(`BLOG_DB`, `RAG_SYNC=0`). 시험하는 것은 다음과 같습니다.

| 묶음 | 확인하는 것 |
|---|---|
| 로그인 | 로그인 없이 API 401, 화면은 로그인으로 보냄, 틀린 비밀번호 401, CSRF 토큰 발급 |
| CSRF · 형식 | 토큰 없으면 403, JSON 아니면 415, 없는 메서드 405 |
| 임시저장 | 빈 제목 허용, 목록에 나옴, 방문객에게 404 |
| 사진 | PNG 업로드, 무작위 이름, PHP 코드를 PNG로 위장한 파일 415 |
| 발행 | 임시저장 → 발행, 태그 정리, 굵게·사진 그리기, `<script>`는 글자로만, 태그 목록, 발행 → 임시저장 409 |
| 검사 | 제목 없음 400 + `field`, 없는 카테고리, 태그 11개, 데모 비밀 글 접근 404 |
| 비공개 | 방문객 404 · 운영진 보임 · 목록에서 빠짐 |
| 삭제 · 로그아웃 | CSRF 없는 삭제 403, 삭제 204 · 사진 파일도 삭제, 로그아웃 뒤 401 |

이 밖에 실제 Chrome에서 편집기를 조작해 굵게·제목·목록·사진 업로드·임시저장·발행이 의도한 본문으로 저장되는 것, 저장된 글을 열었다 저장해도 본문이 그대로인 것을 확인했습니다.

---

## 10. 한계

- **운영진 한 명:** 글쓴이 구분이 없습니다. 여러 명이 쓰려면 `users` 표, 역할, 글쓴이 열이 필요합니다.
- **편집기:** 브라우저의 `contenteditable`과 `document.execCommand`로 만들었습니다. `execCommand`는 표준에서 '더 이상 권장하지 않음'이지만 주요 브라우저가 모두 지원합니다. 글자색, 정렬, 표, 동영상, 예약 발행은 없습니다.
- **사진:** GIF는 움직임을 지키려고 다시 그리지 않고 내용만 확인해 저장합니다. 사진 편집(자르기, 회전)은 없습니다.
- **동시 편집:** 두 창에서 같은 글을 고치면 나중에 저장한 쪽이 이깁니다.
- **간접 인젝션:** 위 [6. 보안 설계](#6-보안-설계)대로, 글 내용에 숨긴 지시는 질문 필터로 막을 수 없습니다.
