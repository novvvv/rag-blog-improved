<?php /* About: 메인에 있던 세 단 (소개글 | 논문 | 수상) 그대로. 소개글은 src/i18n.php, 논문·수상은 src/about.php */ ?>
<h1 class="title">About</h1>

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
