<?php /* 레트로 디자인의 틀: 위쪽 메뉴 막대 + 데스크톱. 각 화면의 내용은 $content 자리에 들어간다 (app.php의 render) */ ?>
<!DOCTYPE html>
<html lang="ko" data-design="retro" data-theme="<?= $theme ?>">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= h($title) ?></title>
    <link rel="icon" href="data:,">
    <!-- 한글 픽셀 글꼴 (Galmuri, SIL OFL) -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css">
    <link rel="stylesheet" href="<?= asset('/retro.css') ?>">
    <link rel="stylesheet" href="<?= asset('/settings.css') ?>">
<?php require __DIR__ . '/../_math.php' ?>
  </head>
  <body>
    <header class="menubar">
      <a class="logo" href="/"><span class="icon lock" aria-hidden="true"></span>님다 OS</a>
      <nav>
        <a href="/"<?= $current === 'posts' ? ' class="current"' : '' ?>>글</a>
        <?php if (chat_enabled()): ?><a href="/chat"<?= $current === 'chat' ? ' class="current"' : '' ?>>챗봇</a><?php endif ?>
        <?php if (is_admin()): ?><a href="/write">글쓰기</a><a href="/manage">관리</a><?php endif ?>
        <?php if (!is_admin() && writing_enabled()): ?><a href="/login">운영진</a><?php endif ?>
      </nav>
      <button id="theme" class="theme" type="button"><?= $theme === 'dark' ? '라이트' : '다크' ?></button>
      <button id="open-settings" class="theme" type="button" aria-haspopup="dialog">설정</button>
      <time id="clock" class="clock"></time>
    </header>

    <main class="desktop">
<?= $content ?>
    </main>

<?php require __DIR__ . '/../settings.php' ?>
    <script src="<?= asset('/theme.js') ?>"></script>
<?php if (str_contains($content, 'class="demo"')): /* 본문에 움직이는 그림이 있는 글만 */ ?>
    <script src="<?= asset('/demos.js') ?>"></script>
<?php endif ?>
  </body>
</html>
