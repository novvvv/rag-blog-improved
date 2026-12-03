<?php /* 글 하나: 가운데 제목과 작은 정보, 한 단으로 쭉 이어지는 본문 (장식 사진 없음, 본문에 넣은 사진만), 이전/다음 글 */ ?>
<article>
  <h1 class="title post-title"><?= h($post['title']) ?></h1>
  <p class="intro">
    <a href="/?category=<?= $post['page'] ?>"><?= h(category_name($post['page'])) ?></a><br>
    <?= format_date($post['created_at']) ?> · 님다 운영진
  </p>
  <div class="prose single"><?= render_body($post['body']) ?></div>
  <?php require __DIR__ . '/../_post_tools.php' ?>
</article>

<nav class="pager" aria-label="이전 글, 다음 글">
  <?php if ($adjacent['older']): ?><a href="/posts/<?= $adjacent['older']['id'] ?>"><em>이전 글</em><?= h($adjacent['older']['title']) ?></a><?php else: ?><span></span><?php endif ?>
  <?php if ($adjacent['newer']): ?><a class="next" href="/posts/<?= $adjacent['newer']['id'] ?>"><em>다음 글</em><?= h($adjacent['newer']['title']) ?></a><?php endif ?>
</nav>
