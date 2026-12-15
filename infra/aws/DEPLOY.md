# 블로그 배포 (AWS EC2 + Docker)

블로그만 올립니다. 챗봇(RAG 서버), 탐지 필터, Ollama는 올리지 않고, 메뉴의 '챗봇'도 꺼집니다(`CHAT=0`).

```
방문객 → doildev.com (도메인 업체 DNS, A 레코드)
       → EC2 고정 IP :443
       → Docker 컨테이너 하나: FrankenPHP (Caddy 웹서버 + PHP)
           ├ HTTPS 인증서 자동 발급·갱신 (Let's Encrypt)
           ├ blog/public 의 파일과 index.php
           └ 볼륨: 글 DB·세션(storage), 올린 사진(uploads), 인증서
```

| 파일 | 하는 일 |
|---|---|
| `compose.yaml` (저장소 맨 위) | 컨테이너, 포트(80·443), 볼륨, 환경변수 |
| `infra/aws/docker/blog.Dockerfile` | 이미지: FrankenPHP + 사진 처리(gd, exif) + 블로그 코드 |
| `infra/aws/docker/Caddyfile` | 도메인, HTTPS, www → 기본 주소, 보안 헤더 |
| `infra/aws/docker/blog-start.sh` | 시작할 때 글 DB가 비어 있으면 `blog/src/my_posts.php` 의 글을 넣고 웹서버를 켠다 |
| `infra/aws/deploy.sh` | 이 컴퓨터에서 실행: 서버에 Docker 설치, 코드 올리기, 빌드·실행, (처음엔) 글 DB 옮기기 |

---

## 1. EC2 만들기 (AWS 콘솔, 처음 한 번)

오른쪽 위 리전을 **아시아 태평양(서울) ap-northeast-2** 로 바꾸고 **EC2 → 인스턴스 시작**.

| 항목 | 값 |
|---|---|
| 이름 | `doildev` |
| AMI | **Ubuntu Server 24.04 LTS**, 아키텍처 **64비트(Arm)** |
| 인스턴스 유형 | `t4g.small` (메모리 2GB). 아끼려면 `t4g.micro` (1GB, 스크립트가 스왑 1GB를 붙임) |
| 키 페어 | **새 키 페어 생성** → 이름 `doildev`, RSA, `.pem` → 내려받은 파일을 `~/.ssh/doildev.pem` 으로 옮기기 |
| 네트워크 설정 | **SSH 트래픽 허용: 내 IP** · **HTTPS 트래픽 허용** · **HTTP 트래픽 허용** 체크 |
| 스토리지 | 20GiB gp3 |

키 파일 권한을 좁힙니다 (안 하면 ssh가 거부함):

```bash
mv ~/Downloads/doildev.pem ~/.ssh/ && chmod 400 ~/.ssh/doildev.pem
```

## 2. 고정 IP (Elastic IP)

인스턴스를 껐다 켜도 주소가 바뀌지 않게 합니다.
**EC2 → 탄력적 IP → 탄력적 IP 주소 할당 → 할당** → 방금 받은 IP 선택 → **작업 → 탄력적 IP 주소 연결** → 인스턴스 `doildev`.

## 3. 도메인 연결 (도메인 업체 관리 화면)

`doildev.com` 의 **DNS 관리(레코드 설정)** 에서, 원래 있던 주차 페이지용 A 레코드를 지우고:

| 호스트 | 타입 | 값 | TTL |
|---|---|---|---|
| `@` (비워 둠) | A | 고정 IP | 600 |
| `www` | A | 고정 IP | 600 |

확인: `dig +short doildev.com` 이 고정 IP를 보여 주면 됩니다 (몇 분 ~ 길면 몇 시간).

## 4. 올리기 (이 컴퓨터에서)

```bash
HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh --with-db
```

- 처음 한 번은 `--with-db` 로 이 컴퓨터의 글 DB(`blog/storage/blog.sqlite3`)와 사진을 서버로 옮깁니다.
  `my_posts.php` 에는 글이 일부만 있으므로, 이걸 빼면 서버에 그 글만 생깁니다.
- 글쓰기 비밀번호는 저장소 맨 위 `.env` 의 `BLOG_ADMIN_PASSWORD` 를 씁니다. 없으면 새로 만들어 `.env` 에 적습니다.
- DNS가 서버를 가리키고 나서 첫 접속 때 HTTPS 인증서를 받습니다. DNS보다 먼저 올려도 Caddy가 알아서 다시 시도합니다.

확인: https://doildev.com , https://doildev.com/login

## 이미 웹서버가 있는 서버에 같이 올리기 (지금 쓰는 방식)

지금 블로그는 Lightsail 서버 `Nimda` (43.203.79.229, Ubuntu 24.04 x86, 메모리 1GB)에 다른 프로젝트와 함께 있습니다.
그 서버의 80·443은 nyaki의 Caddy(`api-caddy-1`, 설정 `/opt/nyaki/api/Caddyfile`)가 쓰고 있어서, 블로그는 포트를 열지 않고 그 Caddy 뒤에 붙습니다.

```
방문객 → doildev.com :443 → api-caddy-1 (HTTPS, 인증서) → Docker 네트워크 api_default → doildev-blog:80 (블로그 컨테이너)
```

```bash
HOST=ubuntu@43.203.79.229 KEY=~/Downloads/LightsailDefaultKey-ap-northeast-2.pem PROXY_NETWORK=api_default infra/aws/deploy.sh
```

- `PROXY_NETWORK` 를 주면 서버의 `~/doildev/.env` 에 `COMPOSE_FILE=compose.yaml:compose.behind-proxy.yaml` 이 적혀, 블로그가 포트 없이 그 네트워크에 `doildev-blog` 로 붙습니다.
- nyaki Caddyfile 맨 아래에 [docker/proxy-site.caddy](docker/proxy-site.caddy) 블록을 덧붙여 두었습니다 (원본: `/opt/nyaki/api/Caddyfile.bak-20261212-071326`).
- **nyaki를 다시 배포할 때 Caddyfile을 덮어쓰면 이 블록이 사라져 블로그가 안 열립니다.** nyaki 저장소의 Caddyfile에도 같은 블록을 넣어 두세요.
  사라졌을 때 다시 넣기: 서버에서 블록을 `/opt/nyaki/api/Caddyfile` 끝에 덧붙이고 `sudo docker restart api-caddy-1` (1~2초 끊김).
- **reload가 아니라 restart인 이유:** Caddyfile은 파일 하나만 컨테이너에 마운트되어 있습니다. 배포 도구나 편집기가 파일을 새로 만들어 바꿔치기하면,
  컨테이너는 켜질 때 붙잡은 옛 파일을 계속 봐서 `caddy reload` 가 새 내용을 읽지 못합니다 (2026-12-12에 실제로 겪음).
  `docker restart` 는 경로로 다시 마운트하므로 새 파일을 읽습니다. 바꾸기 전에 검사:
  `sudo docker run --rm -e CADDY_SITE_ADDRESS=api.nyangki.com -v /opt/nyaki/api/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2.10-alpine caddy validate --config /etc/caddy/Caddyfile`
- **restart 하기 전에 두 파일을 비교하세요:** `diff <(sudo docker exec api-caddy-1 cat /etc/caddy/Caddyfile) /opt/nyaki/api/Caddyfile`.
  컨테이너가 보던 옛 파일에만 있던 블록은 restart 하면 사라집니다. 2026-12-12에 이 때문에 `game.nyangki.com → mmo-server:8080` 이 빠져 게임이 안 열렸고, 블록을 다시 넣어 고쳤습니다.
  파일을 새로 만들지 말고 `>>` 로 끝에 덧붙이면 같은 파일이 유지되어 `sudo docker exec api-caddy-1 caddy reload --config /etc/caddy/Caddyfile` 만으로 끊김 없이 반영됩니다.
- Lightsail 방화벽(네트워킹 탭)에 HTTPS 443이 열려 있어야 합니다 (지금 열려 있음).

## 이후

| 할 일 | 방법 |
|---|---|
| 코드를 고친 뒤 다시 올리기 | `HOST=ubuntu@<IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh` (`--with-db` 없이. 서버의 글은 그대로) |
| 코드만 빨리 올리기 (이 컴퓨터의 Docker 없이) | 위 명령에 `--code-only`. 서버에 있는 이미지 위에 코드만 덮어 서버에서 몇 초 만에 만듭니다. PHP 확장이나 `blog.Dockerfile`을 바꿨을 때는 쓰지 마세요 |
| 글쓰기 | 서버에서 바로: https://doildev.com/login . 이제 서버 DB가 원본입니다 |
| 서버 로그 보기 | `ssh -i ~/.ssh/doildev.pem ubuntu@<IP>` → `cd ~/doildev && sudo docker compose logs -f` |
| 서버 글 DB 백업받기 | 서버에서 `cd ~/doildev && sudo docker compose cp blog:/app/blog/storage/blog.sqlite3 backups/` → 이 컴퓨터에서 `scp -i ~/.ssh/doildev.pem ubuntu@<IP>:doildev/backups/blog.sqlite3 .` |
| 글쓰기 비밀번호 바꾸기 | `.env` 의 `BLOG_ADMIN_PASSWORD` 를 고치고 `deploy.sh` 다시 실행 |
| 로그인이 잠겼을 때 (429 "너무 많이 틀렸습니다") | 한 IP가 15분에 5번, 모두 합쳐 하루 100번 틀리면 잠깁니다. 기다리거나, 서버에서 바로 풀기: `cd ~/doildev && sudo docker compose exec -T blog php -r '(new PDO("sqlite:/app/blog/storage/blog.sqlite3"))->exec("delete from login_failures");'` |

**주의:** 서버에서 글을 쓰기 시작한 뒤에 `--with-db` 를 다시 쓰면 서버 글이 이 컴퓨터의 DB로 덮어써집니다 (덮어쓰기 전 DB는 서버의 `~/doildev/backups/` 에 남음).

## 비용 (대략, 서울 리전)

t4g.small 한 달 약 15달러, 고정 IP(공인 IPv4) 약 3.6달러, 디스크 20GB 약 2달러. `t4g.micro` 면 서버 비용이 절반입니다.
정확한 값은 AWS 요금 계산기에서 확인하세요.
