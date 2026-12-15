<?php /* 레코드 디자인의 틀: 회색 바탕 위에 레코드 슬리브 같은 종이 카드 한 장. 위아래에 작은 표기. 내용은 $content 자리에 (app.php의 render) */ ?>
<!DOCTYPE html>
<html lang="ko" data-design="record" data-theme="<?= $theme ?>">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= h($title) ?></title>
    <link rel="icon" href="data:,">
    <!-- 본문·한글 제목 Pretendard, 큰 영문 제목 Anton, 작은 표기 IBM Plex Mono — 모두 SIL OFL -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;500&display=swap">
    <link rel="stylesheet" href="<?= asset('/record.css') ?>">
    <link rel="stylesheet" href="<?= asset('/settings.css') ?>">
<?php require __DIR__ . '/../_math.php' ?>
  </head>
  <body>
    <p class="stamp"><b>NIMDA</b><span>Club records</span></p>

    <div class="sleeve">
      <header class="masthead">
        <a class="logo" href="/">N/D</a>
        <nav class="nav" aria-label="메뉴">
          <a href="/"<?= $current === 'posts' ? ' aria-current="page"' : '' ?>>글</a>
          <?php if (chat_enabled()): ?><a href="/chat"<?= $current === 'chat' ? ' aria-current="page"' : '' ?>>챗봇</a><?php endif ?>
          <?php if (is_admin()): ?><a href="/write">글쓰기</a><a href="/manage">관리</a><?php endif ?>
          <?php if (!is_admin() && writing_enabled()): ?><a href="/login">운영진</a><?php endif ?>
        </nav>
        <div class="tools">
          <button id="theme" class="tool" type="button"><?= $theme === 'dark' ? '라이트' : '다크' ?></button>
          <button id="open-settings" class="tool" type="button" aria-haspopup="dialog">설정</button>
        </div>
      </header>

      <main>
<?= $content ?>
      </main>
    </div>

    <p class="stamp"><b>Since 2019</b><span>© <?= date('Y') ?> 님다 · 교내 개발 동아리</span></p>

<?php require __DIR__ . '/../settings.php' ?>
    <script src="<?= asset('/theme.js') ?>"></script>
<?php if (str_contains($content, 'class="demo"')): /* 본문에 움직이는 그림이 있는 글만 */ ?>
    <script src="<?= asset('/demos.js') ?>"></script>
<?php endif ?>
  </body>
</html>
