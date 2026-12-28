<?php
// 글쓰기: 표 만들기(마이그레이션), 저장·삭제, 태그, 사진 올리기, 챗봇 검색 인덱스 다시 만들기.
// 표 구조와 그렇게 정한 이유는 blog/README.md의 'ERD'. 화면·API는 public/index.php, 편집기는 public/editor.js.

const POST_STATUSES = ['published' => '발행', 'draft' => '임시저장'];
const VISIBILITIES = ['public' => '전체 공개', 'private' => '비공개'];
const MAX_TITLE = 100;        // 글자
const MAX_SLUG = 80;          // 글 주소(/posts/제목)에 쓰는 이름의 글자 수
const MAX_BODY = 50000;       // 글자 (마크다운 기준)
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 20;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_CATEGORY_DESCRIPTION = 200; // 카테고리 설명 글자 수
const MAX_UPLOAD_PIXELS = 40_000_000;
const MAX_IMAGE_WIDTH = 2000; // 더 크면 줄여서 저장
const UPLOAD_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'];

// 요청을 그 자리에서 끝내야 할 때 (상태 코드 + 사용자에게 보일 문장 + 어느 칸이 틀렸는지)
class HttpError extends RuntimeException
{
    public function __construct(public int $status, string $message, public ?string $field = null)
    {
        parent::__construct($message);
    }
}

// ── 표 만들기 ──────────────────────────────────────────
// 처음 만든 DB에는 전체 표를, 글쓰기 기능 전의 DB에는 빠진 열과 표만 더한다 (기존 글은 '발행·전체 공개'가 된다)

function migrate(PDO $pdo): void
{
    $pdo->exec('PRAGMA foreign_keys = ON');
    $columns = array_column($pdo->query('PRAGMA table_info(posts)')->fetchAll(), 'name');
    $add = [
        'status' => "ALTER TABLE posts ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft'))",
        'visibility' => "ALTER TABLE posts ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private'))",
        'updated_at' => 'ALTER TABLE posts ADD COLUMN updated_at TEXT',
        'lang' => "ALTER TABLE posts ADD COLUMN lang TEXT NOT NULL DEFAULT 'ko' CHECK (lang IN ('ko', 'ja'))", // 글의 언어: 한국어판·일본어판 목록이 따로 (기존 글은 한국어)
        'slug' => 'ALTER TABLE posts ADD COLUMN slug TEXT', // 글 주소 /posts/제목. 발행할 때 정한다 (임시저장 글은 NULL)
        'pinned_at' => 'ALTER TABLE posts ADD COLUMN pinned_at TEXT', // 글 관리에서 '고정'한 시각. 고정한 글은 메인의 Notice에 나온다 (아니면 NULL)
    ];
    foreach ($add as $column => $sql) {
        if (!in_array($column, $columns, true)) {
            $pdo->exec($sql);
        }
    }
    // 주소 이름이 없는 발행 글(이 열이 생기기 전 글, restore-posts.php로 넣은 글)에 이름을 붙인다
    foreach ($pdo->query("SELECT id, title FROM posts WHERE slug IS NULL AND status = 'published' ORDER BY id")->fetchAll() as $row) {
        assign_slug($pdo, (int) $row['id'], $row['title']);
    }
    $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS posts_slug ON posts (slug)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE
    )');
    $pdo->exec('CREATE TABLE IF NOT EXISTS post_tags (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (post_id, tag_id)
    )');
    $pdo->exec('CREATE TABLE IF NOT EXISTS uploads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER REFERENCES posts(id) ON DELETE SET NULL,
        path TEXT NOT NULL UNIQUE,
        mime TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        created_at TEXT NOT NULL
    )');
    // 카테고리 설명: 글 관리에서 적고, 그 카테고리 목록 화면의 제목 아래에 나온다. 한국어판·일본어판 따로 (빈칸이면 줄이 없다)
    $pdo->exec("CREATE TABLE IF NOT EXISTS category_descriptions (
        page TEXT NOT NULL,
        lang TEXT NOT NULL CHECK (lang IN ('ko', 'ja')),
        body TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (page, lang)
    )");
    likes_table($pdo); // 글 좋아요 (likes.php)
    guestbook_table($pdo); // 방명록 (guestbook.php)
    comments_table($pdo); // 글 댓글 (comments.php)
    $pdo->exec('CREATE INDEX IF NOT EXISTS posts_listing ON posts (status, visibility, page, created_at)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS post_tags_by_tag ON post_tags (tag_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS uploads_by_post ON uploads (post_id)');
}

function now(): string
{
    return date('Y-m-d H:i:s');
}

// ── 글 주소 ────────────────────────────────────────────
// 글 주소는 번호가 아니라 제목: /posts/cs-backend-3-presigned-url에-대해서-설명해-주세요
// 글자·숫자만 남기고 나머지는 '-'로 잇는다. 한글·일본어는 그대로, 영어는 소문자
function slugify(string $title): string
{
    $slug = trim(preg_replace('/[^\p{L}\p{M}\p{N}]+/u', '-', mb_strtolower($title)), '-');
    $slug = trim(mb_substr($slug, 0, MAX_SLUG), '-');
    if ($slug === '') {
        return 'post';
    }
    return ctype_digit($slug) ? "post-$slug" : $slug; // 숫자뿐이면 예전 번호 주소(/posts/31)와 헷갈린다
}

// 처음 발행할 때 한 번만 정한다. 나중에 제목을 고쳐도 주소는 그대로 둔다 (바뀌면 공유한 링크와 검색 결과가 끊긴다).
// 같은 이름이 이미 있으면 -2, -3 …을 붙인다
function assign_slug(PDO $pdo, int $id, string $title): void
{
    $current = $pdo->prepare('SELECT slug FROM posts WHERE id = ?');
    $current->execute([$id]);
    if ($current->fetchColumn()) {
        return;
    }
    $taken = $pdo->prepare('SELECT COUNT(*) FROM posts WHERE slug = ? AND id != ?');
    $base = slugify($title);
    $slug = $base;
    for ($n = 2; $taken->execute([$slug, $id]) && $taken->fetchColumn() > 0; $n++) {
        $slug = "$base-$n";
    }
    $pdo->prepare('UPDATE posts SET slug = ? WHERE id = ? AND slug IS NULL')->execute([$slug, $id]);
}

// ── 읽기 ──────────────────────────────────────────────

function post_tags(int $postId): array
{
    $query = db()->prepare('SELECT t.name FROM tags t JOIN post_tags pt ON pt.tag_id = t.id WHERE pt.post_id = ? ORDER BY t.name');
    $query->execute([$postId]);
    return $query->fetchAll(PDO::FETCH_COLUMN);
}

// 운영진이 고칠 수 있는 글 (비공개 카테고리의 더미 글은 데모 자료라 손대지 않는다)
function editable_post(int $id): ?array
{
    $query = db()->prepare("SELECT * FROM posts WHERE id = ? AND page NOT IN ('" . implode("', '", PROTECTED_PAGES) . "')");
    $query->execute([$id]);
    return $query->fetch() ?: null;
}

// 글 관리 화면: 발행한 글(공개·비공개)과 임시저장 글. 최근에 고친 것부터
function managed_posts(): array
{
    return db()->query("SELECT p.*, (SELECT COUNT(*) FROM uploads u WHERE u.post_id = p.id) AS photos FROM posts p
        WHERE page NOT IN ('" . implode("', '", PROTECTED_PAGES) . "')
        ORDER BY COALESCE(updated_at, created_at) DESC, id DESC")->fetchAll();
}

function drafts(): array
{
    return db()->query("SELECT id, title, updated_at FROM posts WHERE status = 'draft' ORDER BY updated_at DESC, id DESC")->fetchAll();
}

// API가 돌려주는 글 모양 (편집기가 불러올 때)
function post_resource(array $post): array
{
    return [
        'id' => (int) $post['id'],
        'title' => $post['title'],
        'body' => $post['body'],
        'html' => render_body($post['body']),
        'category' => $post['page'],
        'lang' => $post['lang'],
        'visibility' => $post['visibility'],
        'status' => $post['status'],
        'tags' => post_tags((int) $post['id']),
        'created_at' => $post['created_at'],
        'updated_at' => $post['updated_at'],
        'url' => post_url($post),
    ];
}

// ── 쓰기 ──────────────────────────────────────────────

// 요청 본문을 검사해 저장할 값으로 바꾼다. 틀리면 HttpError(400, 문장, 칸 이름)
function validate_post_input(mixed $input): array
{
    if (!is_array($input)) {
        throw new HttpError(400, 'JSON 객체를 보내 주세요');
    }
    $status = $input['status'] ?? 'published';
    if (!is_string($status) || !isset(POST_STATUSES[$status])) {
        throw new HttpError(400, 'status는 published 또는 draft여야 합니다', 'status');
    }
    $title = $input['title'] ?? '';
    $body = $input['body'] ?? '';
    if (!is_string($title) || !is_string($body)) {
        throw new HttpError(400, '제목과 본문은 글자여야 합니다');
    }
    $title = trim(preg_replace('/\s+/u', ' ', $title));
    $body = trim(str_replace(["\r\n", "\r"], "\n", $body));
    if (mb_strlen($title) > MAX_TITLE) {
        throw new HttpError(400, '제목은 ' . MAX_TITLE . '자까지 쓸 수 있습니다', 'title');
    }
    if (mb_strlen($body) > MAX_BODY) {
        throw new HttpError(400, '본문이 너무 깁니다 (' . number_format(MAX_BODY) . '자까지)', 'body');
    }
    if ($status === 'published' && $title === '') {
        throw new HttpError(400, '제목을 입력해 주세요', 'title');
    }
    if ($status === 'published' && plain_text($body) === '' && !body_upload_paths($body)) {
        throw new HttpError(400, '본문을 입력해 주세요', 'body');
    }

    $category = $input['category'] ?? array_key_first(CATEGORY_NAMES);
    if (!is_string($category) || !isset(CATEGORY_NAMES[$category])) {
        throw new HttpError(400, '카테고리를 골라 주세요', 'category');
    }
    $lang = $input['lang'] ?? 'ko';
    if (!is_string($lang) || !isset(LANGS[$lang])) {
        throw new HttpError(400, 'lang은 ko 또는 ja여야 합니다', 'lang');
    }
    $visibility = $input['visibility'] ?? 'public';
    if (!is_string($visibility) || !isset(VISIBILITIES[$visibility])) {
        throw new HttpError(400, '공개 설정이 올바르지 않습니다', 'visibility');
    }

    $tags = [];
    $rawTags = $input['tags'] ?? [];
    if (!is_array($rawTags) || !array_is_list($rawTags)) {
        throw new HttpError(400, '태그는 목록이어야 합니다', 'tags');
    }
    foreach ($rawTags as $tag) {
        if (!is_string($tag)) {
            throw new HttpError(400, '태그는 글자여야 합니다', 'tags');
        }
        $tag = trim(preg_replace('/\s+/u', ' ', ltrim(trim($tag), '#')));
        if ($tag === '') {
            continue;
        }
        if (mb_strlen($tag) > MAX_TAG_LENGTH || preg_match('/[\x00-\x1f#,]/u', $tag)) {
            throw new HttpError(400, "태그는 #과 쉼표 없이 " . MAX_TAG_LENGTH . "자까지 쓸 수 있습니다: $tag", 'tags');
        }
        $tags[mb_strtolower($tag)] ??= $tag; // 대소문자만 다른 태그는 하나로
    }
    if (count($tags) > MAX_TAGS) {
        throw new HttpError(400, '태그는 ' . MAX_TAGS . '개까지 붙일 수 있습니다', 'tags');
    }

    return [
        'title' => $title,
        'body' => $body,
        'page' => $category,
        'lang' => $lang,
        'visibility' => $visibility,
        'status' => $status,
        'tags' => array_values($tags),
    ];
}

// 새 글이면 $id = null. 저장한 글 번호를 돌려준다
function save_post(?int $id, array $data): int
{
    $pdo = db();
    $before = $id === null ? null : editable_post($id);
    if ($id !== null && $before === null) {
        throw new HttpError(404, '글을 찾을 수 없습니다');
    }
    if ($before && $before['status'] === 'published' && $data['status'] === 'draft') {
        throw new HttpError(409, '발행한 글은 임시저장으로 되돌릴 수 없습니다. 숨기려면 비공개로 바꿔 주세요', 'status');
    }

    $pdo->beginTransaction();
    try {
        $now = now();
        if ($before === null) {
            $insert = $pdo->prepare('INSERT INTO posts (title, body, page, lang, status, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $insert->execute([$data['title'], $data['body'], $data['page'], $data['lang'], $data['status'], $data['visibility'], $now, $now]);
            $id = (int) $pdo->lastInsertId();
        } else {
            // 임시저장 글을 발행하는 순간을 작성일로 삼는다 (목록에서 새 글로 보이게)
            $createdAt = $before['status'] === 'draft' && $data['status'] === 'published' ? $now : $before['created_at'];
            $update = $pdo->prepare('UPDATE posts SET title = ?, body = ?, page = ?, lang = ?, status = ?, visibility = ?, created_at = ?, updated_at = ? WHERE id = ?');
            $update->execute([$data['title'], $data['body'], $data['page'], $data['lang'], $data['status'], $data['visibility'], $createdAt, $now, $id]);
        }
        if ($data['status'] === 'published') {
            assign_slug($pdo, $id, $data['title']);
        }

        // 태그: 이 글의 연결을 지우고 다시 단다. 이제 아무 글도 안 쓰는 태그는 지운다
        $pdo->prepare('DELETE FROM post_tags WHERE post_id = ?')->execute([$id]);
        $findTag = $pdo->prepare('SELECT id FROM tags WHERE name = ?');
        $addTag = $pdo->prepare('INSERT INTO tags (name) VALUES (?)');
        $link = $pdo->prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)');
        foreach ($data['tags'] as $tag) {
            $findTag->execute([$tag]);
            $tagId = $findTag->fetchColumn();
            if ($tagId === false) {
                $addTag->execute([$tag]);
                $tagId = $pdo->lastInsertId();
            }
            $link->execute([$id, $tagId]);
        }
        $pdo->exec('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)');

        // 사진: 본문에 남은 사진만 이 글 것으로 적고, 본문에서 빠진 사진은 주인 없음(post_id = NULL)으로 둔다
        $pdo->prepare('UPDATE uploads SET post_id = NULL WHERE post_id = ?')->execute([$id]);
        $paths = body_upload_paths($data['body']);
        if ($paths) {
            $marks = implode(', ', array_fill(0, count($paths), '?'));
            $pdo->prepare("UPDATE uploads SET post_id = ? WHERE path IN ($marks) AND (post_id IS NULL OR post_id = ?)")
                ->execute([$id, ...$paths, $id]);
        }
        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }

    if (affects_chatbot($before) || affects_chatbot($data)) {
        schedule_rag_sync();
    }
    return $id;
}

// 글 관리의 '고정' / '고정 해제'. 고정한 글은 카테고리와 상관없이 메인의 Notice 단 맨 위에 나온다 (발행한 글만)
function set_pinned(int $id, bool $pinned): void
{
    $post = editable_post($id);
    if ($post === null || $post['status'] !== 'published') {
        throw new HttpError(404, '발행한 글만 고정할 수 있습니다');
    }
    db()->prepare('UPDATE posts SET pinned_at = ? WHERE id = ?')->execute([$pinned ? now() : null, $id]);
}

// 글 관리의 '카테고리 설명' 폼: $input[카테고리][언어] = 설명. 빈칸은 지운다. 모르는 카테고리·언어는 무시한다
function save_category_descriptions(mixed $input): void
{
    if (!is_array($input)) {
        throw new HttpError(400, '카테고리 설명을 읽지 못했습니다');
    }
    $pdo = db();
    $save = $pdo->prepare('INSERT INTO category_descriptions (page, lang, body, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (page, lang) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at WHERE body != excluded.body');
    $remove = $pdo->prepare('DELETE FROM category_descriptions WHERE page = ? AND lang = ?');
    $pdo->beginTransaction();
    foreach (CATEGORY_NAMES as $page => $_) {
        foreach (LANGS as $lang => $_) {
            $text = $input[$page][$lang] ?? null;
            if (!is_string($text)) {
                continue;
            }
            $text = trim(preg_replace('/\s+/u', ' ', $text)); // 한 줄로
            if (mb_strlen($text) > MAX_CATEGORY_DESCRIPTION) {
                $pdo->rollBack();
                throw new HttpError(400, category_name($page) . ' 설명은 ' . MAX_CATEGORY_DESCRIPTION . '자까지 쓸 수 있습니다');
            }
            $text === '' ? $remove->execute([$page, $lang]) : $save->execute([$page, $lang, $text, now()]);
        }
    }
    $pdo->commit();
}

function delete_post(int $id): void
{
    $post = editable_post($id);
    if ($post === null) {
        throw new HttpError(404, '글을 찾을 수 없습니다');
    }
    $pdo = db();
    $photos = $pdo->prepare('SELECT path FROM uploads WHERE post_id = ?');
    $photos->execute([$id]);
    $paths = $photos->fetchAll(PDO::FETCH_COLUMN);

    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM uploads WHERE post_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM posts WHERE id = ?')->execute([$id]); // post_tags는 ON DELETE CASCADE로 함께 지워진다
    $pdo->exec('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)');
    $pdo->commit();

    foreach ($paths as $path) {
        @unlink(ROOT . '/public' . $path);
    }
    if (affects_chatbot($post)) {
        schedule_rag_sync();
    }
}

// ── 사진 올리기 ───────────────────────────────────────
// 파일 이름·확장자·브라우저가 보낸 종류는 믿지 않는다. 파일 내용으로 종류를 확인하고,
// GD로 다시 그려 저장한다 → EXIF(촬영 위치 GPS 등)가 지워지고, 그림인 척한 다른 파일은 여기서 실패한다.
// 저장 이름은 무작위 32자리 16진수라 추측할 수 없고 .php 같은 이름이 생길 수 없다.

function store_upload(mixed $file): array
{
    if (!is_array($file) || !isset($file['error'], $file['tmp_name'])) {
        throw new HttpError(400, '사진 파일(file)을 보내 주세요', 'file');
    }
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        throw new HttpError(413, '사진은 10MB까지 올릴 수 있습니다', 'file');
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw new HttpError(400, '사진을 받지 못했습니다. 다시 시도해 주세요', 'file');
    }
    if (filesize($file['tmp_name']) > MAX_UPLOAD_BYTES) {
        throw new HttpError(413, '사진은 10MB까지 올릴 수 있습니다', 'file');
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    if (!isset(UPLOAD_TYPES[$mime])) {
        throw new HttpError(415, 'JPG, PNG, GIF, WebP 사진만 올릴 수 있습니다', 'file');
    }
    $size = @getimagesize($file['tmp_name']);
    if (!$size || $size[0] < 1 || $size[1] < 1 || $size[0] * $size[1] > MAX_UPLOAD_PIXELS) {
        throw new HttpError(415, '사진을 읽을 수 없거나 너무 큽니다 (4천만 화소까지)', 'file');
    }

    $dir = ROOT . '/public/uploads';
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }
    $name = bin2hex(random_bytes(16)) . '.' . UPLOAD_TYPES[$mime];
    $target = "$dir/$name";
    [$width, $height] = reencode_image($file['tmp_name'], $mime, $target);

    $insert = db()->prepare('INSERT INTO uploads (path, mime, bytes, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    $insert->execute(["/uploads/$name", $mime, filesize($target), $width, $height, now()]);
    prune_orphan_uploads();
    return ['id' => (int) db()->lastInsertId(), 'url' => "/uploads/$name", 'width' => $width, 'height' => $height];
}

// 다시 그려서 저장한다. GIF는 움직임이 사라지지 않게 그대로 두되, 내용이 GIF인지는 위에서 확인했다
function reencode_image(string $source, string $mime, string $target): array
{
    if ($mime === 'image/gif') {
        if (!move_uploaded_file($source, $target)) {
            throw new HttpError(500, '사진을 저장하지 못했습니다');
        }
        [$width, $height] = getimagesize($target);
        return [$width, $height];
    }
    $image = match ($mime) {
        'image/jpeg' => @imagecreatefromjpeg($source),
        'image/png' => @imagecreatefrompng($source),
        'image/webp' => @imagecreatefromwebp($source),
    };
    if (!$image) {
        throw new HttpError(415, '사진을 읽을 수 없습니다', 'file');
    }
    if ($mime === 'image/jpeg' && function_exists('exif_read_data')) {
        // 휴대폰 사진은 '돌려서 보라'는 표시만 있고 실제 픽셀은 누워 있다. 표시대로 돌린 뒤 저장한다 (표시는 저장하지 않으므로)
        $orientation = (int) (@exif_read_data($source)['Orientation'] ?? 1);
        $image = match ($orientation) {
            3 => imagerotate($image, 180, 0),
            6 => imagerotate($image, -90, 0),
            8 => imagerotate($image, 90, 0),
            default => $image,
        };
    }
    if (imagesx($image) > MAX_IMAGE_WIDTH) {
        $image = imagescale($image, MAX_IMAGE_WIDTH);
    }
    imagealphablending($image, false);
    imagesavealpha($image, true);
    $ok = match ($mime) {
        'image/jpeg' => imagejpeg($image, $target, 85),
        'image/png' => imagepng($image, $target, 6),
        'image/webp' => imagewebp($image, $target, 85),
    };
    if (!$ok) {
        throw new HttpError(500, '사진을 저장하지 못했습니다');
    }
    return [imagesx($image), imagesy($image)];
}

// 올렸지만 하루가 지나도록 어느 글에도 쓰이지 않은 사진 (편집 중 지웠거나 글을 버린 경우)을 지운다
function prune_orphan_uploads(): void
{
    $old = db()->prepare('SELECT id, path FROM uploads WHERE post_id IS NULL AND created_at < ?');
    $old->execute([date('Y-m-d H:i:s', time() - 86400)]);
    foreach ($old->fetchAll() as $row) {
        @unlink(ROOT . '/public' . $row['path']);
        db()->prepare('DELETE FROM uploads WHERE id = ?')->execute([$row['id']]);
    }
}

// ── 챗봇 검색 인덱스 ───────────────────────────────────
// 발행·전체 공개 글이 바뀌면 bin/rag-sync.php를 뒤에서 돌려 RAG 서버의 인덱스를 다시 만든다.
// 응답을 기다리게 하지 않으려고 따로 실행하고, 동시에 여러 번 불려도 rag-sync.php가 한 번에 하나씩만 돈다.

function affects_chatbot(?array $post): bool
{
    return $post !== null && $post['status'] === 'published' && $post['visibility'] === 'public';
}

function schedule_rag_sync(): void
{
    if (getenv('RAG_SYNC') === '0') {
        return;
    }
    $command = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(ROOT . '/bin/rag-sync.php')
        . ' >> ' . escapeshellarg(ROOT . '/storage/rag-sync.log') . ' 2>&1 &';
    exec($command);
}
