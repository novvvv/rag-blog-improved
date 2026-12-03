<?php /* 글쓰기 화면 위쪽 막대: 로고, 블로그·글 관리·글쓰기 링크, 로그아웃. $barExtra 자리에 편집기 버튼이 들어간다 */ ?>
<header class="studio-bar">
  <a class="studio-logo" href="/">doildev <span><?= h($barTitle ?? '글 관리') ?></span></a>
  <nav class="studio-nav" aria-label="글쓰기 메뉴">
    <?= $barExtra ?? '' ?>
    <a href="/manage"<?= ($view ?? '') === 'manage' ? ' aria-current="page"' : '' ?>>글 관리</a>
    <a href="/">블로그</a>
    <form method="post" action="/logout"><?= csrf_field() ?><button type="submit">로그아웃</button></form>
  </nav>
</header>
