<?php
// blog/src/my_posts.php 의 글을 DB에 넣는다. 같은 번호의 글이 이미 있으면 건드리지 않는다.
// 실행: php blog/bin/restore-posts.php   →  이후 php blog/bin/rag-sync.php 로 챗봇 검색 인덱스를 다시 만든다
// (시연용 더미 글 29개가 필요하면 php blog/bin/seed.php. 단, 있던 글을 모두 지운다)

require __DIR__ . '/../src/app.php';

$posts = require __DIR__ . '/../src/my_posts.php';

$insert = db()->prepare('INSERT OR IGNORE INTO posts (id, page, created_at, updated_at, title, body) VALUES (?, ?, ?, ?, ?, ?)');
$added = 0;
foreach ($posts as [$id, $page, $date, $title, $body]) {
    $insert->execute([$id, $page, $date, $date, $title, $body]);
    $added += $insert->rowCount();
}

echo "게시글 {$added}개를 되살렸습니다 (" . (count($posts) - $added) . "개는 이미 있음).\n";
