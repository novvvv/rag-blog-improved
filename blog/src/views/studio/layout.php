<?php /* 글쓰기 화면들(편집기, 로그인, 글 관리)의 틀. 블로그 디자인과 상관없이 같은 모양이고 라이트/다크만 따른다 (app.php의 render_studio) */ ?>
<!DOCTYPE html>
<html lang="ko" data-theme="<?= $theme ?>">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= h($title) ?> · doildev</title>
    <link rel="icon" href="data:,">
    <?php if (is_admin()): ?><meta name="csrf-token" content="<?= h(csrf_token()) ?>"><?php endif ?>
    <!-- 화면 글자 Pretendard, 본문 Noto Serif KR — 모두 SIL OFL -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600&display=swap">
    <link rel="stylesheet" href="<?= asset('/studio.css') ?>">
  </head>
  <body class="studio studio-<?= h($view) ?>">
<?= $content ?>
  </body>
</html>
