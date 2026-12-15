<?php
/* 글 아래 공통 줄: 태그(#태그 → 그 태그의 글 목록), 운영진에게만 비공개 표시와 수정·삭제. 세 디자인의 show.php가 함께 쓴다.
   삭제는 링크가 아니라 CSRF 토큰이 든 POST 폼이라, 다른 사이트가 몰래 지우게 할 수 없다 */
$postTags = post_tags((int) $post['id']);
?>
<?php if ($postTags): ?>
  <ul class="post-tags" aria-label="<?= t('태그') ?>">
    <?php foreach ($postTags as $tag): ?>
      <li><a href="/?tag=<?= rawurlencode($tag) ?>">#<?= h($tag) ?></a></li>
    <?php endforeach ?>
  </ul>
<?php endif ?>
<?php if (is_admin()): ?>
  <div class="post-admin">
    <?php if ($post['visibility'] === 'private'): ?><span class="post-private">비공개 글 · 운영진에게만 보입니다</span><?php endif ?>
    <a href="/posts/<?= (int) $post['id'] ?>/edit">수정</a>
    <form method="post" action="/posts/<?= (int) $post['id'] ?>/delete" onsubmit="return confirm('이 글을 지울까요? 되돌릴 수 없습니다.')">
      <?= csrf_field() ?>
      <button type="submit">삭제</button>
    </form>
  </div>
<?php endif ?>
