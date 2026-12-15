<?php
/* 글 목록. 맨 위는 앨범 표지처럼: 반쯤 잘린 레코드판 + 큰 이름 + 최신 글 4개.
   그 아래 카테고리마다 레코드의 한 면(SIDE A 공지, SIDE B 스터디)으로 트랙 목록, 맨 아래 라이너 노트 */
$latest = recent_posts(4);
$total = array_sum(array_map('count', $sections));
$record = $latest
    ? ['label' => track_info($latest[0])['code'], 'text' => $latest[0]['title'], 'progress' => 0.64, 'class' => 'spin']
    : ['label' => '00', 'text' => 'NO TRACKS', 'progress' => 0.04];
?>
<section class="hero">
  <?php require __DIR__ . '/_record.php' ?>
  <div class="hero-copy">
    <p class="mono kicker">Nimda club blog · Vol. <?= date('Y') ?> · <?= $total ?> tracks</p>
    <h1 class="display">Nimda</h1>
    <p class="mono genres">Web, Algorithm, Security — 공지와 스터디 기록</p>

    <p class="mono accent-label">Latest</p>
    <ol class="tracks">
      <?php foreach ($latest as $i => $post): ?>
        <?php $track = ['code' => sprintf('%02d', $i + 1), 'post' => $post, 'sub' => category_name($post['page']) . ' · ' . format_date($post['created_at'])];
        require __DIR__ . '/_track.php' ?>
      <?php endforeach ?>
    </ol>
    <div class="actions">
      <a class="btn primary" href="#side-a">전체 트랙 보기</a>
      <?php if (chat_enabled()): ?><a class="btn" href="/chat">챗봇에게 물어보기</a><?php endif ?>
    </div>
  </div>
</section>

<div class="sides">
  <?php foreach ($sections as $page => $posts): ?>
    <?php $letter = side_letter($page); ?>
    <section class="side" id="side-<?= strtolower($letter) ?>">
      <header class="side-head">
        <span class="side-letter"><?= $letter ?></span>
        <div>
          <p class="mono">Side <?= $letter ?></p>
          <h2><?= h(category_name($page)) ?></h2>
        </div>
        <p class="mono side-meta"><?= count($posts) ?> tracks<br><?= format_duration(array_sum(array_map(fn($post) => read_seconds($post['body']), $posts))) ?></p>
      </header>
      <ol class="tracks">
        <?php foreach ($posts as $n => $post): ?>
          <?php $track = ['code' => $letter . ($n + 1), 'post' => $post, 'sub' => format_date($post['created_at']), 'excerpt' => true];
          require __DIR__ . '/_track.php' ?>
        <?php endforeach ?>
      </ol>
    </section>
  <?php endforeach ?>
</div>

<?php require __DIR__ . '/_liner.php' ?>
