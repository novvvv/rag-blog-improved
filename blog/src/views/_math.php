<?php /* 본문에 수식($…$)이 있는 글만 KaTeX를 불러온다 (세 디자인의 layout.php가 <head>에서 부름). 버전을 고정하고 integrity로 파일이 바뀌지 않았는지 확인한다 */ ?>
<?php if (str_contains($content, 'class="math')): ?>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css" integrity="sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG" crossorigin="anonymous">
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js" integrity="sha384-a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE" crossorigin="anonymous"></script>
    <script defer src="<?= asset('/math.js') ?>"></script>
<?php endif ?>
