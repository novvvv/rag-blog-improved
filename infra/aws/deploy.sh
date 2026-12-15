#!/usr/bin/env bash
# doildev 블로그를 Ubuntu 서버(EC2·Lightsail)에 올린다. 처음 설치와 이후 업데이트 모두 이 스크립트 하나로. 순서: infra/aws/DEPLOY.md
#
#   HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh             코드를 올리고 다시 켠다
#   HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh --with-db   + 이 컴퓨터의 글 DB와 사진을 서버로 (처음 한 번)
#   HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh --code-only 이 컴퓨터의 Docker 없이 코드만 (서버에서 몇 초 빌드)
#
# 서버에 이미 80·443을 쓰는 웹서버(Caddy)가 있으면 PROXY_NETWORK=<그 웹서버의 Docker 네트워크> 를 함께 준다.
#   블로그는 포트를 열지 않고 그 네트워크에 doildev-blog 로 붙는다. 앞 웹서버에 넣을 블록: infra/aws/docker/proxy-site.caddy
# 이미지는 이 컴퓨터에서 서버 CPU에 맞춰 만들어 보낸다 (작은 서버에서 빌드하지 않도록).
#   --code-only: PHP 확장·Dockerfile을 바꾸지 않았을 때. 서버에 있는 이미지(doildev-blog:base) 위에 코드만 덮어 서버에서 만든다.
# --with-db는 서버의 글 DB를 덮어쓴다. 덮어쓰기 전 서버 DB는 서버의 ~/doildev/backups/에 남긴다.
# 글쓰기 비밀번호: BLOG_ADMIN_PASSWORD=... 로 주거나 저장소 맨 위 .env의 값. 둘 다 없으면 새로 만들어 .env에 적는다.
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=${HOST:-}
KEY=${KEY:-}
DOMAIN=${DOMAIN:-doildev.com}
PROXY_NETWORK=${PROXY_NETWORK:-}
IMAGE=doildev-blog:latest
WITH_DB=0
CODE_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --with-db) WITH_DB=1 ;;
    --code-only) CODE_ONLY=1 ;;
    -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "모르는 옵션: $arg  (infra/aws/deploy.sh --help)"; exit 1 ;;
  esac
done

say()  { printf '\033[1m▸ %s\033[0m\n' "$*"; }
fail() { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

[ -n "$HOST" ] || fail "서버 주소가 필요해요: HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh"
ssh_opts=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
if [ -n "$KEY" ]; then
  [ -f "$KEY" ] || fail "키 파일이 없어요: $KEY"
  ssh_opts+=(-i "$KEY")
fi
remote() { ssh "${ssh_opts[@]}" "$HOST" "$@"; }
rsh="ssh ${ssh_opts[*]}"
compose='cd ~/doildev && sudo docker compose'

# ── 글쓰기 비밀번호 ─────────────────────────────────────
if [ -z "${BLOG_ADMIN_PASSWORD:-}" ] && [ -f .env ]; then
  BLOG_ADMIN_PASSWORD=$(sed -n 's/^BLOG_ADMIN_PASSWORD=//p' .env | tail -1)
fi
if [ -z "${BLOG_ADMIN_PASSWORD:-}" ]; then
  BLOG_ADMIN_PASSWORD=$(openssl rand -hex 12)
  if [ -s .env ] && [ -n "$(tail -c 1 .env)" ]; then echo >> .env; fi
  printf 'BLOG_ADMIN_PASSWORD=%s\n' "$BLOG_ADMIN_PASSWORD" >> .env
  say "글쓰기 비밀번호를 새로 만들어 .env에 적었습니다"
fi

# ── 1. 서버 확인 ───────────────────────────────────────
say "서버 접속 확인 ($HOST)"
arch=$(remote uname -m) || fail "서버에 접속하지 못했어요. 방화벽의 SSH(22) 허용, 키 파일, 주소를 확인하세요"
case "$arch" in
  x86_64) platform=linux/amd64 ;;
  aarch64|arm64) platform=linux/arm64 ;;
  *) fail "모르는 서버 CPU: $arch" ;;
esac

say "Docker 확인 (없으면 설치, 처음 한 번 1~2분)"
remote 'command -v docker >/dev/null || { sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 >/dev/null && sudo systemctl enable --now docker >/dev/null; }'
if [ -n "$PROXY_NETWORK" ]; then
  remote "sudo docker network inspect '$PROXY_NETWORK' >/dev/null 2>&1" || fail "서버에 Docker 네트워크 $PROXY_NETWORK 가 없어요 (sudo docker network ls 로 확인)"
fi

# ── 2. 이미지 만들어 보내기 ─────────────────────────────
if [ "$CODE_ONLY" = 1 ]; then
  # 이 컴퓨터의 Docker 없이: 서버의 base 이미지(PHP·확장이 든 마지막 전체 이미지) 위에 지금 코드만 덮는다.
  # 매번 base에서 시작하므로 이미지 층이 쌓이지 않는다
  say "코드 보내는 중 (서버에서 이미지 만들기, 컴파일 없음)"
  remote "sudo docker image inspect doildev-blog:base >/dev/null 2>&1 || sudo docker tag $IMAGE doildev-blog:base" \
    || fail "서버에 블로그 이미지가 아직 없어요. 처음에는 --code-only 없이 올리세요"
  remote 'rm -rf ~/doildev/code && mkdir -p ~/doildev/code/blog ~/doildev/code/docker'
  rsync -az -e "$rsh" --exclude 'public/uploads/' blog/bin blog/src blog/public "$HOST:doildev/code/blog/"
  rsync -az -e "$rsh" infra/aws/docker/Caddyfile infra/aws/docker/Caddyfile.behind-proxy infra/aws/docker/blog-start.sh "$HOST:doildev/code/docker/"
  remote "cd ~/doildev/code && sudo docker build -q -t $IMAGE -f - . >/dev/null && rm -rf ~/doildev/code" <<'DOCKERFILE'
FROM doildev-blog:base
WORKDIR /app/blog
RUN rm -rf bin src && find public -mindepth 1 -maxdepth 1 ! -name uploads -exec rm -rf {} +
COPY blog/bin ./bin
COPY blog/src ./src
COPY blog/public ./public
COPY docker/Caddyfile docker/Caddyfile.behind-proxy /etc/frankenphp/
COPY docker/blog-start.sh /usr/local/bin/blog-start
RUN chmod 755 /usr/local/bin/blog-start
DOCKERFILE
else
  say "이미지 만드는 중 ($platform)"
  docker build -q --platform "$platform" -f infra/aws/docker/blog.Dockerfile -t "$IMAGE" . >/dev/null
  say "이미지 보내는 중"
  # 큰 파일을 ssh로 보내다 연결이 끊길 때가 있어(Connection reset) 세 번까지 다시 보낸다
  for try in 1 2 3; do
    docker save "$IMAGE" | gzip -1 | remote 'gunzip | sudo docker load -q' >/dev/null && break
    [ "$try" = 3 ] && { echo "이미지를 세 번 보내 봤지만 연결이 끊겼어요" >&2; exit 1; }
    echo "  연결이 끊겨 다시 보내는 중 ($try/3)"
    sleep 3
  done
  remote "sudo docker tag $IMAGE doildev-blog:base"   # 다음 --code-only가 이 위에 코드만 덮는다
fi

# ── 3. 설정 올리고 켜기 ─────────────────────────────────
say "설정 올리고 켜는 중 (~/doildev)"
remote 'mkdir -p ~/doildev'
rsync -az -e "$rsh" compose.yaml compose.behind-proxy.yaml "$HOST:doildev/"
{
  printf 'DOMAIN=%s\nBLOG_ADMIN_PASSWORD=%s\n' "$DOMAIN" "$BLOG_ADMIN_PASSWORD"
  if [ -n "$PROXY_NETWORK" ]; then
    printf 'COMPOSE_FILE=compose.yaml:compose.behind-proxy.yaml\nPROXY_NETWORK=%s\n' "$PROXY_NETWORK"
  fi
} | remote 'umask 077; cat > ~/doildev/.env'
remote "$compose up -d --no-build --remove-orphans"

# ── 4. (--with-db) 글 DB와 사진 옮기기 ─────────────────
if [ "$WITH_DB" = 1 ]; then
  [ -f blog/storage/blog.sqlite3 ] || fail "이 컴퓨터에 글 DB가 없어요: blog/storage/blog.sqlite3"
  say "글 DB와 사진을 서버로 옮기는 중 (서버에 있던 DB는 ~/doildev/backups/에 보관)"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  sqlite3 blog/storage/blog.sqlite3 ".backup '$tmp/blog.sqlite3'"   # 쓰는 중이어도 깨지지 않는 사본
  mkdir -p "$tmp/photos"
  if [ -d blog/public/uploads ]; then cp -R blog/public/uploads/. "$tmp/photos/"; fi
  rsync -az -e "$rsh" "$tmp/blog.sqlite3" "$tmp/photos" "$HOST:doildev/incoming/"
  remote "set -e; $compose ps -q >/dev/null; mkdir -p ~/doildev/backups
    $compose cp blog:/app/blog/storage/blog.sqlite3 \"backups/blog-\$(date +%Y%m%d-%H%M%S).sqlite3\" 2>/dev/null || true
    $compose cp incoming/blog.sqlite3 blog:/app/blog/storage/blog.sqlite3
    $compose cp incoming/photos/. blog:/app/blog/public/uploads/
    $compose restart blog >/dev/null
    rm -rf ~/doildev/incoming"
fi

# ── 5. 확인 ────────────────────────────────────────────
say "확인"
remote "for i in \$(seq 30); do ($compose exec -T blog true) 2>/dev/null && break; sleep 1; done
  $compose ps --format '  컨테이너  {{.Name}} {{.Status}}'"
remote "$compose exec -T blog php" <<'PHP'
<?php
require '/app/blog/src/app.php';
$count = db()->query("SELECT COUNT(*) FROM posts WHERE status = 'published' AND visibility = 'public'")->fetchColumn();
echo "  공개 글    {$count}개\n";
PHP

server_ip=${HOST#*@}
dns_ip=$(dig +short A "$DOMAIN" | tail -1)
echo
if [ "$dns_ip" = "$server_ip" ]; then
  echo "  도메인     $DOMAIN → $server_ip (연결됨). HTTPS 인증서는 첫 접속 전후로 자동 발급돼요"
else
  echo "  도메인     $DOMAIN 이 아직 ${dns_ip:-(없음)} 을 가리켜요. 도메인 업체 DNS에서 A 레코드 @, www 를 $server_ip 로 바꾸세요"
fi
if [ -n "$PROXY_NETWORK" ]; then
  echo "  앞 웹서버  Caddyfile에 infra/aws/docker/proxy-site.caddy 블록이 있어야 해요 (처음 한 번)"
fi
echo "  블로그     https://$DOMAIN"
echo "  글쓰기     https://$DOMAIN/login  (비밀번호는 저장소 맨 위 .env의 BLOG_ADMIN_PASSWORD)"
echo "  서버 로그  ssh로 접속해서: cd ~/doildev && sudo docker compose logs -f"
