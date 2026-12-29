#!/usr/bin/env bash
# 글쓰기 API 통합 시험. 실행: blog/tests/api_test.sh
# 따로 만든 시험용 DB(임시 폴더)와 빈 포트로 블로그를 하나 더 켜서 시험하고 끈다. 진짜 블로그 DB와 챗봇 인덱스는 건드리지 않는다.
# 필요: php, curl, python3

set -uo pipefail
cd "$(dirname "$0")/.."

PORT=${TEST_PORT:-3990}
B="http://127.0.0.1:$PORT"
TMP=$(mktemp -d)
JAR="$TMP/cookies"
export BLOG_DB="$TMP/test.sqlite3" RAG_SYNC=0 BLOG_ADMIN_PASSWORD=test-password GA_ID=G-TEST
php bin/seed.php >/dev/null
php -d upload_max_filesize=10M -d post_max_size=12M -S "127.0.0.1:$PORT" -t public public/index.php >"$TMP/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
for _ in $(seq 30); do curl -sf -o /dev/null "$B/up" && break; sleep 0.2; done

PASS=0
FAIL=0
check() { # check <이름> <기대> <실제>
  if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); echo "  ok   $1"; else FAIL=$((FAIL + 1)); echo "  FAIL $1 (기대 $2, 실제 $3)"; fi
}
status() { curl -s -o "$TMP/body" -w '%{http_code}' "$@"; }
json() { python3 -c "import json,sys; d=json.load(open('$TMP/body')); print($1)"; }
api() { # api <메서드> <주소> [JSON]
  if [ $# -ge 3 ]; then status -b "$JAR" -X "$1" "$B$2" -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' --data "$3"
  else status -b "$JAR" -X "$1" "$B$2" -H "X-CSRF-Token: $CSRF"; fi
}
contains() { grep -q -- "$1" "$TMP/body" && echo yes || echo no; }

echo "로그인"
check "로그인 없이 API → 401" 401 "$(status "$B/api/drafts")"
check "로그인 없이 글쓰기 화면 → 로그인으로 보냄" 303 "$(status "$B/write")"
check "틀린 비밀번호 → 401" 401 "$(status -c "$JAR" -d password=wrong "$B/login")"
check "맞는 비밀번호 → 303" 303 "$(status -c "$JAR" -b "$JAR" -d password=test-password "$B/login")"
check "글쓰기 화면 열림" 200 "$(status -b "$JAR" "$B/write")"
CSRF=$(python3 -c "import re; print(re.search(r'name=\"csrf-token\" content=\"([0-9a-f]+)\"', open('$TMP/body').read()).group(1))")
check "CSRF 토큰 64자" 64 "${#CSRF}"

echo "방문 통계"
status "$B/" >/dev/null
check "방문객 화면에 통계 코드" yes "$(contains 'data-id="G-TEST"></script>')"
status -b "$JAR" "$B/" >/dev/null
check "운영진 화면은 세지 않는 표시" yes "$(contains 'data-id="G-TEST" data-own></script>')"
status -b "$JAR" "$B/manage" >/dev/null
check "글 관리 화면에는 없음" no "$(contains 'analytics.js')"

echo "CSRF · 형식"
check "CSRF 토큰 없이 → 403" 403 "$(status -b "$JAR" -X POST "$B/api/posts" -H 'Content-Type: application/json' --data '{}')"
check "폼 형식으로 보내면 → 415" 415 "$(status -b "$JAR" -X POST "$B/api/posts" -H "X-CSRF-Token: $CSRF" -d 'title=x')"
check "없는 메서드 → 405" 405 "$(api PATCH /api/posts/1 '{}')"

echo "임시저장"
check "제목 없이 임시저장 → 201" 201 "$(api POST /api/posts '{"title":"","body":"쓰다 만 글","status":"draft"}')"
DRAFT=$(json "d['id']")
check "임시저장 상태" draft "$(json "d['status']")"
api GET /api/drafts >/dev/null
check "임시저장 목록에 있음" True "$(json "any(x['id']==$DRAFT for x in d['drafts'])")"
check "방문객에게 임시저장 글은 404" 404 "$(status "$B/posts/$DRAFT")"

echo "사진"
php -r '$i=imagecreatetruecolor(40,30); imagefill($i,0,0,imagecolorallocate($i,200,180,150)); imagepng($i,$argv[1]);' "$TMP/photo.png"
check "PNG 올리기 → 201" 201 "$(status -b "$JAR" -H "X-CSRF-Token: $CSRF" -F "file=@$TMP/photo.png" "$B/api/uploads")"
PHOTO=$(json "d['url']")
check "저장 이름은 무작위 32자리" yes "$(echo "$PHOTO" | grep -Eq '^/uploads/[0-9a-f]{32}\.png$' && echo yes || echo no)"
check "올린 사진이 열림" 200 "$(status "$B$PHOTO")"
printf '<?php echo "hi";' > "$TMP/fake.png"
check "그림인 척한 파일 → 415" 415 "$(status -b "$JAR" -H "X-CSRF-Token: $CSRF" -F "file=@$TMP/fake.png;type=image/png" "$B/api/uploads")"

echo "발행"
BODY=$(python3 -c "import json; print(json.dumps({'title':'시험 글','body':'## 소제목\n\n**굵게** 쓴 문장\n\n![](${PHOTO})\n\n<script>alert(1)</script>','category':'study','visibility':'public','tags':['#시험태그','시험태그','둘째'],'status':'published'}))")
check "임시저장 글 발행 → 200" 200 "$(api PUT "/api/posts/$DRAFT" "$BODY")"
check "발행 상태" published "$(json "d['status']")"
check "태그 중복·# 정리" "['둘째', '시험태그']" "$(json "d['tags']")"
URL=$(json "d['url']")
check "글 주소는 제목" /posts/%EC%8B%9C%ED%97%98-%EA%B8%80 "$URL"
check "예전 번호 주소 → 301" 301 "$(status "$B/posts/$DRAFT")"
check "301은 제목 주소로" "$B$URL" "$(curl -s -o /dev/null -w '%{redirect_url}' "$B/posts/$DRAFT")"
check "방문객이 글을 봄" 200 "$(status "$B$URL")"
check "굵게가 그려짐" yes "$(contains '<strong>굵게</strong>')"
check "사진이 그려짐" yes "$(contains "<img src=\"$PHOTO\"")"
check "<script>는 글자로만 나옴" yes "$(contains '&lt;script&gt;alert(1)&lt;/script&gt;')"
check "태그 링크" yes "$(contains '/?tag=%EC%8B%9C%ED%97%98%ED%83%9C%EA%B7%B8')"
check "태그로 글 목록" 200 "$(status "$B/?tag=%EC%8B%9C%ED%97%98%ED%83%9C%EA%B7%B8")"
check "태그 목록에 이 글" yes "$(contains '시험 글')"
check "제목이 같은 글 → 201" 201 "$(api POST /api/posts '{"title":"시험 글!","body":"둘째"}')"
SAME=$(json "d['id']")
check "주소 뒤에 -2" /posts/%EC%8B%9C%ED%97%98-%EA%B8%80-2 "$(json "d['url']")"
check "제목을 고쳐도 주소는 그대로" /posts/%EC%8B%9C%ED%97%98-%EA%B8%80-2 "$(api PUT "/api/posts/$SAME" '{"title":"바꾼 제목","body":"둘째"}' >/dev/null; json "d['url']")"
check "숫자뿐인 제목" /posts/post-2026 "$(api POST /api/posts '{"title":"2026","body":"숫자"}' >/dev/null; json "d['url']")"
NUM=$(json "d['id']")
check "숫자 제목 글이 열림" 200 "$(status "$B/posts/post-2026")"
api DELETE "/api/posts/$SAME" >/dev/null; api DELETE "/api/posts/$NUM" >/dev/null
check "발행한 글을 임시저장으로 → 409" 409 "$(api PUT "/api/posts/$DRAFT" "$(echo "$BODY" | sed 's/"published"/"draft"/')")"

echo "목차"
check "소제목이 하나면 목차 없음" no "$(status "$B$URL" >/dev/null; contains 'class="toc"')"
check "소제목에 id" yes "$(contains '<h2 id="소제목">소제목</h2>')"
TOCBODY=$(python3 -c "import json; print(json.dumps({'title':'목차 시험','body':'## 첫째\n\n글\n\n### 작은 제목\n\n## 첫째\n\n+++ 접은글\n## 안쪽\n+++\n\n## <b>굵게</b>','category':'study','visibility':'public','status':'published'}))")
check "소제목 여러 개인 글 → 201" 201 "$(api POST /api/posts "$TOCBODY")"
TOC=$(json "d['id']")
TOCURL=$(json "d['url']")
status "$B$TOCURL" >/dev/null
check "목차가 나옴" yes "$(contains '<nav class="toc" aria-label="목차">')"
check "목차 링크" yes "$(contains '<li><a href="#첫째">첫째</a></li>')"
check "### 는 들여 씀" yes "$(contains '<li class="sub"><a href="#작은-제목">작은 제목</a></li>')"
check "같은 제목은 -2" yes "$(contains '<a href="#첫째-2">첫째</a>')"
check "접은글 안 제목은 목차에 없음" no "$(contains 'href="#안쪽"')"
check "목차 글자도 이스케이프" yes "$(contains '>&lt;b&gt;굵게&lt;/b&gt;</a>')"
check "일본어판은 目次" yes "$(status -b lang=ja "$B$TOCURL" >/dev/null; contains 'aria-label="目次"')"
api DELETE "/api/posts/$TOC" >/dev/null

echo "검사"
check "발행인데 제목 없음 → 400" 400 "$(api POST /api/posts '{"title":" ","body":"본문","status":"published"}')"
check "어느 칸이 틀렸는지" title "$(json "d.get('field')")"
check "없는 카테고리 → 400" 400 "$(api POST /api/posts '{"title":"t","body":"b","category":"cartel"}')"
check "태그 11개 → 400" 400 "$(api POST /api/posts "{\"title\":\"t\",\"body\":\"b\",\"tags\":[$(seq -s, 1 11)]}")"
check "비공개 카테고리 더미 글은 고칠 수 없음 → 404" 404 "$(api GET /api/posts/26)"

echo "고정 (글 관리 → 메인 Notice)"
notice_has() { status "$B/" >/dev/null; python3 -c "import sys; b=open('$TMP/body').read(); s=b.split('<h2>Notice</h2>')[1].split('</section>')[0]; print('yes' if sys.argv[1] in s else 'no')" "$1"; }
recent_has() { status "$B/" >/dev/null; python3 -c "import sys; b=open('$TMP/body').read(); s=b.split('<h2>Recent</h2>')[1].split('</section>')[0]; print('yes' if sys.argv[1] in s else 'no')" "$1"; }
check "처음엔 Notice에 없음" no "$(notice_has '시험 글')"
check "CSRF 없이 고정 → 403" 403 "$(status -b "$JAR" -d "pin=1" "$B/posts/$DRAFT/pin")"
check "고정 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF&pin=1" "$B/posts/$DRAFT/pin")"
check "고정한 글은 Notice에" yes "$(notice_has '시험 글')"
check "Recent에는 겹쳐 나오지 않음" no "$(recent_has '시험 글')"
check "글 관리에 고정 표시" yes "$(status -b "$JAR" "$B/manage" >/dev/null; contains 'm-tag-pinned')"
check "고정 해제 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF&pin=0" "$B/posts/$DRAFT/pin")"
check "해제하면 Notice에서 빠짐" no "$(notice_has '시험 글')"

echo "카테고리 설명"
desc_on() { status -b "lang=$2" "$B/?category=$1" >/dev/null; python3 -c "import re,sys; m=re.search(r'<p class=\"list-desc\">(.*?)</p>', open('$TMP/body').read()); print(m.group(1) if m else '')"; }
check "CSRF 없이 저장 → 403" 403 "$(status -b "$JAR" --data-urlencode "desc[ai][ko]=x" "$B/categories")"
check "로그인 없이 저장 → 403" 403 "$(status --data-urlencode "desc[ai][ko]=x" "$B/categories")"
check "처음엔 설명 없음" "" "$(desc_on ai ko)"
check "설명 저장 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF" --data-urlencode "desc[ai][ko]=AI로 일하는   방법
두 줄" --data-urlencode "desc[ai][ja]=AIで働く方法" --data-urlencode "desc[없는것][ko]=무시" "$B/categories")"
check "한국어판 목록에 설명 (한 줄로)" "AI로 일하는 방법 두 줄" "$(desc_on ai ko)"
check "일본어판에는 일본어 설명" "AIで働く方法" "$(desc_on ai ja)"
check "다른 카테고리에는 없음" "" "$(desc_on study ko)"
check "글 관리 칸에 저장한 값" yes "$(status -b "$JAR" "$B/manage" >/dev/null; contains 'value="AIで働く方法"')"
check "설명의 HTML은 글자로" "&lt;b&gt;굵게&lt;/b&gt;" "$(status -b "$JAR" -d "csrf=$CSRF" --data-urlencode "desc[ai][ko]=<b>굵게</b>" "$B/categories" >/dev/null; desc_on ai ko)"
check "200자 넘으면 저장 안 함" "&lt;b&gt;굵게&lt;/b&gt;" "$(status -b "$JAR" -d "csrf=$CSRF" --data-urlencode "desc[ai][ko]=$(printf '가%.0s' $(seq 201))" "$B/categories" >/dev/null; desc_on ai ko)"
check "비우면 설명이 빠짐" "" "$(status -b "$JAR" -d "csrf=$CSRF" --data-urlencode "desc[ai][ko]=" "$B/categories" >/dev/null; desc_on ai ko)"

echo "비공개 글"
check "비공개로 발행 → 201" 201 "$(api POST /api/posts '{"title":"비공개 시험","body":"운영진만","visibility":"private"}')"
PRIVATE=$(json "d['id']")
check "방문객에게 404" 404 "$(status "$B/posts/$PRIVATE")"
check "운영진에게는 보임" 200 "$(status -L -b "$JAR" "$B/posts/$PRIVATE")"
check "비공개 표시" yes "$(contains '비공개 글')"
check "목록에는 안 나옴" no "$(status "$B/" >/dev/null; contains '비공개 시험')"

echo "언어판 (한국어판·일본어판은 글이 따로)"
check "없는 언어 → 400" 400 "$(api POST /api/posts '{"title":"t","body":"b","lang":"en"}')"
check "일본어 글 발행 → 201" 201 "$(api POST /api/posts '{"title":"日本語の試験","body":"本文です","category":"infra","lang":"ja"}')"
JA=$(json "d['id']")
check "글의 언어" ja "$(json "d['lang']")"
check "한국어판 목록에는 안 나옴" no "$(status "$B/?category=study" >/dev/null; contains '日本語の試験')"
check "일본어판 목록에 나옴" yes "$(status -b 'lang=ja' "$B/?category=study" >/dev/null; contains '日本語の試験')"
check "일본어판 목록에 한국어 글은 없음" no "$(status -b 'lang=ja' "$B/" >/dev/null; contains '시험 글')"
check "한국어판에서 주소로 바로 열면 보임" 200 "$(status -L "$B/posts/$JA")"
check "그 글은 일본어로 표시" yes "$(contains '<article lang="ja"')"
check "API로 삭제 → 204" 204 "$(api DELETE "/api/posts/$JA")"

echo "좋아요"
like() { # like <글 번호> <JSON> [쿠키 파일]  이 사이트 화면에서 누른 것처럼 (Origin)
  local jar=${3:-$TMP/like0}
  status -b "$jar" -c "$jar" -X POST "$B/posts/$1/like" -H "Origin: $B" -H 'Content-Type: application/json' --data "$2"
}
status "$B$URL" >/dev/null
check "글 화면에 하트" yes "$(contains 'class="like" data-post="'"$DRAFT"'"')"
check "처음엔 0" yes "$(contains 'like-count">0<')"
check "Origin 없이 → 403" 403 "$(status -X POST "$B/posts/$DRAFT/like" -H 'Content-Type: application/json' --data '{"liked":true}')"
check "다른 사이트에서 → 403" 403 "$(status -X POST "$B/posts/$DRAFT/like" -H 'Origin: https://evil.example' -H 'Content-Type: application/json' --data '{"liked":true}')"
check "폼으로 보내면 → 415" 415 "$(status -X POST "$B/posts/$DRAFT/like" -H "Origin: $B" -d 'liked=true')"
check "liked 없이 → 400" 400 "$(like "$DRAFT" '{"liked":"yes"}')"
check "누르기 → 200" 200 "$(like "$DRAFT" '{"liked":true}' "$TMP/like1")"
check "수 1" 1 "$(json "d['count']")"
check "쿠키를 받음" yes "$(grep -q liker "$TMP/like1" && echo yes || echo no)"
check "한 번 더 눌러도 1" 1 "$(like "$DRAFT" '{"liked":true}' "$TMP/like1" >/dev/null; json "d['count']")"
check "누른 브라우저는 채워진 하트" yes "$(status -b "$TMP/like1" "$B$URL" >/dev/null; contains 'class="like liked"')"
check "다른 방문객은 빈 하트, 수 1" yes "$(status "$B$URL" >/dev/null; contains 'aria-pressed="false" aria-label="좋아요">')"
check "다른 브라우저가 누르면 2" 2 "$(like "$DRAFT" '{"liked":true}' "$TMP/like2" >/dev/null; json "d['count']")"
check "취소 → 1" 1 "$(like "$DRAFT" '{"liked":false}' "$TMP/like1" >/dev/null; json "d['count']")"
check "취소한 상태" False "$(json "d['liked']")"
check "쿠키 없이 취소해도 그대로" 1 "$(like "$DRAFT" '{"liked":false}' "$TMP/like9" >/dev/null; json "d['count']")"
for n in 3 4 5 6; do like "$DRAFT" '{"liked":true}' "$TMP/like$n" >/dev/null; done
check "같은 IP는 한 글에 5번까지" 5 "$(json "d['count']")"
check "6번째 → 429" 429 "$(like "$DRAFT" '{"liked":true}' "$TMP/like7")"
check "비공개 글 → 404" 404 "$(like "$PRIVATE" '{"liked":true}' "$TMP/like1")"
check "없는 글 → 404" 404 "$(like 999999 '{"liked":true}' "$TMP/like1")"
check "비공개 글 화면에는 하트 없음" no "$(status -L -b "$JAR" "$B/posts/$PRIVATE" >/dev/null; contains 'class="like')"

echo "방명록"
gb() { status -X POST "$B/guestbook" -H "Origin: $B" "$@"; } # gb --data-urlencode body=… [--data-urlencode name=…]
check "방명록 화면" 200 "$(status "$B/guestbook")"
check "처음엔 비어 있음" yes "$(contains '아직 남긴 말이 없어요')"
check "메인에 방명록 링크" yes "$(status "$B/" >/dev/null; contains 'href="/guestbook"')"
check "Origin 없이 → 403" 403 "$(status -X POST "$B/guestbook" --data-urlencode 'body=안녕')"
check "빈 말 → 400" 400 "$(gb --data-urlencode 'body=   ')"
check "안내가 나옴" yes "$(contains '남길 말을 적어 주세요.')"
check "500자 넘으면 → 400" 400 "$(gb --data-urlencode "body=$(printf '가%.0s' $(seq 501))")"
check "적던 글은 그대로" yes "$(contains '가가가가가')"
check "이름 20자 넘으면 → 400" 400 "$(gb --data-urlencode 'body=안녕' --data-urlencode 'name=123456789012345678901')"
check "숨은 칸을 채우면(봇) → 남긴 척 303" 303 "$(gb --data-urlencode 'body=광고' --data-urlencode 'website=http://spam.example')"
check "봇의 글은 저장 안 됨" no "$(status "$B/guestbook" >/dev/null; contains '광고')"
check "익명으로 남기기 → 303" 303 "$(gb --data-urlencode 'body=잘 보고 갑니다')"
check "목록으로 돌아감" "$B/guestbook?sent=1" "$(curl -s -o /dev/null -w '%{redirect_url}' -X POST "$B/guestbook" -H "Origin: $B" --data-urlencode 'body=두 번째
둘째 줄' --data-urlencode 'name=도일 친구')"
status "$B/guestbook?sent=1" >/dev/null
check "남긴 말이 보임" yes "$(contains '잘 보고 갑니다')"
check "이름이 없으면 익명" yes "$(contains '익명 · ')"
check "이름이 보임" yes "$(contains '도일 친구 · ')"
check "줄바꿈이 남음" yes "$(contains '두 번째<br />')"
check "고마워요 안내" yes "$(contains '남겼어요. 고마워요!')"
check "메시지 수" yes "$(contains '메시지 2개')"
check "<script>는 글자로만 → 303" 303 "$(gb --data-urlencode 'body=<script>alert(1)</script>' --data-urlencode 'name=<b>x</b>')"
check "본문의 <script>" yes "$(status "$B/guestbook" >/dev/null; contains '&lt;script&gt;alert(1)&lt;/script&gt;')"
check "이름의 태그" yes "$(contains '&lt;b&gt;x&lt;/b&gt;')"
check "10분에 3개 넘으면 → 429" 429 "$(gb --data-urlencode 'body=네 번째')"
check "일본어판" yes "$(status -b 'lang=ja' "$B/guestbook" >/dev/null; contains '匿名 · ')"
check "글 관리에 방명록" yes "$(status -b "$JAR" "$B/manage" >/dev/null; contains 'id="guestbook"')"
GB=$(python3 -c "import sqlite3; print(sqlite3.connect('$BLOG_DB').execute(\"SELECT id FROM guestbook WHERE body = '잘 보고 갑니다'\").fetchone()[0])")
check "CSRF 없이 지우기 → 403" 403 "$(status -b "$JAR" -X POST "$B/guestbook/$GB/delete")"
check "지우기 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF" "$B/guestbook/$GB/delete")"
check "지운 메시지는 안 보임" no "$(status "$B/guestbook" >/dev/null; contains '잘 보고 갑니다')"
check "운영진이 아니면 지우기 → 403" 403 "$(status -d "csrf=$CSRF" "$B/guestbook/$GB/delete")"

echo "댓글"
cm() { status -X POST "$B/posts/$1/comments" -H "Origin: $B" "${@:2}"; } # cm <글 번호> --data-urlencode body=… [--data-urlencode name=…]
status "$B$URL" >/dev/null
check "글 화면에 댓글 칸" yes "$(contains 'action="/posts/'"$DRAFT"'/comments#comments"')"
check "처음엔 수가 없음" yes "$(contains '<h2>Comments</h2>')"
check "Origin 없이 → 403" 403 "$(status -X POST "$B/posts/$DRAFT/comments" --data-urlencode 'body=안녕')"
check "다른 사이트에서 → 403" 403 "$(status -X POST "$B/posts/$DRAFT/comments" -H 'Origin: https://evil.example' --data-urlencode 'body=안녕')"
check "빈 댓글 → 400" 400 "$(cm "$DRAFT" --data-urlencode 'body=  ')"
check "글 화면에 안내" yes "$(contains '남길 말을 적어 주세요.')"
check "1000자 넘으면 → 400" 400 "$(cm "$DRAFT" --data-urlencode "body=$(printf '가%.0s' $(seq 1001))")"
check "적던 댓글은 그대로" yes "$(contains '가가가가가')"
check "이름 20자 넘으면 → 400" 400 "$(cm "$DRAFT" --data-urlencode 'body=안녕' --data-urlencode 'name=123456789012345678901')"
check "숨은 칸을 채우면(봇) → 남긴 척 303" 303 "$(cm "$DRAFT" --data-urlencode 'body=광고 댓글' --data-urlencode 'website=http://spam.example')"
check "봇의 댓글은 저장 안 됨" no "$(status "$B$URL" >/dev/null; contains '광고 댓글')"
check "익명으로 남기면 그 글의 댓글로" "$B$URL?commented=1#c-" "$(curl -s -o /dev/null -w '%{redirect_url}' -X POST "$B/posts/$DRAFT/comments" -H "Origin: $B" --data-urlencode 'body=좋은 글 감사합니다' | sed 's/[0-9]*$//')"
check "이름 적고 남기기 → 303" 303 "$(cm "$DRAFT" --data-urlencode 'body=질문 있어요
둘째 줄' --data-urlencode 'name=독자')"
status "$B$URL?commented=1" >/dev/null
check "댓글이 보임" yes "$(contains '좋은 글 감사합니다')"
check "이름이 없으면 익명" yes "$(contains '익명 · ')"
check "이름이 보임" yes "$(contains '독자 · ')"
check "줄바꿈이 남음" yes "$(contains '질문 있어요<br />')"
check "고마워요 안내" yes "$(contains '남겼어요. 고마워요!')"
check "댓글 수" yes "$(contains 'Comments <span>2</span>')"
check "먼저 남긴 것이 위" yes "$(python3 -c "s=open('$TMP/body').read(); print('yes' if s.index('좋은 글 감사합니다') < s.index('질문 있어요') else 'no')")"
check "<script>는 글자로만 → 303" 303 "$(cm "$DRAFT" --data-urlencode 'body=<script>alert(1)</script>' --data-urlencode 'name=<b>x</b>')"
check "본문의 <script>" yes "$(status "$B$URL" >/dev/null; contains '&lt;script&gt;alert(1)&lt;/script&gt;')"
check "이름의 태그" yes "$(contains '&lt;b&gt;x&lt;/b&gt;')"
for n in 4 5; do cm "$DRAFT" --data-urlencode "body=댓글 $n" >/dev/null; done
check "10분에 5개 넘으면 → 429" 429 "$(cm "$DRAFT" --data-urlencode 'body=여섯 번째')"
check "비공개 글 → 404" 404 "$(cm "$PRIVATE" --data-urlencode 'body=안녕')"
check "없는 글 → 404" 404 "$(cm 999999 --data-urlencode 'body=안녕')"
check "비공개 글 화면에는 댓글 칸 없음" no "$(status -L -b "$JAR" "$B/posts/$PRIVATE" >/dev/null; contains 'id="comments"')"
check "일본어판" yes "$(status -b 'lang=ja' "$B$URL" >/dev/null; contains '匿名 · ')"
check "글 관리에 댓글" yes "$(status -b "$JAR" "$B/manage" >/dev/null; contains 'id="comments"')"
check "어느 글의 댓글인지" yes "$(contains "href=\"$URL#c-")"
CM=$(python3 -c "import sqlite3; print(sqlite3.connect('$BLOG_DB').execute(\"SELECT id FROM comments WHERE body = '좋은 글 감사합니다'\").fetchone()[0])")
check "CSRF 없이 지우기 → 403" 403 "$(status -b "$JAR" -X POST "$B/comments/$CM/delete")"
check "운영진이 아니면 지우기 → 403" 403 "$(status -d "csrf=$CSRF" "$B/comments/$CM/delete")"
check "지우기 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF" "$B/comments/$CM/delete")"
check "지운 댓글은 안 보임" no "$(status "$B$URL" >/dev/null; contains '좋은 글 감사합니다')"
check "없는 댓글 지우기 → 안내" yes "$(status -L -b "$JAR" -d "csrf=$CSRF" "$B/comments/$CM/delete" >/dev/null; contains '댓글을 찾을 수 없습니다')"

echo "삭제"
check "CSRF 없이 삭제 폼 → 403" 403 "$(status -b "$JAR" -X POST "$B/posts/$PRIVATE/delete")"
check "API로 삭제 → 204" 204 "$(api DELETE "/api/posts/$DRAFT")"
check "지운 글 404" 404 "$(status "$B/posts/$DRAFT")"
check "지운 글의 제목 주소도 404" 404 "$(status "$B$URL")"
check "글의 사진도 지워짐" 404 "$(status "$B$PHOTO")"
check "글의 좋아요도 지워짐" 0 "$(python3 -c "import sqlite3; print(sqlite3.connect('$BLOG_DB').execute('SELECT COUNT(*) FROM post_likes WHERE post_id = $DRAFT').fetchone()[0])")"
check "글의 댓글도 지워짐" 0 "$(python3 -c "import sqlite3; print(sqlite3.connect('$BLOG_DB').execute('SELECT COUNT(*) FROM comments WHERE post_id = $DRAFT').fetchone()[0])")"
check "폼으로 삭제 → 303" 303 "$(status -b "$JAR" -d "csrf=$CSRF" "$B/posts/$PRIVATE/delete")"

echo "로그아웃"
check "로그아웃 → 303" 303 "$(status -b "$JAR" -c "$JAR" -d "csrf=$CSRF" "$B/logout")"
check "로그아웃 뒤 API → 401" 401 "$(status -b "$JAR" "$B/api/drafts")"

echo "비밀번호 대입 막기"
for i in 1 2 3 4 5; do status -d password=wrong "$B/login" >/dev/null; done
check "5번 틀린 뒤 → 429" 429 "$(status -d password=wrong "$B/login")"
check "잠긴 동안은 맞는 비밀번호도 → 429" 429 "$(status -d password=test-password "$B/login")"
check "잠김 안내" yes "$(contains '15분 뒤에')"

echo
echo "통과 $PASS, 실패 $FAIL"
[ "$FAIL" = 0 ]
