<?php
// 방명록. 로그인 없이 누구나 이름 없이(익명) 또는 이름을 적어 남긴다. 화면은 views/minimal/guestbook.php, 메인의 'Guestbook' 링크로 들어간다
//
// GET  /guestbook            목록 (최신부터 GUESTBOOK_PAGE개씩, ?page=2 …) + 남기는 칸
// POST /guestbook            남기기 (폼: body, name). 성공하면 목록으로 돌아간다(303)
// POST /guestbook/:id/delete 지우기 (운영진, CSRF). 글 관리(/manage)의 '방명록'에서
//
// 도배 막기: 한 IP는 10분에 3개, 하루에 10개까지. 모든 IP를 합쳐 하루 200개까지.
// 봇이 채우는 숨은 칸(website)이 차 있으면 남긴 척만 하고 저장하지 않는다.
// 다른 사이트의 폼으로 남기지 못하게 Origin이 이 사이트여야 한다 (likes.php의 same_origin)
// DB에는 IP를 그대로 두지 않고 해시만 둔다

const GUESTBOOK_MAX_BODY = 500;
const GUESTBOOK_MAX_NAME = 20;
const GUESTBOOK_PAGE = 20;
const GUESTBOOK_LIMITS = [[10 * 60, 3], [24 * 60 * 60, 10]]; // [몇 초 동안, 한 IP가 몇 개까지]
const GUESTBOOK_LIMIT_TOTAL = 200;                           // 모든 IP를 합쳐 하루에
// 이름 앞 그림: 점 세 개가 뚫린 말풍선. 색은 minimal.css의 .gb-fill (다크에서 흰색, 라이트에서 검은색)
const GUESTBOOK_ICON = '<svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true"><path class="gb-fill" fill-rule="evenodd" d="M12 3.5C17.2 3.5 21 6.6 21 10.6C21 14.6 17.2 17.6 12 17.6C11 17.6 10.1 17.5 9.2 17.3L5.2 20.4C4.8 20.7 4.3 20.3 4.5 19.9L5.6 16.3C3.9 15 3 12.9 3 10.6C3 6.6 6.8 3.5 12 3.5ZM9.35 10.6A1.15 1.15 0 1 1 7.05 10.6A1.15 1.15 0 1 1 9.35 10.6ZM13.15 10.6A1.15 1.15 0 1 1 10.85 10.6A1.15 1.15 0 1 1 13.15 10.6ZM16.95 10.6A1.15 1.15 0 1 1 14.65 10.6A1.15 1.15 0 1 1 16.95 10.6Z"/></svg>';

function guestbook_table(PDO $pdo): void
{
    $pdo->exec('CREATE TABLE IF NOT EXISTS guestbook (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        body TEXT NOT NULL,
        ip TEXT NOT NULL,
        created_at TEXT NOT NULL
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS guestbook_by_ip ON guestbook (ip, created_at)');
}

// 줄바꿈 말고 보이지 않는 제어 문자와, 글자 방향을 뒤집는 문자(이름·글을 거꾸로 보이게 하는 장난)를 빼고 앞뒤 공백을 지운다
function guestbook_clean(mixed $value, bool $multiline): string
{
    if (!is_string($value)) {
        return '';
    }
    $value = str_replace("\r\n", "\n", $value);
    $value = preg_replace('/' . ($multiline ? '(?!\n)' : '') . '[\p{Cc}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', '', $value) ?? '';
    if ($multiline) {
        $value = preg_replace("/\n{3,}/", "\n\n", $value); // 빈 줄은 한 줄까지
    }
    return trim($value);
}

// 남기기. 성공하면 새 메시지 번호, 봇이면 null (남긴 척). 틀리면 HttpError
function add_guestbook_entry(mixed $body, mixed $name, mixed $trap): ?int
{
    if (is_string($trap) && $trap !== '') {
        return null;
    }
    $body = guestbook_clean($body, true);
    $name = guestbook_clean($name, false);
    if ($body === '') {
        throw new HttpError(400, t('남길 말을 적어 주세요.'));
    }
    if (mb_strlen($body) > GUESTBOOK_MAX_BODY) {
        throw new HttpError(400, sprintf(t('%d자까지 남길 수 있어요.'), GUESTBOOK_MAX_BODY));
    }
    if (mb_strlen($name) > GUESTBOOK_MAX_NAME) {
        throw new HttpError(400, sprintf(t('이름은 %d자까지예요.'), GUESTBOOK_MAX_NAME));
    }
    $pdo = db();
    $ip = hash('sha256', 'guestbook-ip:' . client_ip());
    $pdo->exec('BEGIN IMMEDIATE'); // 세고 넣는 사이에 다른 요청이 끼어들지 못하게
    try {
        foreach (GUESTBOOK_LIMITS as [$seconds, $limit]) {
            $mine = $pdo->prepare('SELECT COUNT(*) FROM guestbook WHERE ip = ? AND created_at > ?');
            $mine->execute([$ip, date('Y-m-d H:i:s', time() - $seconds)]);
            if ((int) $mine->fetchColumn() >= $limit) {
                throw new HttpError(429, t('잠시 뒤에 다시 남겨 주세요.'));
            }
        }
        $all = $pdo->prepare('SELECT COUNT(*) FROM guestbook WHERE created_at > ?');
        $all->execute([date('Y-m-d H:i:s', time() - 24 * 60 * 60)]);
        if ((int) $all->fetchColumn() >= GUESTBOOK_LIMIT_TOTAL) {
            throw new HttpError(429, t('잠시 뒤에 다시 남겨 주세요.'));
        }
        $pdo->prepare('INSERT INTO guestbook (name, body, ip, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$name === '' ? null : $name, $body, $ip, now()]);
        $id = (int) $pdo->lastInsertId();
        $pdo->exec('COMMIT');
        return $id;
    } catch (Throwable $e) {
        $pdo->exec('ROLLBACK');
        throw $e;
    }
}

// GET·POST /guestbook. 남기면 목록으로 돌려보내고(303, 새로고침해도 두 번 남지 않게), 틀리면 같은 화면에 안내와 적던 글을 그대로 둔다
function handle_guestbook(string $method): void
{
    $error = null;
    $old = ['body' => '', 'name' => ''];
    if ($method === 'POST') {
        try {
            if (!same_origin()) {
                throw new HttpError(403, t('이 사이트에서만 남길 수 있어요.'));
            }
            add_guestbook_entry($_POST['body'] ?? null, $_POST['name'] ?? null, $_POST['website'] ?? null);
            header('Location: /guestbook?sent=1', true, 303);
            return;
        } catch (HttpError $e) {
            http_response_code($e->status);
            $error = $e->getMessage();
            $old = ['body' => guestbook_clean($_POST['body'] ?? '', true), 'name' => guestbook_clean($_POST['name'] ?? '', false)];
        }
    }
    $total = guestbook_count();
    $pages = max(1, (int) ceil($total / GUESTBOOK_PAGE));
    $page = min($pages, max(1, (int) ($_GET['page'] ?? 1)));
    render('guestbook', [
        'entries' => guestbook_entries($page),
        'total' => $total,
        'page' => $page,
        'pages' => $pages,
        'error' => $error,
        'old' => $old,
        'sent' => $method === 'GET' && isset($_GET['sent']),
    ], 'guestbook', 'Guestbook · doildev');
}

function guestbook_count(): int
{
    return (int) db()->query('SELECT COUNT(*) FROM guestbook')->fetchColumn();
}

// 한 쪽의 메시지 (최신부터). $page는 1부터
function guestbook_entries(int $page, int $perPage = GUESTBOOK_PAGE): array
{
    $query = db()->prepare('SELECT id, name, body, created_at FROM guestbook ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?');
    $query->execute([$perPage, ($page - 1) * $perPage]);
    return $query->fetchAll();
}

function delete_guestbook_entry(int $id): void
{
    $query = db()->prepare('DELETE FROM guestbook WHERE id = ?');
    $query->execute([$id]);
    if ($query->rowCount() === 0) {
        throw new HttpError(404, '메시지를 찾을 수 없습니다');
    }
}
