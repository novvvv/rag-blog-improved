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
<h1 class="title"><?= $heading ? h($heading) : 'doildev' ?></h1>
<?php if (!$heading) require __DIR__ . '/_nav.php' ?>

<?php if ($heading): ?>
  <p class="intro">글 <?= count($items) ?>개<br><a href="/">처음으로</a></p>
<?php else: ?>
  <p class="intro">
    Backend<br>
    engineer,<br>
    <em>최도일</em>의<br>
    공부와 만든 것들의 기록.
  </p>

  <div class="prose about">
    <div class="about-left">
      <p>책임감을 코드로 증명하는 백엔드 엔지니어 최도일입니다. 공주대학교 컴퓨터공학부에서 공부하며 <em>Spring Boot와 FastAPI</em>로 서버를 만들고, RAG 챗봇과 그 평가 파이프라인을 다룹니다. 보안 동아리 Nimda Security 회장 시절 동아리 사이트의 데이터가 사라지는 일을 겪은 뒤로, 데이터를 지키는 일을 기능보다 먼저 생각합니다.</p>
      <p>2021년부터 기술 블로그 <a href="https://novlog.tistory.com/" target="_blank" rel="noopener">nov.Zip</a>에 380여 편의 글을 써 왔고, 그 글을 근거로 답하는 RAG 챗봇을 만들어 KCC 2026 논문으로 이어 갔습니다. 이 블로그는 그다음 실험장입니다. 챗봇 앞에 <em>프롬프트 인젝션 탐지 필터</em>를 두고, 놓친 질문을 다시 학습시키는 MLOps 파이프라인을 붙였습니다. 코드는 <a href="https://github.com/novvvv" target="_blank" rel="noopener">GitHub</a>에 있습니다.</p>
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
      <span class="caption-title">Notes <em>of</em> doil—</span>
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
