<?php /* 미니멀 디자인의 틀: 가운데 작은 이름과 메뉴 한 줄 + 좁은 가운데 단 + 작은 꼬리말. 내용은 $content 자리에 (app.php의 render) */ ?>
<!DOCTYPE html>
<html lang="<?= lang() ?>" data-design="minimal" data-theme="<?= $theme ?>">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= h($title) ?></title>
    <link rel="icon" href="data:,">
    <!-- 영문 큰 제목 Cormorant Garamond, 한글 마루 부리(네이버 한글 웹폰트, minimal.css의 @font-face), 일본어는 Noto Serif JP — 모두 SIL OFL -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="preconnect" href="https://hangeul.pstatic.net" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Noto+Serif+JP:wght@400;600&display=swap"><?php /* JP는 글 속 일본어용. 글자 묶음으로 나뉘어 있어 일본어가 있는 화면에서만 받는다 */ ?>
    <link rel="stylesheet" href="<?= asset('/minimal.css') ?>">
    <link rel="stylesheet" href="<?= asset('/settings.css') ?>">
<?php require __DIR__ . '/../_math.php' ?>
<?php require __DIR__ . '/../_code.php' ?>
<?php require __DIR__ . '/../_analytics.php' ?>
  </head>
  <body>
<?php require __DIR__ . '/_index.php' /* 왼쪽 위 카테고리 버튼과 창 */ ?>
    <header class="site">
<?php if (empty($navShown)) require __DIR__ . '/_nav.php' /* 메인은 큰 제목 아래에 직접 넣는다 */ ?>
    </header>

    <main class="page">
<?= $content ?>
    </main>

    <footer class="site-footer">© <?= date('Y') ?> doildev</footer><?php /* 운영진 링크는 두지 않는다: /login, /manage 주소로 직접 */ ?>

    <script src="<?= asset('/theme.js') ?>"></script>
<?php if (str_contains($content, 'class="demo"')): /* 본문에 움직이는 그림이 있는 글만 */ ?>
    <script src="<?= asset('/demos.js') ?>"></script>
<?php endif ?>
  </body>
</html>
