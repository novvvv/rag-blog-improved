<?php
/* 글 목록 (잡지의 'About' 지면처럼):
   큰 제목 → 가운데 짧은 소개 → 두 단 양쪽 맞춤 소개글 → 카테고리 → 두 단 달별 글 목록.
   ?category= 나 ?month= 로 좁혀 들어오면 소개글 없이 제목과 목록만 */
$items = array_merge(...array_values($sections));
usort($items, fn($a, $b) => [$b['created_at'], $b['id']] <=> [$a['created_at'], $a['id']]);
$months = [];
foreach ($items as $item) {
    $months[substr($item['created_at'], 0, 7)][] = $item;
}
$heading = isset($filter['tag']) ? '#' . $filter['tag'] : (isset($filter['category']) ? category_name($filter['category']) : (isset($filter['month']) ? format_month($filter['month']) : null));
?>
<h1 class="title"><?= $heading ? h($heading) : 'doildev' ?></h1>
<?php if (!$heading) require __DIR__ . '/_nav.php' ?>

<?php if ($heading): ?>
  <p class="intro"><?= sprintf(t('글 %d개'), count($items)) ?><br><a href="/"><?= t('처음으로') ?></a></p>
<?php else: ?>
  <p class="intro">
    <?= INTRO_HTML[lang()]['tagline'] ?>
  </p>

  <div class="prose about">
    <div class="about-left">
      <?php foreach (INTRO_HTML[lang()]['about'] as $paragraph): ?><p><?= $paragraph ?></p><?php endforeach /* 소개글은 src/i18n.php */ ?>
    </div>
    <div class="about-awards about-papers">
      <h2>Papers</h2>
      <ol>
        <?php foreach (ABOUT_ME['papers'] as [$venue, $paper]): ?>
          <li><span><?= h($venue) ?></span> <?= h($paper) ?></li>
        <?php endforeach ?>
      </ol>
    </div>
    <div class="about-awards">
      <h2>Awards</h2>
      <ol>
        <?php foreach (ABOUT_ME['awards'] as [$year, $contest, $prize]): ?>
          <li><span><?= h($year) ?></span> <?= h($contest) ?> <em><?= h($prize) ?></em></li>
        <?php endforeach ?>
      </ol>
    </div>
  </div>
  </div>
<?php endif ?>

<nav class="filter" aria-label="<?= t('카테고리') ?>">
  <a href="/"<?= !$filter ? ' aria-current="page"' : '' ?>><?= t('전체') ?></a>
  <?php foreach (CATEGORY_NAMES as $page => $name): ?>
    <a href="/?category=<?= $page ?>"<?= isset(CATEGORY_PARENTS[$page]) ? ' class="sub"' : '' ?><?= ($filter['category'] ?? null) === $page ? ' aria-current="page"' : '' ?>><?= h(t($name)) ?></a>
  <?php endforeach ?>
</nav>

<div class="columns list">
  <?php foreach ($months as $month => $list): ?>
    <section class="month">
      <h2><?= format_month($month) ?></h2>
      <ol>
        <?php foreach ($list as $item): ?>
          <li><a href="/posts/<?= $item['id'] ?>"><?= h($item['title']) ?></a> <span><?= h(category_name($item['page'])) ?></span></li>
        <?php endforeach ?>
      </ol>
    </section>
  <?php endforeach ?>
</div>

<?php if (!$items): ?>
  <p class="intro"><?= t('아직 글이 없어요.') ?></p>
<?php endif ?>
