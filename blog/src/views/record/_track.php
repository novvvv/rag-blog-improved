<?php
/* 트랙 한 줄: 번호 · 작은 앨범 표지 · 제목과 부제 · 읽는 시간. $track = ['code', 'post', 'sub', 'excerpt' => true/false] */
$item = $track['post'];
?>
<li class="track">
  <a class="track-link" href="/posts/<?= $item['id'] ?>">
    <span class="track-no"><?= h($track['code']) ?></span>
    <span class="mini tone-<?= $item['id'] % 6 ?>" aria-hidden="true"></span>
    <span class="track-text">
      <span class="track-title"><?= h($item['title']) ?></span>
      <?php if (!empty($track['excerpt'])): ?><span class="track-excerpt"><?= h(summary($item['body'], 80)) ?></span><?php endif ?>
      <span class="track-sub"><?= h($track['sub']) ?></span>
    </span>
    <span class="track-time" title="읽는 시간"><?= format_duration(read_seconds($item['body'])) ?></span>
  </a>
</li>
