<?php /* 작은 가로 메뉴. 메인(index.php)은 큰 제목 바로 아래에, 다른 화면은 머리말(layout.php)에 넣는다. 한 화면에 한 번만 */ $navShown = true ?>
<nav class="menu" aria-label="<?= t('메뉴') ?>">
  <a href="/"<?= $current === 'posts' ? ' aria-current="page"' : '' ?>><?= t('글') ?></a>
  <a href="/about"<?= $current === 'about' ? ' aria-current="page"' : '' ?>>About</a>
  <?php if (chat_enabled()): ?><a href="/chat"<?= $current === 'chat' ? ' aria-current="page"' : '' ?>><?= t('챗봇') ?></a><?php endif ?>
  <?php if ($dashboard = admin_url()): ?><a href="<?= h($dashboard) ?>" target="_blank" rel="noopener"><?= t('대시보드') ?></a><?php endif ?>
  <?php if (is_admin()): ?><a href="/write"><?= t('글쓰기') ?></a><a href="/manage"><?= t('관리') ?></a><?php endif ?>
  <a href="https://github.com/novvvv" target="_blank" rel="noopener">GitHub</a>
  <button id="theme" type="button" data-light="<?= t('라이트') ?>" data-dark="<?= t('다크') ?>" data-label="<?= t('%s 모드로 바꾸기') ?>"><?= $theme === 'dark' ? t('라이트') : t('다크') ?></button>
  <button id="open-settings" type="button" aria-haspopup="dialog"><?= t('설정') ?></button>
  <?php $other = lang() === 'ja' ? 'ko' : 'ja' /* 지금과 다른 언어 이름을 그 언어로 */ ?>
  <a class="lang" href="<?= h(lang_switch_url()) ?>" lang="<?= $other ?>" hreflang="<?= $other ?>" title="<?= t('언어') ?>"><?= LANGS[$other] ?></a>
</nav>
