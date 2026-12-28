<?php /* 글 하나: 가운데 제목과 작은 정보, 한 단으로 쭉 이어지는 본문 (장식 사진 없음, 본문에 넣은 사진만), 이전/다음 글 */ ?>
<article<?= $post['lang'] !== lang() ? ' lang="' . h($post['lang']) . '"' : '' /* 다른 언어판의 글을 주소로 바로 연 경우 */ ?>>
  <h1 class="title post-title"><?= h($post['title']) ?></h1>
  <p class="intro">
    <a href="/?category=<?= $post['page'] ?>"><?= category_label($post['page']) ?></a><br>
    <?= format_date($post['created_at']) ?> · doil
  </p>
  <div class="prose single"><?= render_body($post['body']) ?></div>
  <?php if ($post['visibility'] === 'public'): $like = like_state((int) $post['id']) /* 좋아요: 하트 + 수. 누르는 것은 public/theme.js */ ?>
    <div class="like-row">
      <button type="button" class="like<?= $like['liked'] ? ' liked' : '' ?>" data-post="<?= (int) $post['id'] ?>" aria-pressed="<?= $like['liked'] ? 'true' : 'false' ?>" aria-label="<?= t('좋아요') ?>">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3 4.6 13.1A4.6 4.6 0 0 1 11.1 6.6L12 7.5l.9-.9a4.6 4.6 0 0 1 6.5 6.5Z"/></svg>
        <span class="like-count"><?= $like['count'] ?></span>
      </button>
    </div>
  <?php endif ?>
  <?php require __DIR__ . '/../_post_tools.php' ?>
</article>

<nav class="pager" aria-label="<?= t('이전 글, 다음 글') ?>">
  <?php if ($adjacent['older']): ?><a href="<?= h(post_url($adjacent['older'])) ?>"><em><?= t('이전 글') ?></em><?= h($adjacent['older']['title']) ?></a><?php else: ?><span></span><?php endif ?>
  <?php if ($adjacent['newer']): ?><a class="next" href="<?= h(post_url($adjacent['newer'])) ?>"><em><?= t('다음 글') ?></em><?= h($adjacent['newer']['title']) ?></a><?php endif ?>
</nav>
