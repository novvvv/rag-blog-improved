<?php /* 작은 가로 메뉴. 메인(index.php)은 큰 제목 바로 아래에, 다른 화면은 머리말(layout.php)에 넣는다. 한 화면에 한 번만.
   라이트·다크는 글자 대신 가는 선 그림(SVG). 다크에서는 해, 라이트에서는 달 (누르면 그쪽으로 바뀐다).
   GitHub도 글자 대신 GitHub 로고(옥토캣) 그림. 색은 다른 메뉴 글자와 같다 */ $navShown = true;
$next = $theme === 'dark' ? t('라이트') : t('다크') ?>
<nav class="menu" aria-label="<?= t('메뉴') ?>">
  <a href="/"<?= $current === 'posts' ? ' aria-current="page"' : '' ?>>Home</a>
  <a href="/about"<?= $current === 'about' ? ' aria-current="page"' : '' ?>>About</a>
  <?php if (chat_enabled()): ?><a href="/chat"<?= $current === 'chat' ? ' aria-current="page"' : '' ?>><?= t('챗봇') ?></a><?php endif ?>
  <?php if ($dashboard = admin_url()): ?><a href="<?= h($dashboard) ?>" target="_blank" rel="noopener"><?= t('대시보드') ?></a><?php endif ?>
  <a href="/guestbook"<?= $current === 'guestbook' ? ' aria-current="page"' : '' ?>>Guest</a>
  <a class="nav-icon" href="https://github.com/novvvv" target="_blank" rel="noopener" aria-label="GitHub" title="GitHub">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>
  </a>
  <button id="theme" class="icon-btn" type="button" data-icon data-light="<?= t('라이트') ?>" data-dark="<?= t('다크') ?>" data-label="<?= t('%s 모드로 바꾸기') ?>"
          aria-label="<?= h(sprintf(t('%s 모드로 바꾸기'), $next)) ?>" title="<?= h(sprintf(t('%s 모드로 바꾸기'), $next)) ?>">
    <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>
    <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.3 6.3 0 0 0 10.1 10.1Z"/></svg>
  </button>
  <?php $other = lang() === 'ja' ? 'ko' : 'ja' /* 지금과 다른 언어 이름을 그 언어로 */ ?>
  <a class="lang" href="<?= h(lang_switch_url()) ?>" lang="<?= $other ?>" hreflang="<?= $other ?>" title="<?= t('언어') ?>"><?= LANGS[$other] ?></a>
</nav>
