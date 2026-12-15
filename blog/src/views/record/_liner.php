<?php /* 라이너 노트: 동아리 소개 + 크레딧(모임 정보) + 월별 보관함. 앨범 속지처럼 맨 아래에 둔다 */ ?>
<section class="liner">
  <p class="mono accent-label">Liner notes</p>
  <div class="liner-grid">
    <div>
      <h2>님다는 같이 만드는 동아리입니다</h2>
      <p class="soft">2019년에 만들어진 교내 개발 동아리입니다. 웹 개발, 알고리즘, 보안 세 분야를 함께 공부하고, 한 학기에 한 번 해커톤을 엽니다.</p>
      <?php if (chat_enabled()): ?><a class="btn" href="/chat">챗봇에게 물어보기 ↗</a><?php endif ?>
    </div>
    <dl class="credits">
      <div><dt>정기 모임</dt><dd>매주 수요일 19:00</dd></div>
      <div><dt>장소</dt><dd>공학관 302호</dd></div>
      <div><dt>분야</dt><dd>웹 · 알고리즘 · 보안</dd></div>
      <div><dt>회원</dt><dd>약 40명</dd></div>
    </dl>
    <div>
      <p class="mono credits-title">Archive</p>
      <ul class="archive">
        <?php foreach (archive_months() as $month): ?>
          <li><span><?= format_month($month['month']) ?></span><span><?= $month['count'] ?> tracks</span></li>
        <?php endforeach ?>
      </ul>
    </div>
  </div>
</section>
