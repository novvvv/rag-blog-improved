<?php
/* 카테고리: 왼쪽 위 가는 선 두 줄(글자 없음)을 누르면 그 아래로 목록이 펼쳐진다 (layout.php, 여닫기는 public/theme.js).
   큰 제목과 같은 영문 세리프로 상위를 크게, 하위는 작은 기울임으로 들여 쓴다. 옆의 작은 숫자는 지금 보는 언어판의 글 수.
   지금 보는 카테고리(글 화면이면 그 글의 카테고리)는 밝게, 앞에 짧은 선 */
$counts = category_counts();
$here = isset($filter['all']) ? 'all' : ($filter['category'] ?? (isset($post['page']) ? $post['page'] : null));
$total = function (string $page) use ($counts): int { // 상위는 하위 글까지 더한다
    return $counts[$page] + array_sum(array_map(fn($child) => $counts[$child], array_keys(CATEGORY_PARENTS, $page, true)));
};
$order = 0; // 열릴 때 위에서부터 차례로 나타나게 (--i)
$link = function (string $href, string $name, int $count, bool $current) use (&$order): void { ?>
  <a href="<?= h($href) ?>" style="--i: <?= $order++ ?>"<?= $current ? ' aria-current="page"' : '' ?>><?= h($name) ?><sup><?= $count ?></sup></a>
<?php };
?>
<button id="open-index" class="index-open" type="button" aria-expanded="false" aria-controls="index" aria-label="Categories" title="Categories"><i aria-hidden="true"></i></button>
<nav id="index" class="index" aria-label="Categories">
  <ol class="tree">
    <li><?php $link('/posts', 'All', array_sum($counts), $here === 'all') ?></li>
    <?php foreach (CATEGORY_NAMES as $page => $name): if (isset(CATEGORY_PARENTS[$page])) continue ?>
      <li>
        <?php $link("/?category=$page", $name, $total($page), $here === $page) ?>
        <?php if ($children = array_keys(CATEGORY_PARENTS, $page, true)): ?>
          <ol>
            <?php foreach ($children as $child): ?><li><?php $link("/?category=$child", CATEGORY_NAMES[$child], $counts[$child], $here === $child) ?></li><?php endforeach ?>
          </ol>
        <?php endif ?>
      </li>
    <?php endforeach ?>
  </ol>
</nav>
