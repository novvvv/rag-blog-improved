<?php
// 블로그의 모든 요청이 들어오는 입구. 주소를 보고 어떤 화면을 그릴지 정한다.
// 실행: php -S localhost:3000 -t blog/public blog/public/index.php

require __DIR__ . '/../src/app.php';
set_time_limit(0); // RAG 서버가 답을 만드는 데 오래 걸릴 수 있으므로 시간 제한을 끈다

$method = $_SERVER['REQUEST_METHOD'];
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

// style.css, chat.js 같은 파일은 PHP를 거치지 않고 그대로 보낸다 (php -S 내장 서버 전용 규칙)
if (PHP_SAPI === 'cli-server' && $path !== '/' && is_file(__DIR__ . $path)) {
    return false;
}

// 글쓰기 화면(/login, /write, /posts/:id/edit, /manage …)과 글쓰기 API(/api/…)는 src/write.php가 맡는다
if (handle_write_routes($method, $path)) {
    return;
}

// 챗봇을 끈 배포(CHAT=0)에서는 챗봇 화면과 필터 설정 주소를 없는 주소로 만든다
if (!chat_enabled() && ($path === '/chat' || $path === '/filter' || str_starts_with($path, '/filter/'))) {
    http_response_code(404);
    render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
    return;
}

// GET /  글 목록. 카테고리별로 묶고, 각 카테고리 안에서는 최신 글부터
//        ?category=study 는 그 카테고리만, ?month=2026-09 는 그 달의 글만, ?tag=해커톤 은 그 태그의 글만 보여준다
if ($method === 'GET' && $path === '/') {
    $filter = list_filter($_GET);
    render('index', ['sections' => posts_by_category($filter), 'filter' => $filter], 'posts');

// GET /posts  전체 글 (달별 목록). 메인은 Notice · Recent만 보여 주고, 카테고리 창의 'All'이 여기로 온다
} elseif ($method === 'GET' && $path === '/posts') {
    render('index', ['sections' => posts_by_category(), 'filter' => ['all' => true]], 'posts', 'All Posts · doildev');

// GET /posts/:slug  글 하나. 주소는 제목으로 만든 이름 (src/posts.php의 slugify)
// 예전 번호 주소(/posts/31)는 새 주소로 영구 이동(301)시킨다: 공유한 링크와 검색 결과가 새 주소로 옮겨 간다
// 방문객이 볼 수 없는 글(비공개 카테고리, 임시저장, 비공개)은 없는 글(404)로 처리한다
} elseif ($method === 'GET' && preg_match('#^/posts/([^/]+)$#', $path, $match)) {
    $post = find_visible_post(ctype_digit($match[1]) ? (int) $match[1] : $match[1]);
    if ($post === null) {
        http_response_code(404);
        render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
    } elseif (ctype_digit($match[1]) && $post['slug'] !== null) {
        header('Location: ' . post_url($post), true, 301);
    } else {
        render('show', ['post' => $post, 'others' => other_posts($post), 'adjacent' => adjacent_posts($post)], 'posts', $post['title']);
    }

// POST /posts/:id/like  좋아요 누르기·취소 (src/likes.php). 요청 { "liked": true } → { "liked": true, "count": 3 }
} elseif ($method === 'POST' && preg_match('#^/posts/(\d+)/like$#', $path, $match)) {
    try {
        if (!same_origin()) {
            throw new HttpError(403, '이 사이트에서만 누를 수 있습니다');
        }
        $body = json_body();
        if (!is_array($body) || !is_bool($body['liked'] ?? null)) {
            throw new HttpError(400, 'liked(true/false)가 필요합니다');
        }
        json_response(set_like((int) $match[1], $body['liked']));
    } catch (HttpError $error) {
        json_response(['error' => $error->getMessage()], $error->status);
    }

// POST /posts/:id/comments  댓글 남기기 (src/comments.php. 폼: body, name) → 303 그 글#c-번호. 틀리면 같은 글 화면에 안내와 적던 댓글 (400 · 403 · 429)
} elseif ($method === 'POST' && preg_match('#^/posts/(\d+)/comments$#', $path, $match)) {
    handle_comment_post((int) $match[1]);

// GET /guestbook  방명록 (src/guestbook.php). ?page=2 … 이전 메시지
// POST /guestbook  남기기 (폼: body, name) → 303 /guestbook?sent=1. 틀리면 같은 화면에 안내와 적던 글 (400 · 403 · 429)
} elseif ($path === '/guestbook' && ($method === 'GET' || $method === 'POST')) {
    if (is_file(__DIR__ . '/../src/views/' . design() . '/guestbook.php')) {
        handle_guestbook($method);
    } else {
        http_response_code(404);
        render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
    }

// GET /about  소개글·논문·수상 (미니멀 디자인에만 있는 화면. 다른 디자인은 메뉴에 없고 주소로 와도 404)
} elseif ($method === 'GET' && $path === '/about') {
    if (is_file(__DIR__ . '/../src/views/' . design() . '/about.php')) {
        render('about', [], 'about', 'About · doildev');
    } else {
        http_response_code(404);
        render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
    }

// GET /chat  챗봇 화면
} elseif ($method === 'GET' && $path === '/chat') {
    render('chat', [], 'chat', '챗봇 · doildev');

// POST /chat  요청 본문: { "question": "스터디 언제야?" }
// 질문을 RAG 서버에 그대로 넘기고, 받은 답을 화면(chat.js)에 돌려준다
} elseif ($method === 'POST' && $path === '/chat') {
    $question = json_decode(file_get_contents('php://input'), true)['question'] ?? '';
    if (!is_string($question) || trim($question) === '') {
        json_response(['error' => 'question이 필요합니다'], 400);
    } else {
        try {
            json_response(rag_chat($question));
        } catch (Throwable $error) {
            error_log($error->getMessage());
            json_response([
                'blocked' => false,
                'answer' => '챗봇 서버(rag)에 연결하지 못했어요. rag 서버가 켜져 있는지 확인해 주세요.',
            ], 503);
        }
    }

// GET /lang?to=ja&back=/posts/3  메뉴의 '日本語 / 한국어' 버튼. 고른 언어를 쿠키에 저장하고 원래 화면으로 돌아간다 (src/i18n.php)
} elseif ($method === 'GET' && $path === '/lang') {
    $to = $_GET['to'] ?? null;
    if (is_string($to) && isset(LANGS[$to])) {
        setcookie('lang', $to, ['expires' => time() + 365 * 24 * 60 * 60, 'path' => '/', 'samesite' => 'Lax']);
    }
    header('Location: ' . safe_back(is_string($_GET['back'] ?? null) ? $_GET['back'] : null), true, 303);

// POST /settings  설정 창(views/settings.php)에서 고른 디자인·테마를 쿠키에 저장하고 원래 화면으로 돌아간다
} elseif ($method === 'POST' && $path === '/settings') {
    $options = ['expires' => time() + 365 * 24 * 60 * 60, 'path' => '/', 'samesite' => 'Lax'];
    foreach (['design' => DESIGNS, 'theme' => THEMES] as $name => $choices) {
        $value = $_POST[$name] ?? null;
        if (is_string($value) && isset($choices[$value])) {
            setcookie($name, $value, $options);
        }
    }
    header('Location: ' . safe_back($_POST['back'] ?? null), true, 303);

// GET /filter   챗봇 화면의 보안 필터 표시 → { "available", "enabled", "output_available", "output_check", "switchable" }
// POST /filter  요청 본문: { "enabled": 질문 필터, "output_check": 답변 검사 } (true|false, 하나만 보내도 된다).
//               FILTER_SWITCH=1로 켠 블로그(시연용)에서만 받는다
} elseif ($path === '/filter' && ($method === 'GET' || $method === 'POST')) {
    try {
        if ($method === 'GET') {
            json_response(rag_filter());
        } elseif (!filter_switchable()) {
            json_response(['error' => '이 블로그에서는 필터를 켜고 끌 수 없습니다 (FILTER_SWITCH=1)'], 403);
        } elseif (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
            json_response(['error' => 'JSON으로 보내 주세요'], 415); // 다른 사이트의 폼이 몰래 끄지 못하게
        } else {
            $body = json_decode(file_get_contents('php://input'), true);
            $changes = is_array($body) ? array_intersect_key($body, ['enabled' => 1, 'output_check' => 1, 'model' => 1]) : [];
            $badSwitch = array_filter(array_diff_key($changes, ['model' => 1]), fn($v) => !is_bool($v));
            $badModel = isset($changes['model']) && (!is_string($changes['model']) || !preg_match('/^[a-z0-9_]{1,40}$/', $changes['model']));
            if ($changes === [] || $badSwitch || $badModel) {
                json_response(['error' => 'enabled, output_check는 true/false, model은 모델 이름이어야 합니다'], 400);
            } else {
                try {
                    json_response(rag_filter($changes));
                } catch (RuntimeException $error) {
                    // RAG 서버가 거절한 경우(예: 이 컴퓨터에 없는 모델) → 지금 상태를 그대로 돌려준다
                    if (!str_contains($error->getMessage(), '(409)')) {
                        throw $error;
                    }
                    json_response(rag_filter() + ['error' => '고를 수 없는 설정입니다 (이 컴퓨터에 없는 모델 등)'], 409);
                }
            }
        }
    } catch (Throwable $error) {
        error_log($error->getMessage());
        json_response(['available' => false, 'enabled' => false, 'output_available' => false, 'output_check' => false,
            'switchable' => false, 'error' => 'RAG 서버에 연결하지 못했어요'], 503);
    }

// GET /filter/models     챗봇 화면의 '탐지 모델' 고르는 칸 → { "models": [{id, name, note, ours, available, threshold, benchmark}], "model" }
// GET /filter/benchmark  ?model=prompt_guard_2 → 그 모델의 방어율 (챌린지셋 공격 50 · 정상 50). 처음 한 번은 몇십 초 걸릴 수 있다
} elseif ($method === 'GET' && ($path === '/filter/models' || $path === '/filter/benchmark')) {
    try {
        $query = $path === '/filter/benchmark' ? '?model=' . rawurlencode(is_string($_GET['model'] ?? null) ? $_GET['model'] : '') : '';
        json_response(get_json(rag_url() . $path . $query, 300));
    } catch (Throwable $error) {
        error_log($error->getMessage());
        json_response(['models' => [], 'error' => '탐지 서버에 연결하지 못했어요'], 503);
    }

// GET /up  서버가 살아 있는지 확인용 (200이면 정상)
} elseif ($method === 'GET' && $path === '/up') {
    echo 'OK';

} else {
    http_response_code(404);
    render('not_found', [], 'posts', t('찾을 수 없음') . ' · doildev');
}
