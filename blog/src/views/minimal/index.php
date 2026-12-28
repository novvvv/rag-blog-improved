<?php
/* 메인: 큰 제목 → 가운데 짧은 소개 → 두 단 소개글 → 공지 | 최근 글 두 단.
   카테고리는 왼쪽 위 'Categories' 창(_index.php)에서 고른다. 논문·수상은 About 화면(about.php)
   /posts(전체 글), ?category=, ?month=, ?tag= 로 들어오면 작은 제목 · 글 수 · 두 단 달별 목록 (큰 제목은 메인만) */
$items = array_merge(...array_values($sections));
usort($items, fn($a, $b) => [$b['created_at'], $b['id']] <=> [$a['created_at'], $a['id']]);
$months = [];
foreach ($items as $item) {
    $months[substr($item['created_at'], 0, 7)][] = $item;
}
$heading = isset($filter['all']) ? 'All Posts' : (isset($filter['tag']) ? '#' . $filter['tag'] : (isset($filter['category']) ? category_name($filter['category']) : (isset($filter['month']) ? format_month($filter['month']) : null)));
?>
<?php if ($heading): ?>
  <header class="list-head">
    <h1><?= isset($filter['category']) ? category_label($filter['category']) : h($heading) ?></h1>
    <?php $description = isset($filter['category']) ? category_description($filter['category'], lang()) : null; ?>
    <?php if ($description !== null): ?><p class="list-desc"><?= h($description) ?></p><?php /* 글 관리에서 적은 카테고리 설명 */ ?><?php endif ?>
    <p><?= sprintf(t('글 %d개'), count($items)) ?> · <a href="/"><?= t('처음으로') ?></a></p>
  </header>
<?php else: ?>
  <h1 class="title">doildev</h1>
  <?php require __DIR__ . '/_nav.php' ?>

  <p class="intro">
    <?= INTRO_HTML[lang()]['tagline'] ?>
  </p>
  <p class="shortcut"><a href="/?category=ai"><?= category_label('ai') ?></a><a href="/guestbook"><?= GUESTBOOK_ICON ?>Guestbook</a></p><?php /* 한 줄 소개 아래 AI Workflow, 그 아래 방명록 바로 가기 */ ?>

  <div class="prose lead">
    <?php foreach (INTRO_HTML[lang()]['about'] as $paragraph): ?><p><?= $paragraph ?></p><?php endforeach /* 소개글은 src/i18n.php (About 화면과 같은 글) */ ?>
  </div>

  <?php
  // Notice: 글 관리에서 '고정'한 글(카테고리 상관없이, 최근 고정한 것부터) 전부 + 공지 카테고리 글로 5개까지 채운다.
  // Recent: 공지도 고정 글도 아닌 글 5개 (같은 글이 두 단에 겹쳐 나오지 않게)
  $pinned = array_values(array_filter($items, fn($item) => $item['pinned_at'] !== null));
  usort($pinned, fn($a, $b) => $b['pinned_at'] <=> $a['pinned_at']);
  $notices = array_merge($pinned, array_slice(array_values(array_filter($items, fn($item) => $item['page'] === 'notice' && $item['pinned_at'] === null)), 0, max(0, 5 - count($pinned))));
  $recent = array_slice(array_values(array_filter($items, fn($item) => $item['page'] !== 'notice' && $item['pinned_at'] === null)), 0, 5);
  ?>
  <div class="board">
    <?php foreach ([['Notice', $notices, false], ['Recent', $recent, true]] as [$label, $list, $withMore]): ?>
      <section>
        <h2><?= h($label) ?></h2>
        <?php if ($list): ?>
          <ol>
            <?php foreach ($list as $item): ?>
              <li><a href="<?= h(post_url($item)) ?>"><?= h($item['title']) ?></a> <span><?= format_date($item['created_at']) ?></span></li>
            <?php endforeach ?>
          </ol>
        <?php else: ?>
          <p class="empty"><?= t('아직 글이 없어요.') ?></p>
        <?php endif ?>
        <?php if ($withMore && $items): ?><a class="more" href="/posts">All posts</a><?php endif ?>
      </section>
    <?php endforeach ?>
  </div>
<?php endif ?>

<?php if ($heading): ?>
<div class="columns list">
  <?php foreach ($months as $month => $list): ?>
    <section class="month">
      <h2><?= format_month($month) ?></h2>
      <ol>
        <?php foreach ($list as $item): ?>
          <li><a href="<?= h(post_url($item)) ?>"><?= h($item['title']) ?></a> <span><?= category_label($item['page']) ?></span></li>
        <?php endforeach ?>
      </ol>
    </section>
  <?php endforeach ?>
</div>

<?php if (!$items): ?>
  <p class="list-empty"><?= t('아직 글이 없어요.') ?></p>
<?php endif ?>
<?php endif ?>
