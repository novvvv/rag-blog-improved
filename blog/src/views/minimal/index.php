<?php
/* 글 목록 (잡지의 'About' 지면처럼):
   큰 제목 → 가운데 짧은 소개 → 두 단 양쪽 맞춤 소개글 → 작은 사진과 최근 글 → 카테고리 → 두 단 달별 글 목록.
   ?category= 나 ?month= 로 좁혀 들어오면 소개글 없이 제목과 목록만 */
$items = array_merge(...array_values($sections));
usort($items, fn($a, $b) => [$b['created_at'], $b['id']] <=> [$a['created_at'], $a['id']]);
$months = [];
foreach ($items as $item) {
    $months[substr($item['created_at'], 0, 7)][] = $item;
}
$latest = $items[0] ?? null;
$heading = isset($filter['tag']) ? '#' . $filter['tag'] : (isset($filter['category']) ? category_name($filter['category']) : (isset($filter['month']) ? format_month($filter['month']) : null));
?>
<h1 class="title"><?= $heading ? h($heading) : 'NIMDA' ?></h1>
<?php if (!$heading) require __DIR__ . '/_nav.php' ?>

<?php if ($heading): ?>
  <p class="intro">글 <?= count($items) ?>개<br><a href="/">처음으로</a></p>
<?php else: ?>
  <p class="intro">
    A<br>
    student-run<br>
    교내 개발 동아리, <em>님다</em>의<br>
    공지와 스터디 기록.
  </p>

  <div class="prose about">
    <div class="about-left">
      <p>NIMDA는 2019년에 만들어진 교내 개발 동아리입니다. <em>웹 개발, 알고리즘, 보안</em> 세 분야를 함께 공부하며, 정기 모임은 매주 수요일 저녁 7시 공학관 302호에서 열립니다. 지금 회원은 약 40명입니다.</p>
      <p>스터디마다 한 사람이 발표를 맡고, 학기마다 해커톤을 엽니다. 선배 한 명과 신입 두세 명이 짝을 이루는 <em>멘토링</em>이 있고, 활동은 마일리지로 쌓입니다. 이 블로그에는 그 공지와 기록을 모으고, 글을 읽고 답하는 챗봇과 그 챗봇을 지키는 보안 필터를 직접 만들어 함께 운영합니다.</p>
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

  <?php if ($latest): ?>
    <a class="feature" href="/posts/<?= $latest['id'] ?>">
      <?php $features = array_map('basename', glob(ROOT . '/public/feature_*.{png,jpg,jpeg,webp}', GLOB_BRACE) ?: []);
      natsort($features);
      /* 메인 대표 사진: public/feature_*.png 를 이름 순서대로 나란히 (feature_1_…, feature_2_…). 하나도 없으면 최근 글의 사진 */ ?>
      <?php if ($features): ?>
        <div class="photo-pair">
          <?php foreach ($features as $f): [$w, $hgt] = getimagesize(ROOT . "/public/$f"); ?>
            <figure class="photo photo-feature<?= str_contains($f, 'record') ? ' photo-record' : '' ?>"><img src="/<?= $f ?>?v=<?= filemtime(ROOT . "/public/$f") ?>" alt="" width="<?= $w ?>" height="<?= $hgt ?>"></figure>
          <?php endforeach ?>
        </div>
      <?php else: $photo = ['post' => $latest]; require __DIR__ . '/_photo.php'; endif ?>
      <span class="caption-title">Notes <em>of</em> NIMDA—</span>
      <span class="caption"><?= h($latest['title']) ?><br><em><?= h(category_name($latest['page'])) ?></em> · <?= format_date($latest['created_at']) ?></span>
    </a>
  <?php endif ?>
<?php endif ?>

<nav class="filter" aria-label="카테고리">
  <a href="/"<?= !$filter ? ' aria-current="page"' : '' ?>>전체</a>
  <?php foreach (CATEGORY_NAMES as $page => $name): ?>
    <a href="/?category=<?= $page ?>"<?= ($filter['category'] ?? null) === $page ? ' aria-current="page"' : '' ?>><?= h($name) ?></a>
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
  <p class="intro">아직 글이 없어요.</p>
<?php endif ?>
