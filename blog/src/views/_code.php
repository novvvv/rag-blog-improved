<?php /* 본문에 언어를 고른 코드 블록(```java …)이 있는 글만 highlight.js를 불러와 색칠한다 (public/code.js). 버전을 고정하고 integrity로 파일이 바뀌지 않았는지 확인한다.
   색은 minimal.css의 --code-* (라이트·다크). 스크립트가 꺼져 있거나 못 받으면 색 없이 그대로 보인다 */ ?>
<?php if (str_contains($content, '<pre class="code" data-lang=')): ?>
    <script defer src="https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.13.0/highlight.min.js" integrity="sha384-UMsiOjbmGv1ol2vjUtOTDPN71jmOgxg9XMx1COgalJlvYvOoWBCdSHphcif+1FuY" crossorigin="anonymous"></script>
    <script defer src="<?= asset('/code.js') ?>"></script>
<?php endif ?>
