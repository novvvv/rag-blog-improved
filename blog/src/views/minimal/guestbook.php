<?php /* 방명록: 작은 제목 · 설명 → 남기는 칸 (말 · 이름, 이름은 비워 두면 익명) → 메시지 목록 (최신부터). 처리는 src/guestbook.php */ ?>
<header class="list-head">
  <h1><?= GUESTBOOK_ICON ?>Guestbook</h1>
  <p class="list-desc"><?= t('이름 없이 자유롭게 남겨 주세요. 글에 대한 생각, 응원, 질문 무엇이든 좋아요.') ?></p>
  <p><?= sprintf(t('메시지 %d개'), $total) ?> · <a href="/"><?= t('처음으로') ?></a></p>
</header>

<form class="gb-form" method="post" action="/guestbook">
  <textarea name="body" rows="3" maxlength="<?= GUESTBOOK_MAX_BODY ?>" required placeholder="<?= t('남기고 싶은 말을 적어 주세요') ?>" aria-label="<?= t('방명록에 남길 말') ?>"><?= h($old['body']) ?></textarea>
  <div class="gb-row">
    <input type="text" name="name" maxlength="<?= GUESTBOOK_MAX_NAME ?>" value="<?= h($old['name']) ?>" placeholder="<?= t('이름 (비워 두면 익명)') ?>" aria-label="<?= t('이름') ?>" autocomplete="nickname">
    <span class="gb-trap" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></span><?php /* 사람에게는 안 보이는 칸: 봇만 채운다 */ ?>
    <button type="submit"><?= t('남기기') ?></button>
  </div>
  <?php if ($error !== null): ?>
    <p class="gb-note gb-error" role="alert"><?= h($error) ?></p>
  <?php elseif ($sent): ?>
    <p class="gb-note" role="status"><?= t('남겼어요. 고마워요!') ?></p>
  <?php endif ?>
</form>

<?php if ($entries): ?>
  <ol class="gb-list">
    <?php foreach ($entries as $entry): ?>
      <li id="gb-<?= (int) $entry['id'] ?>">
        <p class="gb-body"><?= nl2br(h($entry['body'])) ?></p>
        <p class="gb-meta"><?= $entry['name'] !== null ? h($entry['name']) : t('익명') ?> · <?= format_date($entry['created_at']) ?></p>
      </li>
    <?php endforeach ?>
  </ol>
  <?php if ($pages > 1): ?>
    <nav class="gb-pages" aria-label="<?= t('방명록') ?>">
      <?php if ($page > 1): ?><a href="/guestbook<?= $page > 2 ? '?page=' . ($page - 1) : '' ?>"><?= t('최근 메시지') ?></a><?php else: ?><span></span><?php endif ?>
      <span><?= $page ?> / <?= $pages ?></span>
      <?php if ($page < $pages): ?><a href="/guestbook?page=<?= $page + 1 ?>"><?= t('이전 메시지') ?></a><?php else: ?><span></span><?php endif ?>
    </nav>
  <?php endif ?>
<?php else: ?>
  <p class="list-empty"><?= t('아직 남긴 말이 없어요. 첫 메시지를 남겨 주세요.') ?></p>
<?php endif ?>
