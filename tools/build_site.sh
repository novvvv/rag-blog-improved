#!/usr/bin/env bash
# 정적 블로그(site/) 다시 만들기. Vercel은 site/ 를 그대로 배포한다 (저장소 맨 위 vercel.json).
#   tools/build_site.sh                 # 공개할 글: 30번 하나
#   KEEP_POSTS="30 31" tools/build_site.sh
# 내 컴퓨터의 블로그 DB(blog/storage/blog.sqlite3)를 임시로 복사해 KEEP_POSTS 외의 글을 지운 뒤,
# 그 사본으로 블로그를 잠깐 켜서 페이지를 뜬다. 원래 DB는 건드리지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
KEEP=${KEEP_POSTS:-30}
PORT=${SITE_PORT:-3990}
TMP=$(mktemp -d)
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
cp blog/storage/blog.sqlite3 "$TMP/blog.sqlite3"
ids=$(echo "$KEEP" | tr ' ' ',')
BLOG_DB="$TMP/blog.sqlite3" php -r '
  require "blog/src/app.php";
  $keep = array_map("intval", explode(",", $argv[1]));
  $in = implode(",", $keep);
  db()->exec("DELETE FROM posts WHERE id NOT IN ($in)");
  foreach (["uploads", "post_tags"] as $t) { try { db()->exec("DELETE FROM $t WHERE post_id NOT IN ($in)"); } catch (Throwable $e) {} }
' "$ids"
BLOG_DB="$TMP/blog.sqlite3" RAG_SYNC=0 PORT=$PORT blog/bin/server >"$TMP/server.log" 2>&1 &
SERVER=$!
for _ in $(seq 30); do curl -sf -o /dev/null "http://127.0.0.1:$PORT/up" && break; sleep 0.2; done
rm -rf site/index.html site/posts site/category site/month site/tag
BLOG_URL="http://127.0.0.1:$PORT" python3 tools/crawl_blog.py site | head -1
echo "site/ 를 커밋하고 push하면 Vercel이 배포합니다"
