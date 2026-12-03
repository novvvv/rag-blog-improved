<?php
// 운영진 로그인과 CSRF 방어. 글쓰기·수정·삭제·사진 올리기는 로그인한 운영진만 할 수 있다.
//
// - 비밀번호는 환경변수 BLOG_ADMIN_PASSWORD 하나 (run.sh가 정하거나 만들어 터미널에 알려 준다). 없으면 글쓰기 기능이 꺼진다.
// - 로그인 상태는 PHP 세션(storage/sessions/)에 둔다. 쿠키는 HttpOnly + SameSite=Lax.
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
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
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

// 비밀번호가 맞으면 세션 번호를 새로 받아(세션 고정 공격 방지) 로그인시킨다
function login(string $password): bool
{
    if (!writing_enabled() || !hash_equals(admin_password(), $password)) {
        usleep(400000); // 비밀번호를 빠르게 대입해 보지 못하게 틀리면 조금 늦게 답한다
        return false;
    }
    start_session();
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    return true;
}

function logout(): void
{
    if (isset($_COOKIE['nimda_session'])) {
        start_session();
        $_SESSION = [];
        session_destroy();
        setcookie('nimda_session', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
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
