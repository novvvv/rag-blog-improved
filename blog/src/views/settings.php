<?php
/* 설정 창: 두 디자인의 layout.php가 함께 쓴다. 고르면 POST /settings 가 쿠키에 저장하고 지금 화면으로 돌아온다.
   JS가 있으면 테마는 바로 바뀌고 디자인은 고르는 즉시 저장된다 (public/theme.js). 모양은 각 디자인의 CSS가 정한다 */
$back = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$notes = [
    'retro' => '80년대 컴퓨터 창, 픽셀 글꼴',
    'minimal' => '종이색 바탕, 세리프, 가운데 정렬',
    'record' => '레코드판, 트랙리스트, 큰 제목',
    'light' => '밝은 바탕',
    'dark' => '어두운 바탕',
];
?>
<dialog id="settings" class="settings" aria-labelledby="settings-title">
  <form method="post" action="/settings" class="settings-form">
    <input type="hidden" name="back" value="<?= h($back) ?>">
    <div class="settings-head">
      <h2 id="settings-title"><?= t('설정') ?></h2>
      <button type="button" class="settings-close" data-close aria-label="<?= t('닫기') ?>">×</button>
    </div>
    <div class="settings-body">
      <?php foreach (['design' => [DESIGNS, $design, '디자인'], 'theme' => [THEMES, $theme, '테마']] as $name => [$choices, $chosen, $legend]): ?>
        <fieldset class="choice">
          <legend><?= t($legend) ?></legend>
          <div class="options">
            <?php foreach ($choices as $value => $label): ?>
              <label class="option">
                <input type="radio" name="<?= $name ?>" value="<?= $value ?>"<?= $value === $chosen ? ' checked' : '' ?>>
                <span class="preview preview-<?= $value ?>" aria-hidden="true"><i></i><i></i><i></i></span>
                <span class="option-name"><?= t($label) ?></span>
                <span class="option-note"><?= t($notes[$value]) ?></span>
              </label>
            <?php endforeach ?>
          </div>
        </fieldset>
      <?php endforeach ?>
    </div>
    <div class="settings-foot">
      <button type="button" class="btn" data-close><?= t('닫기') ?></button>
      <button class="btn primary"><?= t('저장') ?></button>
    </div>
  </form>
</dialog>
