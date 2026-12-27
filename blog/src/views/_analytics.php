<?php /* 방문 통계 (세 디자인의 layout.php가 <head>에서 부름). 측정 ID가 있을 때만 나오고, 운영진이 보는 화면에는 data-own을 붙여 세지 않게 한다 (public/analytics.js) */ ?>
<?php if (ga_id() !== null): ?>
    <script defer src="<?= asset('/analytics.js') ?>" data-id="<?= ga_id() ?>"<?= $own ? ' data-own' : '' ?>></script>
<?php endif ?>
