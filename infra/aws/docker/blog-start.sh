#!/bin/sh
# 블로그 컨테이너 시작: 글 DB가 비어 있으면 blog/src/my_posts.php의 글을 넣고, 웹서버를 켠다
set -e
cd /app/blog

[ -n "${BLOG_ADMIN_PASSWORD:-}" ] || echo "! BLOG_ADMIN_PASSWORD가 없어서 글쓰기가 꺼진 채로 켭니다" >&2

posts=$(php -r 'require "src/app.php"; echo db()->query("SELECT COUNT(*) FROM posts")->fetchColumn();')
if [ "$posts" = "0" ]; then
  php bin/restore-posts.php
fi

# CADDYFILE: 혼자 HTTPS까지 맡으면 기본 Caddyfile, 다른 웹서버 뒤면 Caddyfile.behind-proxy (compose.behind-proxy.yaml)
exec frankenphp run --config "${CADDYFILE:-/etc/frankenphp/Caddyfile}"
