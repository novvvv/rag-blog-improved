<?php
// 글 좋아요. 로그인 없이 누구나 누른다. 글 화면 맨 아래의 하트 (views/minimal/show.php, public/theme.js)
//
// 누가 눌렀는지는 브라우저 쿠키 liker(처음 누를 때 만드는 무작위 값)로 안다. 같은 브라우저는 한 글에 한 번만 센다.
// DB(post_likes)에는 쿠키 값과 IP를 그대로 두지 않고 해시만 둔다.
// 쿠키를 지워 가며 여러 번 누르는 것은 IP로 막는다: 한 IP는 한 글에 LIKE_LIMIT_PER_IP번까지 (회사·학교처럼 IP를 같이 쓰는 경우를 생각해 1보다 크게)
//
// POST /posts/:id/like  요청 본문 { "liked": true } 누름 / { "liked": false } 취소 → { "liked": true, "count": 3 }
// 다른 사이트가 몰래 누르게 하지 못하게, JSON으로 보내야 하고(다른 사이트의 폼으로는 못 보낸다) Origin이 이 사이트여야 한다

const LIKE_COOKIE = 'liker';
const LIKE_LIMIT_PER_IP = 5;

function likes_table(PDO $pdo): void
{
    $pdo->exec('CREATE TABLE IF NOT EXISTS post_likes (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        liker TEXT NOT NULL,
        ip TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, liker)
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS post_likes_by_ip ON post_likes (post_id, ip)');
}

// 이 브라우저의 liker 쿠키 해시. 쿠키가 없거나 모양이 다르면 null
function liker_hash(): ?string
{
    $token = $_COOKIE[LIKE_COOKIE] ?? null;
    if (!is_string($token) || !preg_match('/^[0-9a-f]{32}$/', $token)) {
        return null;
    }
    return hash('sha256', 'liker:' . $token);
}

// 글 화면에 그릴 때: 좋아요 수, 이 브라우저가 눌렀는지
function like_state(int $postId): array
{
    $count = db()->prepare('SELECT COUNT(*) FROM post_likes WHERE post_id = ?');
    $count->execute([$postId]);
    $liked = false;
    $liker = liker_hash();
    if ($liker !== null) {
        $mine = db()->prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND liker = ?');
        $mine->execute([$postId, $liker]);
        $liked = (bool) $mine->fetchColumn();
    }
    return ['count' => (int) $count->fetchColumn(), 'liked' => $liked];
}

// 요청이 이 사이트의 화면에서 왔는지. 브라우저는 POST fetch에 Origin을 붙이고, 페이지가 이를 바꿀 수 없다
function same_origin(): bool
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $host = $_SERVER['HTTP_HOST'] ?? '';
    return $origin !== '' && $host !== '' && parse_url($origin, PHP_URL_HOST) === parse_url('//' . $host, PHP_URL_HOST)
        && parse_url($origin, PHP_URL_PORT) === parse_url('//' . $host, PHP_URL_PORT);
}

// 누르기 / 취소. 같은 요청을 여러 번 보내도 결과는 같다 (빠르게 두 번 눌러도 한 번만 센다)
function set_like(int $postId, bool $liked): array
{
    $visible = db()->prepare('SELECT 1 FROM posts WHERE ' . visible_condition() . ' AND id = ?'); // 방문객에게 보이는 글만 (운영진의 비공개 글도 안 된다)
    $visible->execute([$postId]);
    if (!$visible->fetchColumn()) {
        throw new HttpError(404, '글을 찾을 수 없습니다');
    }
    $liker = liker_hash();
    if ($liker === null) {
        if (!$liked) {
            return like_state($postId);
        }
        $token = bin2hex(random_bytes(16));
        setcookie(LIKE_COOKIE, $token, ['expires' => time() + 5 * 365 * 24 * 60 * 60, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
        $_COOKIE[LIKE_COOKIE] = $token;
        $liker = liker_hash();
    }
    $pdo = db();
    if ($liked) {
        $ip = hash('sha256', 'like-ip:' . client_ip());
        $pdo->exec('BEGIN IMMEDIATE'); // 세고 넣는 사이에 다른 요청이 끼어들지 못하게
        try {
            $mine = $pdo->prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND liker = ?');
            $mine->execute([$postId, $liker]);
            if (!$mine->fetchColumn()) {
                $fromIp = $pdo->prepare('SELECT COUNT(*) FROM post_likes WHERE post_id = ? AND ip = ?');
                $fromIp->execute([$postId, $ip]);
                if ((int) $fromIp->fetchColumn() >= LIKE_LIMIT_PER_IP) {
                    $pdo->exec('ROLLBACK');
                    throw new HttpError(429, '이 글에는 더 누를 수 없습니다');
                }
                $pdo->prepare('INSERT INTO post_likes (post_id, liker, ip, created_at) VALUES (?, ?, ?, ?)')->execute([$postId, $liker, $ip, now()]);
            }
            $pdo->exec('COMMIT');
        } catch (HttpError $e) {
            throw $e;
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK');
            throw $e;
        }
    } else {
        $pdo->prepare('DELETE FROM post_likes WHERE post_id = ? AND liker = ?')->execute([$postId, $liker]);
    }
    return like_state($postId);
}
