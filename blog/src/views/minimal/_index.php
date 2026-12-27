<?php
/* 카테고리: 왼쪽 위 가는 선 두 줄(글자 없음)을 누르면 그 아래로 목록이 펼쳐진다 (layout.php, 여닫기는 public/theme.js).
   위 메뉴와 같은 작은 회색 글씨. 하위는 조금 작게 들여 쓰고, 지금 보는 카테고리(글 화면이면 그 글의 카테고리)만 밝게.
   이름 옆 (숫자)는 지금 보는 언어판의 글 수. 상위는 하위 글까지 센다 (?category=cs 가 하위 글까지 보여주듯) */
$here = isset($filter['all']) ? 'all' : ($filter['category'] ?? (isset($post['page']) ? $post['page'] : null));
$counts = category_counts();
foreach (CATEGORY_PARENTS as $child => $parent) {
    $counts[$parent] += $counts[$child];
}
$total = array_sum(array_diff_key($counts, CATEGORY_PARENTS)); // 상위끼리만 더해야 하위 글이 두 번 세지지 않는다
$order = 0; // 열릴 때 위에서부터 차례로 나타나게 (--i)
$link = function (string $href, string $label, int $count, bool $current) use (&$order): void { /* $label은 HTML (category_label) */ ?>
  <a href="<?= h($href) ?>" style="--i: <?= $order++ ?>"<?= $current ? ' aria-current="page"' : '' ?>><?= $label ?> <span>(<?= $count ?>)</span></a>
<?php };
?>
<button id="open-index" class="index-open" type="button" aria-expanded="false" aria-controls="index" aria-label="Categories" title="Categories"><i aria-hidden="true"></i></button>
<nav id="index" class="index" aria-label="Categories">
  <ol class="tree">
    <li><?php $link('/posts', 'All', $total, $here === 'all') ?></li>
    <?php foreach (CATEGORY_NAMES as $page => $name): if (isset(CATEGORY_PARENTS[$page])) continue ?>
      <li>
        <?php $link("/?category=$page", category_label($page), $counts[$page], $here === $page) ?>
        <?php if ($children = array_keys(CATEGORY_PARENTS, $page, true)): ?>
          <ol>
            <?php foreach ($children as $child): ?><li><?php $link("/?category=$child", h(CATEGORY_NAMES[$child]), $counts[$child], $here === $child) ?></li><?php endforeach ?>
          </ol>
        <?php endif ?>
      </li>
    <?php endforeach ?>
  </ol>
</nav>
