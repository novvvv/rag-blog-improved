# 블로그만 올리는 이미지 (챗봇·탐지 필터·Ollama 없음).
# FrankenPHP = Caddy 웹서버 + PHP 한 덩어리: 도메인만 주면 HTTPS 인증서를 스스로 받고 갱신한다.
# 빌드·실행은 저장소 맨 위의 compose.yaml로:  docker compose up -d --build   (서버에는 infra/aws/deploy.sh가 이 컴퓨터에서 빌드해 보낸다)
FROM dunglas/frankenphp:1-php8.4

# 사진 올리기(gd: jpeg·png·webp 변환, exif: 사진 회전 정보). pdo_sqlite·mbstring은 기본 이미지에 들어 있다
RUN install-php-extensions gd exif \
 && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
 && printf '%s\n' \
      'upload_max_filesize = 10M' \
      'post_max_size = 12M' \
      'max_file_uploads = 20' \
      'expose_php = Off' \
      > "$PHP_INI_DIR/conf.d/blog.ini"

WORKDIR /app/blog
COPY blog/bin ./bin
COPY blog/src ./src
COPY blog/public ./public
COPY infra/aws/docker/Caddyfile infra/aws/docker/Caddyfile.behind-proxy /etc/frankenphp/
COPY --chmod=755 infra/aws/docker/blog-start.sh /usr/local/bin/blog-start

# 글 DB·로그인 세션(storage)과 올린 사진(public/uploads)은 볼륨에 둔다 (compose.yaml)
RUN mkdir -p storage public/uploads

EXPOSE 80 443 443/udp
CMD ["blog-start"]
