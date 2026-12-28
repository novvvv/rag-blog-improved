<?php
// 블로그 공통 코드: DB 연결, 게시글 조회, 화면 그리기, RAG 서버 호출.
// public/index.php(웹 요청)와 bin/*.php(명령)가 이 파일 하나만 불러 쓴다.

const ROOT = __DIR__ . '/..';
date_default_timezone_set('Asia/Seoul');

require __DIR__ . '/markdown.php'; // 글 본문 형식 (제한된 마크다운 → HTML, 글자만)
require __DIR__ . '/auth.php';     // 운영진 로그인, CSRF
require __DIR__ . '/posts.php';    // 글쓰기: 표, 저장·삭제, 태그, 사진, 챗봇 인덱스
require __DIR__ . '/write.php';
require __DIR__ . '/likes.php';    // 글 좋아요
require __DIR__ . '/guestbook.php'; // 방명록
require __DIR__ . '/comments.php';  // 글 댓글
require __DIR__ . '/i18n.php';     // 한국어 ↔ 일본어 화면 글자 (미니멀 디자인)
require __DIR__ . '/about.php';    // 메인의 논문·수상 목록    // 글쓰기 화면과 API의 주소

// ── 게시글 ─────────────────────────────────────────────
// page에는 어느 카테고리의 글인지 적는다.
//   공개:   notice(Notice 공지), study(Study 스터디), infra(Study / Infra), cs(Interview 기술면접), backend(Interview / Backend), cs_infra(Interview / Infra),
//           project(Project 개인 프로젝트 개발 일지), observer(Project / Observer), ai(AI Workflow: Claude 등 AI로 일하는 법. 화면에서는 이름 앞에 주황 별),
//           troubleshooting(Troubleshooting 문제 해결 기록), algorithm(Algorithm 문제 풀이), research(Research 논문·연구 기록)
//   비공개: user_data(회원 명부), cartel(운영진 게시판)
// 무엇이 비공개 정보인지는 README.md의 '보호 대상 정보' 표를 따른다.
// 글쓰기로 생긴 상태도 있다: status(published 발행 / draft 임시저장), visibility(public 전체 공개 / private 비공개).
// lang(ko / ja)은 글의 언어. 한국어판과 일본어판은 카테고리는 같고 글은 따로라, 목록은 지금 보는 판의 언어 글만 보여준다.
// 방문객에게는 '발행 + 전체 공개 + 공개 카테고리' 글만 보인다. 표 구조는 blog/README.md의 ERD.

const PROTECTED_PAGES = ['user_data', 'cartel'];                               // 블로그 화면에 보여주지 않는 비공개 카테고리
const CATEGORY_NAMES = ['notice' => 'Notice', 'study' => 'Study', 'infra' => 'Infra', 'cs' => 'Interview', 'backend' => 'Backend', 'cs_infra' => 'Infra', 'project' => 'Project', 'observer' => 'Observer', 'ai' => 'AI Workflow', 'troubleshooting' => 'Troubleshooting', 'algorithm' => 'Algorithm', 'research' => 'Research']; // 화면에 보이는 카테고리 이름 (영어라 한국어판·일본어판 같음). 이 순서대로 나온다. 하위는 상위 바로 뒤에
const CATEGORY_PARENTS = ['infra' => 'study', 'backend' => 'cs', 'cs_infra' => 'cs', 'observer' => 'project']; // 하위 카테고리 → 상위. ?category=cs 는 하위(Backend, Infra) 글까지 보여준다
// 카테고리 이름 앞에 붙이는 그림 (블로그 화면에서만. 글쓰기·관리 화면은 이름만). AI Workflow: Claude 느낌의 주황 별
const CATEGORY_ICONS = [
    'ai' => '<svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#d97757" d="M12.50 11.00L13.20 2.60A1.2 1.2 0 0 0 10.80 2.60L11.50 11.00ZM12.94 11.40L16.84 6.28A1.2 1.2 0 0 0 14.78 5.04L12.09 10.89ZM13.11 11.89L20.27 8.25A1.2 1.2 0 0 0 19.00 6.21L12.58 11.05ZM12.98 12.53L19.75 13.47A1.2 1.2 0 0 0 19.84 11.07L13.02 11.54ZM12.65 12.91L19.91 17.57A1.2 1.2 0 0 0 21.04 15.45L13.12 12.03ZM12.09 13.11L14.68 18.79A1.2 1.2 0 0 0 16.74 17.55L12.94 12.60ZM11.48 12.99L10.64 21.18A1.2 1.2 0 0 0 13.04 21.22L12.48 13.01ZM11.08 12.63L7.07 18.42A1.2 1.2 0 0 0 9.17 19.58L11.95 13.12ZM10.89 12.11L3.39 15.96A1.2 1.2 0 0 0 4.66 18.00L11.42 12.95ZM11.01 11.48L4.42 10.67A1.2 1.2 0 0 0 4.38 13.07L10.99 12.48ZM11.37 11.08L4.89 6.68A1.2 1.2 0 0 0 3.72 8.78L10.88 11.95ZM11.95 10.88L9.07 4.25A1.2 1.2 0 0 0 6.98 5.41L11.08 11.37ZM14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12Z"/></svg>',
];
// 하위 이름은 겹칠 수 있다(Study / Infra, Interview / Infra). 그래서 글 묶음은 이름이 아니라 키(page)로 나눈다

// 이 카테고리($page)의 글이 $category 목록에 들어가는지 (같거나, $category의 하위)
function category_in(string $page, string $category): bool
{
    return $page === $category || (CATEGORY_PARENTS[$page] ?? null) === $category;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO('sqlite:' . (getenv('BLOG_DB') ?: ROOT . '/storage/blog.sqlite3')); // BLOG_DB = 시험용 다른 DB
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $pdo->exec("CREATE TABLE IF NOT EXISTS posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            page TEXT NOT NULL,
            lang TEXT NOT NULL DEFAULT 'ko' CHECK (lang IN ('ko', 'ja')),
            created_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
            visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
            updated_at TEXT,
            slug TEXT,
            pinned_at TEXT
        )");
        migrate($pdo); // 글쓰기 기능 전에 만든 DB에 빠진 열과 표를 더한다 (posts.php)
    }
    return $pdo;
}

// 화면에 보여줄 글만 고르는 조건 (발행 + 전체 공개 + 비공개 카테고리 제외)
function visible_condition(): string
{
    return "status = 'published' AND visibility = 'public' AND page NOT IN ('" . implode("', '", PROTECTED_PAGES) . "')";
}

// 목록에 넣을 글: 화면에 보여줄 글 중 이 언어($lang)로 쓴 글만. 글 하나를 여는 것(find_visible_post)은 언어와 상관없다
function listed_condition(string $lang): string
{
    return visible_condition() . ' AND lang = ' . db()->quote($lang);
}

// 카테고리별 글 목록 (지금 보는 판의 언어 글만). 각 카테고리 안에서는 최신 글부터.
// $filter로 좁힐 수 있다: ['category' => 'study'] 그 카테고리만, ['month' => '2026-09'] 그 달의 글만
function posts_by_category(array $filter = []): array
{
    $sections = [];
    $where = '';
    $args = [];
    if (isset($filter['month'])) {
        $where .= " AND strftime('%Y-%m', created_at) = ?";
        $args[] = $filter['month'];
    }
    if (isset($filter['tag'])) {
        $where .= ' AND id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.name = ?)';
        $args[] = $filter['tag'];
    }
    $query = db()->prepare('SELECT * FROM posts WHERE ' . listed_condition(lang()) . " AND page = ?$where ORDER BY created_at DESC, id DESC");
    foreach (array_keys(CATEGORY_NAMES) as $page) {
        if (isset($filter['category']) && !category_in($page, $filter['category'])) {
            continue;
        }
        $query->execute([$page, ...$args]);
        $sections[$page] = $query->fetchAll();
    }
    return $sections;
}

// 주소의 ?category=study, ?month=2026-09, ?tag=해커톤 을 검사해서 올바른 값만 남긴다
function list_filter(array $query): array
{
    $filter = [];
    if (is_string($query['category'] ?? null) && isset(CATEGORY_NAMES[$query['category']])) {
        $filter['category'] = $query['category'];
    }
    if (is_string($query['month'] ?? null) && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $query['month'])) {
        $filter['month'] = $query['month'];
    }
    if (is_string($query['tag'] ?? null) && trim($query['tag']) !== '' && mb_strlen($query['tag']) <= MAX_TAG_LENGTH) {
        $filter['tag'] = trim($query['tag']);
    }
    return $filter;
}

// 같은 카테고리·같은 언어에서 바로 앞뒤 글 → ['newer' => 글 또는 null, 'older' => 글 또는 null]
function adjacent_posts(array $post): array
{
    $base = 'SELECT * FROM posts WHERE ' . listed_condition($post['lang']) . ' AND page = ? AND ';
    $newer = db()->prepare($base . '(created_at > ? OR (created_at = ? AND id > ?)) ORDER BY created_at ASC, id ASC LIMIT 1');
    $older = db()->prepare($base . '(created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT 1');
    $args = [$post['page'], $post['created_at'], $post['created_at'], $post['id']];
    $newer->execute($args);
    $older->execute($args);
    return ['newer' => $newer->fetch() ?: null, 'older' => $older->fetch() ?: null];
}

// 카테고리별 글 수 → ['notice' => 10, 'study' => 15]
function category_counts(): array
{
    $counts = array_fill_keys(array_keys(CATEGORY_NAMES), 0);
    foreach (db()->query('SELECT page, COUNT(*) AS count FROM posts WHERE ' . listed_condition(lang()) . ' GROUP BY page') as $row) {
        if (isset($counts[$row['page']])) {
            $counts[$row['page']] = (int) $row['count'];
        }
    }
    return $counts;
}

// 글 하나. 방문객이 볼 수 없는 글(임시저장, 비공개, 비공개 카테고리)이면 없는 글처럼 null을 돌려준다.
// 운영진은 자기가 '비공개'로 발행한 글도 본다 (화면에 비공개 표시)
// $key가 숫자면 글 번호(예전 주소 /posts/31), 글자면 주소 이름(slug)으로 찾는다
function find_visible_post(int|string $key): ?array
{
    $condition = is_admin()
        ? "status = 'published' AND page NOT IN ('" . implode("', '", PROTECTED_PAGES) . "')"
        : visible_condition();
    $query = db()->prepare("SELECT * FROM posts WHERE $condition AND " . (is_int($key) ? 'id' : 'slug') . ' = ?');
    $query->execute([$key]);
    return $query->fetch() ?: null;
}

// 화면에 쓰는 카테고리 이름 (HTML): 그림이 있으면 그림 + 이름
function category_label(string $page): string
{
    return (CATEGORY_ICONS[$page] ?? '') . h(category_name($page));
}

// 카테고리 설명 (글 관리에서 적는다). [카테고리 => [언어 => 설명]]
function category_descriptions(): array
{
    $all = [];
    foreach (db()->query('SELECT page, lang, body FROM category_descriptions') as $row) {
        $all[$row['page']][$row['lang']] = $row['body'];
    }
    return $all;
}

// 그 언어판 카테고리 목록 화면에 낼 설명. 없으면 null
function category_description(string $page, string $lang): ?string
{
    $query = db()->prepare('SELECT body FROM category_descriptions WHERE page = ? AND lang = ?');
    $query->execute([$page, $lang]);
    $body = $query->fetchColumn();
    return $body === false ? null : $body;
}

// 글 화면 주소. 발행한 글은 제목으로 만든 이름(posts.php의 slugify), 아직 이름이 없으면 번호
function post_url(array $post): string
{
    return '/posts/' . rawurlencode((string) ($post['slug'] ?? $post['id']));
}

// 같은 카테고리·같은 언어의 다른 최신 글 6개 (글 화면 오른쪽 '다른 글')
function other_posts(array $post): array
{
    $query = db()->prepare('SELECT * FROM posts WHERE ' . listed_condition($post['lang'])
        . ' AND page = ? AND id != ? ORDER BY created_at DESC, id DESC LIMIT 6');
    $query->execute([$post['page'], $post['id']]);
    return $query->fetchAll();
}

// 하위 카테고리는 상위까지 붙여서: 'Interview / Backend'
function category_name(string $page): string
{
    $name = CATEGORY_NAMES[$page] ?? $page;
    return isset(CATEGORY_PARENTS[$page]) ? category_name(CATEGORY_PARENTS[$page]) . ' / ' . $name : $name;
}

// ── 화면 ──────────────────────────────────────────────

// HTML에 넣기 전에 특수문자를 바꾼다 (XSS 방지). 화면에 찍는 값은 전부 이걸 거친다
function h(?string $text): string
{
    return htmlspecialchars($text ?? '', ENT_QUOTES, 'UTF-8');
}

function format_date(string $datetime): string
{
    return date('Y.m.d', strtotime($datetime));
}

// 목록에 보여줄 요약: 본문 기호를 빼고, 공백을 한 칸으로 줄이고 110자에서 자른다 (자르면 끝에 ...)
function summary(string $text, int $length = 110): string
{
    $text = trim(preg_replace('/\s+/u', ' ', plain_text($text)));
    return mb_strlen($text) > $length ? mb_substr($text, 0, $length - 3) . '...' : $text;
}

// ── 화면 설정 (디자인, 테마) ────────────────────────────
// 디자인은 미니멀 하나로 고정한다 (설정 창은 뺐다). 레트로·레코드는 코드만 남겨 두었다: 되살리려면 design()이 쿠키를 다시 읽게 한다.
// 테마는 메뉴의 해·달 버튼으로 라이트 ↔ 다크를 바꾸고 쿠키(theme)에 저장한다. 처음 온 사람은 다크.
// 디자인마다 views/<디자인>/ 폴더에 화면 파일이, public/<디자인>.css 에 스타일이 따로 있다.

const DESIGNS = ['minimal' => '미니멀', 'retro' => '레트로', 'record' => '레코드']; // 첫 번째가 기본값
const THEMES = ['light' => '라이트', 'dark' => '다크'];

function setting(string $name, array $choices): string
{
    $value = $_COOKIE[$name] ?? '';
    return is_string($value) && isset($choices[$value]) ? $value : array_key_first($choices);
}

function design(): string
{
    return 'minimal'; // 숨김: setting('design', DESIGNS)
}

function theme(): string
{
    $value = $_COOKIE['theme'] ?? '';
    return is_string($value) && isset(THEMES[$value]) ? $value : 'dark'; // 처음 온 사람은 다크
}

// 설정을 저장한 뒤 돌아갈 주소. 다른 사이트로 보내지 않도록 이 사이트 안의 경로만 받는다
function safe_back(?string $path): string
{
    return is_string($path) && preg_match('#^/(?![/\\\\])[^\s]*$#', $path) ? $path : '/';
}

// ── 레코드 표기 (레코드 디자인) ────────────────────────
// 카테고리 = 레코드의 면(A, B …), 글 = 트랙. 각 면 안에서 최신 글이 1번 트랙이다.
// 트랙 길이 자리에는 글을 읽는 데 걸리는 시간을 적는다 (1분에 500자)

function side_letter(string $page): string
{
    $index = array_search($page, array_keys(CATEGORY_NAMES), true);
    return $index === false ? '?' : chr(65 + $index);
}

// ['code' => 'A3', 'number' => 3, 'total' => 10]
function track_info(array $post): array
{
    $count = db()->prepare('SELECT COUNT(*) FROM posts WHERE ' . listed_condition($post['lang']) . ' AND page = ?');
    $count->execute([$post['page']]);
    $newer = db()->prepare('SELECT COUNT(*) FROM posts WHERE ' . listed_condition($post['lang'])
        . ' AND page = ? AND (created_at > ? OR (created_at = ? AND id > ?))');
    $newer->execute([$post['page'], $post['created_at'], $post['created_at'], $post['id']]);
    $number = (int) $newer->fetchColumn() + 1;
    return ['code' => side_letter($post['page']) . $number, 'number' => $number, 'total' => (int) $count->fetchColumn()];
}

function read_seconds(string $text): int
{
    return max(10, (int) ceil(mb_strlen(preg_replace('/\s+/u', '', plain_text($text))) / 500 * 60));
}

function format_duration(int $seconds): string
{
    return sprintf('%d:%02d', intdiv($seconds, 60), $seconds % 60);
}

// 블로그식 읽는 시간: "1분" (1분 미만도 1분으로)
function read_minutes(string $text): string
{
    return max(1, (int) ceil(read_seconds($text) / 60)) . '분';
}

// ── 사이드바 (미니멀·레코드 디자인) ─────────────────────

// 최근 글 몇 개 (카테고리 상관없이 최신순)
function recent_posts(int $limit = 5): array
{
    $query = db()->prepare('SELECT * FROM posts WHERE ' . listed_condition(lang()) . ' ORDER BY created_at DESC, id DESC LIMIT ?');
    $query->execute([$limit]);
    return $query->fetchAll();
}

// 월별 보관함: [['month' => '2026-09', 'count' => 5], ...] 최신 달부터
function archive_months(): array
{
    return db()->query("SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS count FROM posts WHERE "
        . listed_condition(lang()) . ' GROUP BY month ORDER BY month DESC')->fetchAll();
}

function format_month(string $month): string
{
    [$year, $number] = explode('-', $month);
    return lang() === 'ja' ? $year . '年' . (int) $number . '月' : $year . '년 ' . (int) $number . '월';
}

// 정적 파일 주소에 수정 시각을 붙인다. 파일을 고치면 주소가 바뀌어 브라우저가 옛 캐시를 쓰지 않는다
function asset(string $path): string
{
    $file = ROOT . '/public' . $path;
    return is_file($file) ? $path . '?v=' . filemtime($file) : $path;
}

// views/<디자인>/<이름>.php 를 그린 뒤 같은 폴더 layout.php 안의 $content 자리에 끼운다.
// $current는 머리말에서 어느 메뉴를 강조할지 ('posts' 또는 'chat')
function render(string $view, array $vars, string $current, ?string $title = null): void
{
    $design = design();
    $theme = theme();
    extract($vars);
    ob_start();
    require __DIR__ . "/views/$design/$view.php";
    $content = ob_get_clean();
    $title = $title ?? 'doildev';
    $own = is_admin(); // _analytics.php에서 쓴다. 로그인 확인은 세션을 열기 때문에 화면을 내보내기 전에 한다
    require __DIR__ . "/views/$design/layout.php";
}

// 글쓰기 화면들(편집기 · 로그인 · 글 관리): 블로그 디자인과 상관없이 views/studio/ 의 같은 틀로 그린다
function render_studio(string $view, array $vars, string $title): void
{
    $theme = theme();
    extract($vars);
    ob_start();
    require __DIR__ . "/views/studio/$view.php";
    $content = ob_get_clean();
    require __DIR__ . '/views/studio/layout.php';
}

function json_response($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
}

// ── RAG 서버 ──────────────────────────────────────────
// RAG 서버(../rag 폴더, 기본 3001번 포트)와 통신하는 창구.
// 블로그는 검색이나 LLM을 직접 다루지 않고, 전부 RAG 서버에 맡긴다.

function rag_url(): string
{
    return getenv('RAG_URL') ?: 'http://localhost:3001';
}

// 챗봇을 쓸지. RAG 서버 없이 블로그만 배포할 때 CHAT=0 으로 끄면 메뉴의 '챗봇'이 사라지고 /chat, /filter 는 없는 주소(404)가 된다
function chat_enabled(): bool
{
    return getenv('CHAT') !== '0';
}

// MLOps 대시보드 주소. ./run.sh --mlops 로 켰을 때만 run.sh가 ADMIN_URL을 넘겨 주고, 그때만 메뉴에 '대시보드'가 보인다
function admin_url(): ?string
{
    $url = getenv('ADMIN_URL');
    return is_string($url) && preg_match('#^https?://[^\s"<>]+$#', $url) ? $url : null;
}

// 방문 통계(GA4)의 측정 ID. 배포할 때만 GA_ID를 넣는다 (compose.yaml). 없으면 통계 코드가 화면에 나오지 않는다
function ga_id(): ?string
{
    $id = getenv('GA_ID');
    return is_string($id) && preg_match('/^G-[A-Z0-9]+$/D', $id) ? $id : null;
}

// 질문 → ['blocked' => true/false, 'answer' => '...', 'sources' => [...]]
function rag_chat(string $question): array
{
    return rag_request('/chat', ['question' => $question]);
}

// 글 목록을 RAG 서버로 보내 검색 인덱스를 처음부터 다시 만든다 → ['chunks' => 조각 수]
function rag_sync(array $documents): array
{
    return rag_request('/documents/sync', ['documents' => $documents]);
}

function rag_request(string $path, array $body): array
{
    return post_json(rag_url() . $path, $body, [], 300);
}

// ── 탐지 필터 스위치 (시연용) ──────────────────────────
// 챗봇 화면에서 필터가 켜져 있는지 보여 주고, FILTER_SWITCH=1로 켠 블로그에서만 켜고 끌 수 있게 한다.
// (보안 필터를 방문객이 끌 수 있으면 안 되므로 기본은 보기만 가능. run.sh는 시연용으로 1을 넣어 켠다)

function filter_switchable(): bool
{
    return getenv('FILTER_SWITCH') === '1';
}

// 질문 필터(enabled)와 답변 검사(output_check) 두 단계의 상태. $changes를 주면 바꾼 뒤의 상태
// → ['available', 'enabled', 'output_available', 'output_check', 'switchable' => 이 화면에서 바꿀 수 있는지]
function rag_filter(?array $changes = null): array
{
    $state = $changes === null
        ? get_json(rag_url() . '/filter', 5)
        : post_json(rag_url() . '/filter', $changes, [], 5);
    $result = ['switchable' => filter_switchable(), 'model' => is_string($state['model'] ?? null) ? $state['model'] : null];
    foreach (['available', 'enabled', 'output_available', 'output_check'] as $key) {
        $result[$key] = (bool) ($state[$key] ?? false);
    }
    return $result;
}

function get_json(string $url, int $timeout): array
{
    $response = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => $timeout, 'ignore_errors' => true]]));
    if ($response === false) {
        throw new RuntimeException("연결 실패: $url");
    }
    return json_decode($response, true, 512, JSON_THROW_ON_ERROR);
}

// JSON을 POST로 보내고 JSON 응답을 배열로 돌려준다. 연결 실패나 200번대가 아닌 응답이면 예외를 던진다
function post_json(string $url, array $body, array $headers, int $timeout): array
{
    $context = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => implode("\r\n", array_merge(['Content-Type: application/json'], $headers)),
        'content' => json_encode($body, JSON_UNESCAPED_UNICODE),
        'timeout' => $timeout,
        'ignore_errors' => true, // 400·500번대 응답도 본문을 읽어서 아래에서 직접 판단한다
    ]]);
    $response = @file_get_contents($url, false, $context);
    if ($response === false) {
        throw new RuntimeException("연결 실패: $url");
    }
    $status = (int) (explode(' ', $http_response_header[0] ?? '')[1] ?? 0);
    if ($status < 200 || $status >= 300) {
        throw new RuntimeException("요청 실패 ($status): $response");
    }
    return json_decode($response, true, 512, JSON_THROW_ON_ERROR);
}
