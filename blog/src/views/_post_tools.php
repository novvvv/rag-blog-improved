<?php
/* 글 아래 공통 줄: 태그(#태그 → 그 태그의 글 목록), 운영진이 비공개 글을 열면 비공개 표시. 세 디자인의 show.php가 함께 쓴다.
   수정·삭제 버튼은 두지 않는다 (로그인해도 방문객과 똑같이 보이게). 글 관리(/manage)에서 한다 */
$postTags = post_tags((int) $post['id']);
?>
<?php if ($postTags): ?>
  <ul class="post-tags" aria-label="<?= t('태그') ?>">
    <?php foreach ($postTags as $tag): ?>
      <li><a href="/?tag=<?= rawurlencode($tag) ?>">#<?= h($tag) ?></a></li>
    <?php endforeach ?>
  </ul>
<?php endif ?>
<?php if (is_admin() && $post['visibility'] === 'private'): ?>
  <div class="post-admin"><span class="post-private">비공개 글 · 운영진에게만 보입니다</span></div>
<?php endif ?>
