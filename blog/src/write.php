<?php
// 글쓰기 화면과 API의 주소. public/index.php가 다른 주소보다 먼저 부르고, 처리했으면 true를 돌려준다.
// 각 주소의 요청·응답 모양은 blog/README.md의 'API 명세'.
//
// 화면                                  API (JSON, 로그인 + X-CSRF-Token 필요)
//   GET  /login, POST /login              GET    /api/posts/:id     글 하나 (편집기가 불러올 때)
//   POST /logout                          POST   /api/posts         새 글 (발행 또는 임시저장)
//   GET  /write                           PUT    /api/posts/:id     고치기 / 임시저장 글 발행
//   GET  /posts/:id/edit                  DELETE /api/posts/:id     지우기
//   POST /posts/:id/delete                GET    /api/drafts        임시저장 글 목록
//   POST /posts/:id/pin  (글 관리의 고정 / 고정 해제)
//   POST /categories     (글 관리의 카테고리 설명 저장)
//   POST /guestbook/:id/delete (글 관리의 방명록 메시지 지우기)
//   POST /comments/:id/delete (글 관리의 댓글 지우기)
//   GET  /manage                          POST   /api/uploads       사진 올리기 (multipart, file)

function handle_write_routes(string $method, string $path): bool
{
    if ($path === '/login') {
        $next = safe_back($_POST['next'] ?? $_GET['next'] ?? '/manage');
        if ($method === 'POST') {
            $result = login(is_string($_POST['password'] ?? null) ? $_POST['password'] : '');
            if ($result === 'ok') {
                redirect($next);
            } elseif ($result === 'locked') {
                http_response_code(429);
                header('Retry-After: ' . LOGIN_IP_WINDOW);
                render_studio('login', ['error' => '너무 많이 틀렸습니다. 15분 뒤에 다시 해 주세요', 'next' => $next], '운영진 로그인');
            } else {
                http_response_code(401);
                render_studio('login', ['error' => '비밀번호가 맞지 않습니다', 'next' => $next], '운영진 로그인');
            }
        } elseif (is_admin()) {
            redirect($next);
        } else {
            render_studio('login', ['error' => null, 'next' => $next], '운영진 로그인');
        }
        return true;
    }

    if ($method === 'POST' && $path === '/logout') {
        if (csrf_ok()) {
            logout();
        }
        redirect('/');
        return true;
    }

    if ($method === 'GET' && $path === '/write') {
        require_admin_page();
        render_studio('editor', ['post' => new_post_resource(), 'draftCount' => count(drafts())], '글쓰기');
        return true;
    }

    if ($method === 'GET' && preg_match('#^/posts/(\d+)/edit$#', $path, $match)) {
        require_admin_page();
        $post = editable_post((int) $match[1]);
        if ($post === null) {
            http_response_code(404);
            render('not_found', [], 'posts', '찾을 수 없음 · doildev');
        } else {
            render_studio('editor', ['post' => post_resource($post), 'draftCount' => count(drafts())], '글 수정');
        }
        return true;
    }

    if ($method === 'POST' && preg_match('#^/posts/(\d+)/delete$#', $path, $match)) {
        if (!csrf_ok()) {
            http_response_code(403);
            echo '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요.';
            return true;
        }
        try {
            delete_post((int) $match[1]);
            $_SESSION['flash'] = '글을 지웠습니다.';
        } catch (HttpError $error) {
            $_SESSION['flash'] = $error->getMessage();
        }
        redirect(safe_back($_POST['back'] ?? '/manage'));
        return true;
    }

    // 글 관리의 '고정' / '고정 해제' (pin=1 / pin=0). 고정한 글은 메인의 Notice에 나온다
    if ($method === 'POST' && preg_match('#^/posts/(\d+)/pin$#', $path, $match)) {
        if (!csrf_ok()) {
            http_response_code(403);
            echo '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요.';
            return true;
        }
        try {
            $pin = ($_POST['pin'] ?? '') === '1';
            set_pinned((int) $match[1], $pin);
            $_SESSION['flash'] = $pin ? '글을 고정했습니다. 메인의 Notice에 나옵니다.' : '고정을 풀었습니다.';
        } catch (HttpError $error) {
            $_SESSION['flash'] = $error->getMessage();
        }
        redirect(safe_back($_POST['back'] ?? '/manage'));
        return true;
    }

    // 글 관리의 '방명록'에서 메시지 지우기 (src/guestbook.php)
    if ($method === 'POST' && preg_match('#^/guestbook/(\d+)/delete$#', $path, $match)) {
        if (!csrf_ok()) {
            http_response_code(403);
            echo '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요.';
            return true;
        }
        try {
            delete_guestbook_entry((int) $match[1]);
            $_SESSION['flash'] = '방명록 메시지를 지웠습니다.';
        } catch (HttpError $error) {
            $_SESSION['flash'] = $error->getMessage();
        }
        redirect('/manage#guestbook');
        return true;
    }

    // 글 관리의 '댓글'에서 지우기 (src/comments.php)
    if ($method === 'POST' && preg_match('#^/comments/(\d+)/delete$#', $path, $match)) {
        if (!csrf_ok()) {
            http_response_code(403);
            echo '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요.';
            return true;
        }
        try {
            delete_comment((int) $match[1]);
            $_SESSION['flash'] = '댓글을 지웠습니다.';
        } catch (HttpError $error) {
            $_SESSION['flash'] = $error->getMessage();
        }
        redirect('/manage#comments');
        return true;
    }

    // 글 관리의 '카테고리 설명'. desc[카테고리][ko|ja] = 설명
    if ($method === 'POST' && $path === '/categories') {
        if (!csrf_ok()) {
            http_response_code(403);
            echo '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요.';
            return true;
        }
        try {
            save_category_descriptions($_POST['desc'] ?? null);
            $_SESSION['flash'] = '카테고리 설명을 저장했습니다.';
        } catch (HttpError $error) {
            $_SESSION['flash'] = $error->getMessage();
        }
        redirect('/manage#categories');
        return true;
    }

    if ($method === 'GET' && $path === '/manage') {
        require_admin_page();
        $flash = $_SESSION['flash'] ?? null;
        unset($_SESSION['flash']);
        render_studio('manage', ['posts' => managed_posts(), 'flash' => $flash, 'descriptions' => category_descriptions(), 'guestbook' => guestbook_entries(1, 50), 'guestbookTotal' => guestbook_count(), 'comments' => recent_comments(50), 'commentTotal' => comment_count()], '글 관리');
        return true;
    }

    if (str_starts_with($path, '/api/')) {
        handle_api($method, $path);
        return true;
    }
    return false;
}

function handle_api(string $method, string $path): void
{
    try {
        if (!is_admin()) {
            throw new HttpError(401, '로그인이 필요합니다');
        }
        if ($method !== 'GET' && !csrf_ok()) {
            throw new HttpError(403, '보안 토큰이 맞지 않습니다. 새로고침 후 다시 시도해 주세요');
        }

        if ($path === '/api/drafts') {
            allow_methods($method, ['GET']);
            json_response(['drafts' => array_map(fn($draft) => [
                'id' => (int) $draft['id'],
                'title' => $draft['title'],
                'updated_at' => $draft['updated_at'],
            ], drafts())]);
            return;
        }

        if ($path === '/api/uploads') {
            allow_methods($method, ['POST']);
            if (!$_FILES && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
                throw new HttpError(413, '사진은 10MB까지 올릴 수 있습니다', 'file'); // 서버 한도를 넘으면 PHP가 파일을 버린다
            }
            json_response(store_upload($_FILES['file'] ?? null), 201);
            return;
        }

        if ($path === '/api/posts') {
            allow_methods($method, ['POST']);
            $id = save_post(null, validate_post_input(json_body()));
            json_response(post_resource(editable_post($id)), 201);
            return;
        }

        if (preg_match('#^/api/posts/(\d+)$#', $path, $match)) {
            $id = (int) $match[1];
            allow_methods($method, ['GET', 'PUT', 'DELETE']);
            if ($method === 'GET') {
                $post = editable_post($id) ?? throw new HttpError(404, '글을 찾을 수 없습니다');
                json_response(post_resource($post));
            } elseif ($method === 'PUT') {
                save_post($id, validate_post_input(json_body()));
                json_response(post_resource(editable_post($id)));
            } else {
                delete_post($id);
                http_response_code(204);
            }
            return;
        }

        throw new HttpError(404, '없는 API 주소입니다');
    } catch (HttpError $error) {
        json_response(array_filter(['error' => $error->getMessage(), 'field' => $error->field]), $error->status);
    } catch (Throwable $error) {
        error_log($error->getMessage());
        json_response(['error' => '서버에서 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요'], 500);
    }
}

function allow_methods(string $method, array $allowed): void
{
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        throw new HttpError(405, "이 주소는 " . implode(', ', $allowed) . "만 받습니다");
    }
}

function json_body(): mixed
{
    if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
        throw new HttpError(415, 'JSON(Content-Type: application/json)으로 보내 주세요');
    }
    $body = json_decode(file_get_contents('php://input'), true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new HttpError(400, 'JSON 형식이 올바르지 않습니다');
    }
    return $body;
}

// 로그인하지 않았으면 로그인 화면으로 보내고, 로그인 뒤 원래 주소로 돌아오게 한다
function require_admin_page(): void
{
    if (!is_admin()) {
        redirect('/login?next=' . rawurlencode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)));
        exit;
    }
}

function redirect(string $to): void
{
    header('Location: ' . $to, true, 303);
}

function new_post_resource(): array
{
    return [
        'id' => null, 'title' => '', 'body' => '', 'html' => '',
        'category' => array_key_first(CATEGORY_NAMES), 'lang' => lang(), 'visibility' => 'public', 'status' => 'draft', 'tags' => [],
        'created_at' => null, 'updated_at' => null, 'url' => null,
    ];
}
