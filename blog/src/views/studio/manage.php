<?php /* 글 관리: 임시저장 글은 맨 위에 따로, 나머지는 최근 고친 순서의 목록.
   위쪽 숫자 요약 + 상태 필터(전체·발행·임시저장·비공개) + 제목 검색. 필터와 검색은 이 화면 안에서만 거른다 (아래 스크립트)
   한 줄: 날짜 | 제목 + 작은 정보(고정 · 카테고리 · 공개 범위 · 사진 · 고친 날) | 할 일(고정 · 수정 · 보기 · 삭제, 마우스를 올리면 보임)
   고정: 전체 공개로 발행한 글만. 고정한 글은 메인의 Notice 단 맨 위에 나온다 (src/views/minimal/index.php)
   맨 아래 '카테고리 설명': 카테고리마다 한국어·일본어 한 줄. 그 카테고리 목록 화면의 제목 아래에 나온다 */
$drafts = array_values(array_filter($posts, fn($p) => $p['status'] === 'draft'));
$published = array_values(array_filter($posts, fn($p) => $p['status'] !== 'draft'));
$privateCount = count(array_filter($published, fn($p) => $p['visibility'] === 'private'));
$filters = ['all' => ['전체', count($posts)], 'published' => ['발행', count($published) - $privateCount], 'draft' => ['임시저장', count($drafts)], 'private' => ['비공개', $privateCount]];
$row = function (array $item): void { ?>
  <?php $kind = $item['status'] === 'draft' ? 'draft' : ($item['visibility'] === 'private' ? 'private' : 'published'); ?>
  <li class="m-row" data-kind="<?= $kind ?>" data-title="<?= h(mb_strtolower($item['title'])) ?>">
    <time class="m-date" datetime="<?= h(substr($item['created_at'], 0, 10)) ?>"><?= h(format_date($item['created_at'])) ?></time>
    <div class="m-main">
      <?php $title = $item['title'] !== '' ? $item['title'] : '제목 없음'; ?>
      <a class="m-title" href="<?= $kind === 'draft' ? '/posts/' . (int) $item['id'] . '/edit' : h(post_url($item)) ?>"><?= h($title) ?></a>
      <p class="m-meta">
        <?php if ($item['pinned_at'] && $kind === 'published'): ?><span class="m-tag m-tag-pinned">고정</span><?php endif ?>
        <?php if ($kind === 'draft'): ?><span class="m-tag m-tag-draft">임시저장</span><?php elseif ($kind === 'private'): ?><span class="m-tag m-tag-private">비공개</span><?php endif ?>
        <?php if ($item['lang'] === 'ja'): ?><span lang="ja">日本語</span><?php endif ?>
        <span><?= h(category_name($item['page'])) ?></span>
        <?php if ($item['photos']): ?><span>사진 <?= (int) $item['photos'] ?></span><?php endif ?>
        <?php if ($item['updated_at']): ?><span>고침 <?= h(date('m.d H:i', strtotime($item['updated_at']))) ?></span><?php endif ?>
      </p>
    </div>
    <div class="m-actions">
      <?php if ($kind === 'published'): ?>
        <form method="post" action="/posts/<?= (int) $item['id'] ?>/pin">
          <?= csrf_field() ?><input type="hidden" name="back" value="/manage"><input type="hidden" name="pin" value="<?= $item['pinned_at'] ? '0' : '1' ?>">
          <button type="submit" class="m-pin" title="<?= $item['pinned_at'] ? '메인의 Notice에서 내립니다' : '메인의 Notice 맨 위에 올립니다' ?>"><?= $item['pinned_at'] ? '고정 해제' : '고정' ?></button>
        </form>
      <?php endif ?>
      <a href="/posts/<?= (int) $item['id'] ?>/edit">수정</a>
      <?php if ($kind !== 'draft'): ?><a href="<?= h(post_url($item)) ?>">보기</a><?php endif ?>
      <form method="post" action="/posts/<?= (int) $item['id'] ?>/delete" onsubmit="return confirm('이 글을 지울까요? 되돌릴 수 없습니다.')">
        <?= csrf_field() ?><input type="hidden" name="back" value="/manage">
        <button type="submit">삭제</button>
      </form>
    </div>
  </li>
<?php }; ?>
<?php require __DIR__ . '/_bar.php' ?>
<main class="manage">
  <header class="m-head">
    <div>
      <h1>글 관리</h1>
      <p class="m-count">글 <?= count($posts) ?>개 · 발행 <?= count($published) ?> · 임시저장 <?= count($drafts) ?></p>
    </div>
    <a class="primary-btn" href="/write">새 글 쓰기</a>
  </header>
  <?php if ($flash): ?><p class="flash" role="status"><?= h($flash) ?></p><?php endif ?>

  <div class="m-tools">
    <div class="m-filters" role="group" aria-label="상태로 거르기">
      <?php foreach ($filters as $key => [$label, $n]): ?>
        <button type="button" data-filter="<?= $key ?>" aria-pressed="<?= $key === 'all' ? 'true' : 'false' ?>"><?= $label ?> <span><?= $n ?></span></button>
      <?php endforeach ?>
    </div>
    <input class="m-search" type="search" placeholder="제목 검색" aria-label="제목 검색">
  </div>

  <?php if ($drafts): ?>
    <section class="m-group" data-group="draft">
      <h2>임시저장</h2>
      <ol class="m-list"><?php foreach ($drafts as $item) $row($item) ?></ol>
    </section>
  <?php endif ?>
  <section class="m-group">
    <h2>발행한 글</h2>
    <ol class="m-list"><?php foreach ($published as $item) $row($item) ?></ol>
  </section>
  <p class="empty" <?= $posts ? 'hidden' : '' ?>><?= $posts ? '맞는 글이 없습니다.' : '아직 글이 없습니다.' ?></p>

  <section class="m-cats m-guestbook" id="comments">
    <h2>댓글</h2>
    <p class="m-cats-note">댓글 <?= (int) $commentTotal ?>개. 최근 50개까지 보입니다. 지우면 되돌릴 수 없어요.</p>
    <?php if ($comments): ?>
      <ol class="m-gb-list">
        <?php foreach ($comments as $comment): $commentUrl = post_url(['id' => $comment['post_id'], 'slug' => $comment['slug']]) ?>
          <li class="m-gb-row">
            <div>
              <p class="m-gb-body"><?= nl2br(h($comment['body'])) ?></p>
              <p class="m-meta"><?= $comment['name'] !== null ? h($comment['name']) : '익명' ?> · <?= h(substr($comment['created_at'], 0, 16)) ?> · <a href="<?= h($commentUrl) ?>#c-<?= (int) $comment['id'] ?>" target="_blank" rel="noopener"><?= h($comment['title']) ?></a></p>
            </div>
            <form method="post" action="/comments/<?= (int) $comment['id'] ?>/delete" onsubmit="return confirm('이 댓글을 지울까요? 되돌릴 수 없습니다.')">
              <?= csrf_field() ?>
              <button type="submit">삭제</button>
            </form>
          </li>
        <?php endforeach ?>
      </ol>
    <?php else: ?>
      <p class="m-cats-note">아직 남긴 댓글이 없어요.</p>
    <?php endif ?>
  </section>

  <section class="m-cats m-guestbook" id="guestbook">
    <h2>방명록</h2>
    <p class="m-cats-note">메시지 <?= (int) $guestbookTotal ?>개. 최근 50개까지 보입니다. 지우면 되돌릴 수 없어요. <a href="/guestbook" target="_blank" rel="noopener">방명록 열기</a></p>
    <?php if ($guestbook): ?>
      <ol class="m-gb-list">
        <?php foreach ($guestbook as $entry): ?>
          <li class="m-gb-row">
            <div>
              <p class="m-gb-body"><?= nl2br(h($entry['body'])) ?></p>
              <p class="m-meta"><?= $entry['name'] !== null ? h($entry['name']) : '익명' ?> · <?= h(substr($entry['created_at'], 0, 16)) ?></p>
            </div>
            <form method="post" action="/guestbook/<?= (int) $entry['id'] ?>/delete" onsubmit="return confirm('이 메시지를 지울까요? 되돌릴 수 없습니다.')">
              <?= csrf_field() ?>
              <button type="submit">삭제</button>
            </form>
          </li>
        <?php endforeach ?>
      </ol>
    <?php else: ?>
      <p class="m-cats-note">아직 남긴 메시지가 없어요.</p>
    <?php endif ?>
  </section>

  <section class="m-cats" id="categories">
    <h2>카테고리 설명</h2>
    <p class="m-cats-note">카테고리 목록 화면의 제목 아래에 나옵니다. 비워 두면 나오지 않아요. 일본어판에는 日本語 칸이 나옵니다.</p>
    <form method="post" action="/categories">
      <?= csrf_field() ?>
      <ol class="m-cats-list">
        <?php foreach (CATEGORY_NAMES as $page => $_): ?>
          <li class="<?= isset(CATEGORY_PARENTS[$page]) ? 'm-cats-child' : '' ?>">
            <span class="m-cats-name"><?= h(category_name($page)) ?></span>
            <?php foreach (LANGS as $code => $label): ?>
              <input type="text" name="desc[<?= h($page) ?>][<?= $code ?>]" value="<?= h($descriptions[$page][$code] ?? '') ?>" maxlength="<?= MAX_CATEGORY_DESCRIPTION ?>" placeholder="<?= $code === 'ko' ? '한국어 설명' : '日本語の説明' ?>" aria-label="<?= h(category_name($page)) ?> <?= h($label) ?> 설명"<?= $code === 'ja' ? ' lang="ja"' : '' ?>>
            <?php endforeach ?>
          </li>
        <?php endforeach ?>
      </ol>
      <button type="submit" class="primary-btn">설명 저장</button>
    </form>
  </section>
</main>
<script>
  // 상태 필터와 제목 검색: 서버에 다시 묻지 않고 이 화면의 줄만 숨긴다. 빈 묶음은 제목까지 숨긴다
  (() => {
    const buttons = document.querySelectorAll(".m-filters button");
    const search = document.querySelector(".m-search");
    const empty = document.querySelector(".manage .empty");
    let filter = "all";
    const apply = () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      document.querySelectorAll(".m-row").forEach((row) => {
        const ok = (filter === "all" || row.dataset.kind === filter) && (!q || row.dataset.title.includes(q));
        row.hidden = !ok;
        if (ok) shown++;
      });
      document.querySelectorAll(".m-group").forEach((group) => { group.hidden = !group.querySelector(".m-row:not([hidden])"); });
      if (document.querySelectorAll(".m-row").length) empty.hidden = shown > 0;
    };
    buttons.forEach((button) => button.addEventListener("click", () => {
      filter = button.dataset.filter;
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      apply();
    }));
    search.addEventListener("input", apply);
  })();
</script>
