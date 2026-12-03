<?php
/* 레코드판 그림 (장식). $record = ['label' => 'A1', 'text' => '판 위에 적을 글', 'progress' => 0~1, 'class' => 'spin' 등]
   바깥 링은 진행 막대: 붉은 선이 progress만큼 돌고 끝에 점이 찍힌다 */
$progress = max(0.03, min(0.97, $record['progress'] ?? 0.62));
$angle = deg2rad(-90 + 360 * $progress);
?>
<div class="record <?= $record['class'] ?? '' ?>" aria-hidden="true">
  <svg class="ring" viewBox="0 0 100 100">
    <circle class="ring-track" cx="50" cy="50" r="49"/>
    <circle class="ring-fill" cx="50" cy="50" r="49" pathLength="100" stroke-dasharray="<?= round($progress * 100, 2) ?> 100" transform="rotate(-90 50 50)"/>
    <circle class="ring-dot" cx="<?= round(50 + 49 * cos($angle), 2) ?>" cy="<?= round(50 + 49 * sin($angle), 2) ?>" r="1.4"/>
  </svg>
  <div class="disc">
    <div class="label"><span class="bars"><i></i><i></i><i></i><i></i></span></div>
    <span class="disc-text"><?= h($record['label']) ?>. <?= h($record['text']) ?></span>
  </div>
  <div class="sheen"></div>
</div>
