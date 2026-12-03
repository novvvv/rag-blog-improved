<?php /* 운영진 로그인. 비밀번호는 run.sh가 터미널에 알려 준 값 (BLOG_ADMIN_PASSWORD) */ ?>
<main class="login">
  <a class="studio-logo" href="/">doildev</a>
  <h1>운영진 로그인</h1>
  <?php if (!writing_enabled()): ?>
    <p class="login-note">글쓰기 기능이 꺼져 있습니다. 블로그를 <code>BLOG_ADMIN_PASSWORD</code>와 함께 켜 주세요 (<code>./run.sh</code>는 자동으로 정합니다).</p>
  <?php else: ?>
    <form method="post" action="/login" class="login-form">
      <input type="hidden" name="next" value="<?= h($next) ?>">
      <label for="password">비밀번호</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
      <?php if ($error): ?><p class="form-error" role="alert"><?= h($error) ?></p><?php endif ?>
      <button class="primary-btn">로그인</button>
    </form>
  <?php endif ?>
  <a class="back-link" href="/">← 블로그로 돌아가기</a>
</main>
