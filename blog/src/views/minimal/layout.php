<?php /* 미니멀 디자인의 틀: 가운데 작은 이름과 메뉴 한 줄 + 좁은 가운데 단 + 작은 꼬리말. 내용은 $content 자리에 (app.php의 render) */ ?>
<!DOCTYPE html>
<html lang="<?= lang() ?>" data-design="minimal" data-theme="<?= $theme ?>">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= h($title) ?></title>
    <link rel="icon" href="data:,">
    <!-- 영문 큰 제목 Cormorant Garamond, 한글 Noto Serif KR, 일본어 화면은 Noto Serif JP — 모두 SIL OFL -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Noto+Serif+KR:wght@400;600<?= lang() === 'ja' || ($post['lang'] ?? null) === 'ja' ? '&family=Noto+Serif+JP:wght@400;600' : '' ?>&display=swap">
    <link rel="stylesheet" href="<?= asset('/minimal.css') ?>">
    <link rel="stylesheet" href="<?= asset('/settings.css') ?>">
<?php require __DIR__ . '/../_math.php' ?>
  </head>
  <body>
    <header class="site">
<?php if (empty($navShown)) require __DIR__ . '/_nav.php' /* 메인은 큰 제목 아래에 직접 넣는다 */ ?>
    </header>

    <main class="page">
<?= $content ?>
    </main>

    <footer class="site-footer">© <?= date('Y') ?> doildev<?php if (!is_admin() && writing_enabled()): ?> · <a href="/login"><?= t('관리') ?></a><?php endif ?></footer>

<?php require __DIR__ . '/../settings.php' ?>
    <script src="<?= asset('/theme.js') ?>"></script>
<?php if (str_contains($content, 'class="demo"')): /* 본문에 움직이는 그림이 있는 글만 */ ?>
    <script src="<?= asset('/demos.js') ?>"></script>
<?php endif ?>
  </body>
</html>
