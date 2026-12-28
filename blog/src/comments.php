<?php
// 글 댓글. 방명록(guestbook.php)과 같은 방식: 로그인 없이 이름 없이(익명) 또는 이름을 적어 남긴다.
// 화면은 views/minimal/show.php 아래쪽 'Comments' (먼저 남긴 것부터, 아래에 남기는 칸)
//
// POST /posts/:id/comments     남기기 (폼: body, name). 성공하면 그 글로 돌아간다(303, 새로고침해도 두 번 남지 않게)
// POST /comments/:id/delete    지우기 (운영진, CSRF). 글 관리(/manage)의 '댓글'에서
//
// 방문객에게 보이는 글(전체 공개로 발행한 글)에만 남길 수 있다. 글을 지우면 댓글도 같이 지워진다
// 도배 막기: 한 IP는 10분에 5개, 하루에 30개까지. 모든 IP를 합쳐 하루 300개까지.
// 봇이 채우는 숨은 칸(website)이 차 있으면 남긴 척만 하고 저장하지 않는다.
// 다른 사이트의 폼으로 남기지 못하게 Origin이 이 사이트여야 한다 (likes.php의 same_origin)
// DB에는 IP를 그대로 두지 않고 해시만 둔다

const COMMENT_MAX_BODY = 1000;
const COMMENT_MAX_NAME = 20;
const COMMENT_LIMITS = [[10 * 60, 5], [24 * 60 * 60, 30]]; // [몇 초 동안, 한 IP가 몇 개까지]
const COMMENT_LIMIT_TOTAL = 300;                           // 모든 IP를 합쳐 하루에

function comments_table(PDO $pdo): void
{
    $pdo->exec('CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        name TEXT,
        body TEXT NOT NULL,
        ip TEXT NOT NULL,
        created_at TEXT NOT NULL
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS comments_by_post ON comments (post_id, created_at)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS comments_by_ip ON comments (ip, created_at)');
}

// 댓글을 받는 글: 방문객에게 보이는 글만 (운영진의 비공개 글도 안 된다). 없으면 null
function commentable_post(int $postId): ?array
{
    $query = db()->prepare('SELECT * FROM posts WHERE ' . visible_condition() . ' AND id = ?');
    $query->execute([$postId]);
    return $query->fetch() ?: null;
}

// 남기기. 성공하면 새 댓글 번호, 봇이면 null (남긴 척). 틀리면 HttpError
function add_comment(int $postId, mixed $body, mixed $name, mixed $trap): ?int
{
    if (is_string($trap) && $trap !== '') {
        return null;
    }
    $body = guestbook_clean($body, true);
    $name = guestbook_clean($name, false);
    if ($body === '') {
        throw new HttpError(400, t('남길 말을 적어 주세요.'));
    }
    if (mb_strlen($body) > COMMENT_MAX_BODY) {
        throw new HttpError(400, sprintf(t('%d자까지 남길 수 있어요.'), COMMENT_MAX_BODY));
    }
    if (mb_strlen($name) > COMMENT_MAX_NAME) {
        throw new HttpError(400, sprintf(t('이름은 %d자까지예요.'), COMMENT_MAX_NAME));
    }
    $pdo = db();
    $ip = hash('sha256', 'comment-ip:' . client_ip());
    $pdo->exec('BEGIN IMMEDIATE'); // 세고 넣는 사이에 다른 요청이 끼어들지 못하게
    try {
        foreach (COMMENT_LIMITS as [$seconds, $limit]) {
            $mine = $pdo->prepare('SELECT COUNT(*) FROM comments WHERE ip = ? AND created_at > ?');
            $mine->execute([$ip, date('Y-m-d H:i:s', time() - $seconds)]);
            if ((int) $mine->fetchColumn() >= $limit) {
                throw new HttpError(429, t('잠시 뒤에 다시 남겨 주세요.'));
            }
        }
        $all = $pdo->prepare('SELECT COUNT(*) FROM comments WHERE created_at > ?');
        $all->execute([date('Y-m-d H:i:s', time() - 24 * 60 * 60)]);
        if ((int) $all->fetchColumn() >= COMMENT_LIMIT_TOTAL) {
            throw new HttpError(429, t('잠시 뒤에 다시 남겨 주세요.'));
        }
        $pdo->prepare('INSERT INTO comments (post_id, name, body, ip, created_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$postId, $name === '' ? null : $name, $body, $ip, now()]);
        $id = (int) $pdo->lastInsertId();
        $pdo->exec('COMMIT');
        return $id;
    } catch (Throwable $e) {
        $pdo->exec('ROLLBACK');
        throw $e;
    }
}

// POST /posts/:id/comments. 남기면 그 글의 댓글 자리로 돌려보내고(303), 틀리면 같은 글 화면에 안내와 적던 댓글을 그대로 둔다
function handle_comment_post(int $postId): void
{
    $post = commentable_post($postId);
    if ($post === null) {
        http_response_code(404);
        render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
        return;
    }
    try {
        if (!same_origin()) {
            throw new HttpError(403, t('이 사이트에서만 남길 수 있어요.'));
        }
        $id = add_comment($postId, $_POST['body'] ?? null, $_POST['name'] ?? null, $_POST['website'] ?? null);
        header('Location: ' . post_url($post) . '?commented=1#' . ($id !== null ? 'c-' . $id : 'comments'), true, 303);
    } catch (HttpError $e) {
        http_response_code($e->status);
        render('show', [
            'post' => $post,
            'others' => other_posts($post),
            'adjacent' => adjacent_posts($post),
            'commentError' => $e->getMessage(),
            'commentOld' => ['body' => guestbook_clean($_POST['body'] ?? '', true), 'name' => guestbook_clean($_POST['name'] ?? '', false)],
        ], 'posts', $post['title']);
    }
}

// 글 하나의 댓글 (먼저 남긴 것부터)
function post_comments(int $postId): array
{
    $query = db()->prepare('SELECT id, name, body, created_at FROM comments WHERE post_id = ? ORDER BY created_at, id');
    $query->execute([$postId]);
    return $query->fetchAll();
}

function comment_count(): int
{
    return (int) db()->query('SELECT COUNT(*) FROM comments')->fetchColumn();
}

// 글 관리에 보이는 최근 댓글 (최신부터): 어느 글에 남겼는지도 같이
function recent_comments(int $limit): array
{
    $query = db()->prepare('SELECT c.id, c.name, c.body, c.created_at, p.id AS post_id, p.slug, p.title
        FROM comments c JOIN posts p ON p.id = c.post_id
        ORDER BY c.created_at DESC, c.id DESC LIMIT ?');
    $query->execute([$limit]);
    return $query->fetchAll();
}

function delete_comment(int $id): void
{
    $query = db()->prepare('DELETE FROM comments WHERE id = ?');
    $query->execute([$id]);
    if ($query->rowCount() === 0) {
        throw new HttpError(404, '댓글을 찾을 수 없습니다');
    }
}
