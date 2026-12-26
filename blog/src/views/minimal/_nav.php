<?php /* 작은 가로 메뉴. 메인(index.php)은 큰 제목 바로 아래에, 다른 화면은 머리말(layout.php)에 넣는다. 한 화면에 한 번만.
   라이트·다크는 글자 대신 가는 선 그림(SVG). 다크에서는 해, 라이트에서는 달 (누르면 그쪽으로 바뀐다) */ $navShown = true;
$next = $theme === 'dark' ? t('라이트') : t('다크') ?>
<nav class="menu" aria-label="<?= t('메뉴') ?>">
  <a href="/"<?= $current === 'posts' ? ' aria-current="page"' : '' ?>>Home</a>
  <a href="/about"<?= $current === 'about' ? ' aria-current="page"' : '' ?>>About</a>
  <?php if (chat_enabled()): ?><a href="/chat"<?= $current === 'chat' ? ' aria-current="page"' : '' ?>><?= t('챗봇') ?></a><?php endif ?>
  <?php if ($dashboard = admin_url()): ?><a href="<?= h($dashboard) ?>" target="_blank" rel="noopener"><?= t('대시보드') ?></a><?php endif ?>
  <a href="https://github.com/novvvv" target="_blank" rel="noopener">GitHub</a>
  <button id="theme" class="icon-btn" type="button" data-icon data-light="<?= t('라이트') ?>" data-dark="<?= t('다크') ?>" data-label="<?= t('%s 모드로 바꾸기') ?>"
          aria-label="<?= h(sprintf(t('%s 모드로 바꾸기'), $next)) ?>" title="<?= h(sprintf(t('%s 모드로 바꾸기'), $next)) ?>">
    <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>
    <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.3 6.3 0 0 0 10.1 10.1Z"/></svg>
  </button>
  <?php $other = lang() === 'ja' ? 'ko' : 'ja' /* 지금과 다른 언어 이름을 그 언어로 */ ?>
  <a class="lang" href="<?= h(lang_switch_url()) ?>" lang="<?= $other ?>" hreflang="<?= $other ?>" title="<?= t('언어') ?>"><?= LANGS[$other] ?></a>
</nav>
