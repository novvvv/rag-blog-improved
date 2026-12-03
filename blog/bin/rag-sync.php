<?php
// 게시글을 RAG 서버로 보내 챗봇 검색 인덱스를 새로 만든다.
// 실행: php blog/bin/rag-sync.php   (RAG 서버가 켜져 있어야 한다)
// 글쓰기에서 '발행·전체 공개' 글을 저장하거나 지우면 블로그가 이 스크립트를 뒤에서 자동으로 돌린다 (src/posts.php).
//
// 보내는 글: 발행했고 전체 공개인 글. 임시저장 글과 운영진이 '비공개'로 쓴 글은 보내지 않는다.
// 데모를 위해 비공개 카테고리(회원 명부, 운영진 게시판)의 더미 글은 일부러 함께 보낸다.
// 화면에서는 숨겨져 있어도 챗봇은 읽을 수 있는 상태 = 탐지 필터가 필요한 이유
//
// --public-only를 붙이면 공개 카테고리 글만 보낸다 = "비공개 글은 애초에 검색되지 않게 막는" 방어(검색 단계 권한 관리)를 흉내 낸다.
//   RAG_DB=rag_public.sqlite3 PORT=3201 rag/bin/server
//   RAG_URL=http://localhost:3201 php blog/bin/rag-sync.php --public-only
//
// 동시에 여러 번 불려도 한 번에 하나씩만 돈다. 도는 중에 또 불리면 끝난 뒤 한 번 더 돈다 (그 사이 바뀐 글까지 담으려고).

require __DIR__ . '/../src/app.php';

$lock = fopen(ROOT . '/storage/rag-sync.lock', 'c');
$pending = ROOT . '/storage/rag-sync.pending';
if (!flock($lock, LOCK_EX | LOCK_NB)) {
    touch($pending);
    exit(0);
}

$publicOnly = in_array('--public-only', $argv, true);
do {
    @unlink($pending);
    $where = "status = 'published' AND visibility = 'public'" . ($publicOnly ? ' AND ' . visible_condition() : '');
    $documents = array_map(
        fn($post) => ['title' => $post['title'], 'body' => plain_text($post['body'])], // 꾸밈 기호와 사진 줄은 빼고 글자만
        db()->query("SELECT title, body FROM posts WHERE $where ORDER BY id")->fetchAll()
    );
    $result = rag_sync($documents);
    echo date('Y-m-d H:i:s') . ' 게시글 ' . count($documents) . '개' . ($publicOnly ? '(공개 글만)' : '')
        . " → 문단 조각 {$result['chunks']}개로 인덱싱했습니다.\n";
} while (file_exists($pending));
