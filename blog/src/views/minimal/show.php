<?php /* 글 하나: 가운데 제목과 작은 정보, 목차, 한 단으로 쭉 이어지는 본문 (장식 사진 없음, 본문에 넣은 사진만), 이전/다음 글 */
$toc = heading_toc(render_body($post['body'])); // 본문의 소제목(## · ###)에 id를 붙이고 목차 목록을 만든다 (src/markdown.php)
$tocItems = count($toc['items']) >= 2 ? $toc['items'] : []; // 소제목이 하나뿐이면 목차를 두지 않는다
?>
<article<?= $post['lang'] !== lang() ? ' lang="' . h($post['lang']) . '"' : '' /* 다른 언어판의 글을 주소로 바로 연 경우 */ ?>>
  <h1 class="title post-title"><?= h($post['title']) ?></h1>
  <p class="intro">
    <a href="/?category=<?= $post['page'] ?>"><?= category_label($post['page']) ?></a><br>
    <?= format_date($post['created_at']) ?> · doil
  </p>
  <?php if ($tocItems): /* 목차: 본문 위에 작게. 넓은 화면에서는 public/theme.js가 같은 목차를 오른쪽에 따라다니게 하나 더 만든다 */ ?>
    <nav class="toc" aria-label="<?= t('목차') ?>">
      <h2>Contents</h2>
      <ol>
        <?php foreach ($tocItems as $item): ?>
          <li<?= $item['level'] === 3 ? ' class="sub"' : '' ?>><a href="#<?= h($item['id']) ?>"><?= h($item['text']) ?></a></li>
        <?php endforeach ?>
      </ol>
    </nav>
  <?php endif ?>
  <div class="prose single"><?= $toc['html'] ?></div>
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

<?php if ($post['visibility'] === 'public'): /* 댓글: 먼저 남긴 것부터, 아래에 남기는 칸 (이름은 비워 두면 익명). 처리는 src/comments.php */
  $comments = post_comments((int) $post['id']);
  $commentError ??= null;
  $commentOld ??= ['body' => '', 'name' => ''];
?>
  <section class="comments" id="comments" aria-label="<?= t('댓글') ?>">
    <h2>Comments<?php if ($comments): ?> <span><?= count($comments) ?></span><?php endif ?></h2>
    <?php if ($comments): ?>
      <ol class="gb-list">
        <?php foreach ($comments as $comment): ?>
          <li id="c-<?= (int) $comment['id'] ?>">
            <p class="gb-body"><?= nl2br(h($comment['body'])) ?></p>
            <p class="gb-meta"><?= $comment['name'] !== null ? h($comment['name']) : t('익명') ?> · <?= format_date($comment['created_at']) ?></p>
          </li>
        <?php endforeach ?>
      </ol>
    <?php endif ?>
    <form class="cm-form" method="post" action="/posts/<?= (int) $post['id'] ?>/comments#comments">
      <div class="cm-box"><?php /* 가는 테두리 상자 하나: 위는 댓글(쓰는 만큼 늘어남), 아래 줄은 이름 · 남기기 */ ?>
        <textarea name="body" rows="2" maxlength="<?= COMMENT_MAX_BODY ?>" required placeholder="<?= t('댓글을 남겨 주세요') ?>" aria-label="<?= t('댓글') ?>"><?= h($commentOld['body']) ?></textarea>
        <div class="cm-row">
          <input type="text" name="name" maxlength="<?= COMMENT_MAX_NAME ?>" value="<?= h($commentOld['name']) ?>" placeholder="<?= t('이름 (비워 두면 익명)') ?>" aria-label="<?= t('이름') ?>" autocomplete="nickname">
          <span class="gb-trap" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></span><?php /* 사람에게는 안 보이는 칸: 봇만 채운다 */ ?>
          <button type="submit"><?= t('남기기') ?></button>
        </div>
      </div>
      <?php if ($commentError !== null): ?>
        <p class="gb-note gb-error" role="alert"><?= h($commentError) ?></p>
      <?php elseif (isset($_GET['commented'])): ?>
        <p class="gb-note" role="status"><?= t('남겼어요. 고마워요!') ?></p>
      <?php endif ?>
    </form>
  </section>
<?php endif ?>

<nav class="pager" aria-label="<?= t('이전 글, 다음 글') ?>">
  <?php if ($adjacent['older']): ?><a href="<?= h(post_url($adjacent['older'])) ?>"><em><?= t('이전 글') ?></em><?= h($adjacent['older']['title']) ?></a><?php else: ?><span></span><?php endif ?>
  <?php if ($adjacent['newer']): ?><a class="next" href="<?= h(post_url($adjacent['newer'])) ?>"><em><?= t('다음 글') ?></em><?= h($adjacent['newer']['title']) ?></a><?php endif ?>
</nav>
