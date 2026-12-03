<?php /* 작은 가로 메뉴. 메인(index.php)은 큰 제목 바로 아래에, 다른 화면은 머리말(layout.php)에 넣는다. 한 화면에 한 번만 */ $navShown = true ?>
<nav class="menu" aria-label="메뉴">
  <a href="/"<?= $current === 'posts' ? ' aria-current="page"' : '' ?>>글</a>
  <a href="/chat"<?= $current === 'chat' ? ' aria-current="page"' : '' ?>>챗봇</a>
  <?php if ($dashboard = admin_url()): ?><a href="<?= h($dashboard) ?>" target="_blank" rel="noopener">대시보드</a><?php endif ?>
  <?php if (is_admin()): ?><a href="/write">글쓰기</a><a href="/manage">관리</a><?php endif ?>
  <a href="https://github.com/novvvv" target="_blank" rel="noopener">GitHub</a>
  <button id="theme" type="button"><?= $theme === 'dark' ? '라이트' : '다크' ?></button>
  <button id="open-settings" type="button" aria-haspopup="dialog">설정</button>
</nav>
