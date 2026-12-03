<?php
/* 글 하나. 위는 레코드판(바깥 링 = 이 면에서 몇 번째 트랙인지) + 큰 제목, 아래는 본문과 '같은 면의 다른 트랙' */
$info = track_info($post);
$side = side_letter($post['page']);
$record = ['label' => $info['code'], 'text' => $post['title'], 'progress' => $info['number'] / max(1, $info['total'])];
?>
<section class="hero hero-post">
  <?php require __DIR__ . '/_record.php' ?>
  <div class="hero-copy">
    <p class="mono kicker">Side <?= $side ?> · Track <?= sprintf('%02d', $info['number']) ?> / <?= sprintf('%02d', $info['total']) ?></p>
    <h1 class="title-ko"><?= h($post['title']) ?></h1>
    <p class="mono genres"><?= h(category_name($post['page'])) ?> · <?= format_date($post['created_at']) ?> · 읽는 시간 <?= format_duration(read_seconds($post['body'])) ?></p>
  </div>
</section>

<div class="post-layout">
  <article>
    <div class="prose"><?= render_body($post['body']) ?></div>
    <?php require __DIR__ . '/../_post_tools.php' ?>
  </article>

  <aside class="post-aside">
    <p class="mono accent-label">Side <?= $side ?> — 다른 트랙</p>
    <ol class="tracks">
      <?php foreach ($others as $other): ?>
        <?php $track = ['code' => track_info($other)['code'], 'post' => $other, 'sub' => format_date($other['created_at'])];
        require __DIR__ . '/_track.php' ?>
      <?php endforeach ?>
    </ol>
    <a class="btn" href="/">← 전체 목록</a>
  </aside>
</div>
