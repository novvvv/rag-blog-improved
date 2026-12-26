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
export BLOG_DB="$TMP/test.sqlite3" RAG_SYNC=0 BLOG_ADMIN_PASSWORD=test-password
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

echo "검사"
check "발행인데 제목 없음 → 400" 400 "$(api POST /api/posts '{"title":" ","body":"본문","status":"published"}')"
check "어느 칸이 틀렸는지" title "$(json "d.get('field')")"
check "없는 카테고리 → 400" 400 "$(api POST /api/posts '{"title":"t","body":"b","category":"cartel"}')"
check "태그 11개 → 400" 400 "$(api POST /api/posts "{\"title\":\"t\",\"body\":\"b\",\"tags\":[$(seq -s, 1 11)]}")"
check "비공개 카테고리 더미 글은 고칠 수 없음 → 404" 404 "$(api GET /api/posts/26)"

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

echo "삭제"
check "CSRF 없이 삭제 폼 → 403" 403 "$(status -b "$JAR" -X POST "$B/posts/$PRIVATE/delete")"
check "API로 삭제 → 204" 204 "$(api DELETE "/api/posts/$DRAFT")"
check "지운 글 404" 404 "$(status "$B/posts/$DRAFT")"
check "지운 글의 제목 주소도 404" 404 "$(status "$B$URL")"
check "글의 사진도 지워짐" 404 "$(status "$B$PHOTO")"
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
