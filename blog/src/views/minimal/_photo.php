<?php /* 글 사진 한 장 (작게, 가운데). $photo = ['post' => 글]. 사진이 없으면 아무것도 그리지 않는다 */ ?>
<?php if ($src = post_image($photo['post'])): ?>
  <figure class="photo"><img src="<?= $src ?>" alt=""></figure>
<?php endif ?>
