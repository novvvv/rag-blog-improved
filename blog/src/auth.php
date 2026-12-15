<?php
// 운영진 로그인과 CSRF 방어. 글쓰기·수정·삭제·사진 올리기는 로그인한 운영진만 할 수 있다.
//
// - 비밀번호는 환경변수 BLOG_ADMIN_PASSWORD 하나 (run.sh가 정하거나 만들어 터미널에 알려 준다). 없으면 글쓰기 기능이 꺼진다.
// - 비밀번호 대입 막기: 한 IP가 15분에 5번, 모두 합쳐 하루 100번 틀리면 잠시 로그인을 받지 않는다 (429).
// - 로그인 상태는 PHP 세션(storage/sessions/)에 둔다. 쿠키는 HttpOnly + SameSite=Lax, HTTPS면 Secure.
// - 방문객에게는 세션 쿠키를 만들지 않는다: 쿠키가 있을 때만 세션을 연다.
// - 상태를 바꾸는 요청(POST·PUT·DELETE)은 모두 CSRF 토큰을 확인한다.
//   폼은 숨은 칸 csrf, 편집기의 fetch는 X-CSRF-Token 헤더로 보낸다.

function admin_password(): string
{
    return (string) getenv('BLOG_ADMIN_PASSWORD');
}

function writing_enabled(): bool
{
    return admin_password() !== '';
}

// HTTPS로 들어온 요청인지. 배포 서버(Caddy/FrankenPHP)가 HTTPS를 맡으면 쿠키에 Secure를 붙여 HTTP로는 보내지 않게 한다
function is_https(): bool
{
    return !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $dir = ROOT . '/storage/sessions';
    if (!is_dir($dir)) {
        mkdir($dir, 0700, true);
    }
    session_save_path($dir);
    session_name('nimda_session');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
    session_start();
}

function is_admin(): bool
{
    static $admin = null;
    if ($admin === null) {
        $admin = false;
        if (writing_enabled() && isset($_COOKIE['nimda_session'])) {
            start_session();
            $admin = ($_SESSION['admin'] ?? false) === true;
        }
    }
    return $admin;
}

// 비밀번호를 대입해 보는 것 막기. 틀린 기록은 DB의 login_failures 표에 남긴다
const LOGIN_LIMIT_PER_IP = 5;              // 한 IP는 15분 동안 5번까지 틀릴 수 있다
const LOGIN_IP_WINDOW = 15 * 60;
const LOGIN_LIMIT_TOTAL = 100;             // IP를 바꿔 가며 대입하는 것도 막게, 모든 IP를 합쳐 하루 100번까지
const LOGIN_TOTAL_WINDOW = 24 * 60 * 60;   // (넘으면 운영진도 못 들어온다. 풀기: infra/aws/DEPLOY.md)

// 방문객 IP. 앞에 웹서버(Caddy)를 두면 모든 요청이 그 웹서버 주소로 오므로, TRUST_PROXY=1 일 때는 그 웹서버가 붙인 X-Forwarded-For를 본다.
// 맨 끝 값이 앞 웹서버가 직접 본 주소다. 앞쪽 값은 방문객이 지어 보낼 수 있으니 쓰지 않는다
function client_ip(): string
{
    if (getenv('TRUST_PROXY') === '1' && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $hops = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']);
        return trim(end($hops));
    }
    return $_SERVER['REMOTE_ADDR'] ?? '';
}

// 'ok' 로그인됨 / 'wrong' 비밀번호가 틀림 / 'locked' 너무 많이 틀려 잠시 막힘 (잠긴 동안은 맞는 비밀번호도 받지 않는다)
// 맞으면 세션 번호를 새로 받아(세션 고정 공격 방지) 로그인시킨다
function login(string $password): string
{
    if (!writing_enabled()) {
        usleep(400000);
        return 'wrong';
    }
    $db = db();
    $db->exec('CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL)');
    $now = time();
    $ip = client_ip();
    $db->exec('BEGIN IMMEDIATE'); // 동시에 여러 번 보내도 세고 기록하는 사이에 끼어들지 못하게
    try {
        $db->prepare('DELETE FROM login_failures WHERE at <= ?')->execute([$now - LOGIN_TOTAL_WINDOW]);
        $mine = $db->prepare('SELECT COUNT(*) FROM login_failures WHERE ip = ? AND at > ?');
        $mine->execute([$ip, $now - LOGIN_IP_WINDOW]);
        $all = (int) $db->query('SELECT COUNT(*) FROM login_failures')->fetchColumn();
        if ((int) $mine->fetchColumn() >= LOGIN_LIMIT_PER_IP || $all >= LOGIN_LIMIT_TOTAL) {
            $result = 'locked';
        } elseif (hash_equals(admin_password(), $password)) {
            $db->prepare('DELETE FROM login_failures WHERE ip = ?')->execute([$ip]);
            $result = 'ok';
        } else {
            $db->prepare('INSERT INTO login_failures (ip, at) VALUES (?, ?)')->execute([$ip, $now]);
            $result = 'wrong';
        }
        $db->exec('COMMIT');
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
    if ($result !== 'ok') {
        usleep(400000); // 틀리면 조금 늦게 답한다
        return $result;
    }
    start_session();
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return 'ok';
}

function logout(): void
{
    if (isset($_COOKIE['nimda_session'])) {
        start_session();
        $_SESSION = [];
        session_destroy();
        setcookie('nimda_session', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
    }
}

function csrf_token(): string
{
    start_session();
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
    return $_SESSION['csrf'];
}

// 폼의 csrf 칸 또는 X-CSRF-Token 헤더가 세션의 토큰과 같은지
function csrf_ok(): bool
{
    $sent = $_POST['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    return is_admin() && is_string($sent) && $sent !== '' && hash_equals($_SESSION['csrf'] ?? '', $sent);
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . h(csrf_token()) . '">';
}
