<?php
// 본문 형식(src/markdown.php) 시험. 실행: php blog/tests/markdown_test.php
// 가장 중요한 것은 XSS: 무엇을 저장하든 정해진 태그 말고는 HTML이 나가면 안 된다.

require __DIR__ . '/../src/markdown.php';
function h(?string $text): string { return htmlspecialchars($text ?? '', ENT_QUOTES, 'UTF-8'); }

$failed = 0;
function check(string $name, bool $ok): void
{
    global $failed;
    echo ($ok ? '  ok   ' : '  FAIL ') . $name . "\n";
    $failed += $ok ? 0 : 1;
}

// ── 블록 ──
check('문단과 줄바꿈', render_body("첫 줄\n둘째 줄\n\n새 문단") === "<p>첫 줄<br>\n둘째 줄</p>\n<p>새 문단</p>\n");
check('제목', str_contains(render_body("## 큰 제목\n### 작은 제목"), "<h2>큰 제목</h2>\n<h3>작은 제목</h3>"));
check('인용 안 문단', render_body("> 하나\n>\n> 둘") === "<blockquote><p>하나</p><p>둘</p></blockquote>\n");
check('글머리 목록', render_body("- 사과\n- 배") === "<ul><li>사과</li><li>배</li></ul>\n");
check('번호 목록', render_body("1. 하나\n2. 둘") === "<ol><li>하나</li><li>둘</li></ol>\n");
check('구분선', render_body("위\n\n---\n\n아래") === "<p>위</p>\n<hr>\n<p>아래</p>\n");
check('올린 사진', str_contains(render_body('![동방](/uploads/0123456789abcdef0123456789abcdef.jpg)'),
    '<figure><img src="/uploads/0123456789abcdef0123456789abcdef.jpg" alt="동방" loading="lazy"></figure>'));
// ── 사진 폭 · 나란히 ──
$a = '/uploads/' . str_repeat('a', 32) . '.png';
$b = '/uploads/' . str_repeat('b', 32) . '.jpg';
$c = '/uploads/' . str_repeat('c', 32) . '.webp';
check('사진 폭', render_body("![x]($a){60%}") === "<figure style=\"width:60%\"><img src=\"$a\" alt=\"x\" loading=\"lazy\"></figure>\n");
check('사진 폭 100%는 폭 없음', render_body("![x]($a){100%}") === "<figure><img src=\"$a\" alt=\"x\" loading=\"lazy\"></figure>\n");
check('사진 폭이 너무 작거나 크면 무시', !str_contains(render_body("![x]($a){5%}") . render_body("![x]($a){150%}"), 'style'));
check('사진 두 장 나란히', render_body("![]($a){40%} ![]($b){60%}") === "<div class=\"photo-row\"><figure style=\"flex:40 1 0%\"><img src=\"$a\" alt=\"\" loading=\"lazy\"></figure><figure style=\"flex:60 1 0%\"><img src=\"$b\" alt=\"\" loading=\"lazy\"></figure></div>\n");
check('나란히: 몫이 없으면 똑같이', substr_count(render_body("![]($a) ![]($b){70%} ![]($c)"), 'flex:1 1 0%') === 3);
check('나란히: 4장은 사진 줄이 아님', !str_contains(render_body("![]($a) ![]($b) ![]($c) ![]($a)"), '<img'));
check('나란히: 올린 사진이 아닌 것이 섞이면 글자', !str_contains(render_body("![]($a) ![](https://x.com/a.jpg)"), '<img'));
check('나란히 줄의 사진 경로', body_upload_paths("![]($a){40%} ![]($b){60%}\n\n![]($c){50%}") === [$a, $b, $c]);
check('글자만: 나란히 줄을 뺌', plain_text("위\n\n![]($a){40%} ![]($b){60%}\n\n아래") === "위\n\n아래");
check('줄 앞 \\ 는 글자', render_body("\\- 목록 아님") === "<p>- 목록 아님</p>\n");
check('기존 더미 글 (기호 없는 글)은 그대로', render_body("정기 모임은 7시입니다. 2~3명이 짝을 이룹니다.") === "<p>정기 모임은 7시입니다. 2~3명이 짝을 이룹니다.</p>\n");

// ── 표 ──
check('표', render_body("| 이름 | 뜻 |\n| --- | --- |\n| a | b |") === "<div class=\"table-wrap\"><table><thead><tr><th>이름</th><th>뜻</th></tr></thead><tbody><tr><td>a</td><td>b</td></tr></tbody></table></div>\n");
check('표: 머리 줄만', render_body("| 이름 |\n| :---: |") === "<div class=\"table-wrap\"><table><thead><tr><th>이름</th></tr></thead></table></div>\n");
check('표: 칸 안의 \\| 는 글자, 꾸밈은 됨', str_contains(render_body("| a \\| b | **굵게** |\n| --- | --- |"), "<th>a | b</th><th><strong>굵게</strong></th>"));
check('표: 칸 안 후리가나', str_contains(render_body("| {漢字\\|かんじ} |\n| --- |"), "<th><ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby></th>"));
check('표: 칸 수는 머리 줄에 맞춤', str_contains(render_body("| a | b |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 |"), "<tr><td>1</td><td></td></tr><tr><td>1</td><td>2</td></tr>"));
check('표: 앞뒤 문단과 나뉨', render_body("위\n| a |\n| --- |\n| 1 |\n아래") === "<p>위</p>\n<div class=\"table-wrap\"><table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>\n<p>아래</p>\n");
check('표: 칸 나눔 줄이 없으면 글자', render_body("| 표 아님 |\n그냥 글") === "<p>| 표 아님 |<br>\n그냥 글</p>\n");
check('표: 줄 앞 \\| 는 글자', render_body("\\| a |\n| --- |") === "<p>| a |<br>\n| --- |</p>\n");
check('표: - 개수 비율이 칸 너비', str_contains(render_body("| a | b | c |\n| " . str_repeat('-', 30) . " | " . str_repeat('-', 10) . " | " . str_repeat('-', 60) . " |"), '<table><colgroup><col style="width:30%"><col style="width:10%"><col style="width:60%"></colgroup><thead>'));
check('표: 모두 --- 이면 너비 안 정함', !str_contains(render_body("| a | b |\n| --- | --- |"), '<col'));
check('표: 칸 나눔 줄의 칸 수가 다르면 너비 안 정함', !str_contains(render_body("| a | b |\n| ------ |"), '<col'));
check('표: 정렬 : 이 있어도 - 만 셈', str_contains(render_body("| a | b |\n| :----: | --- |"), '<col style="width:57.1%"><col style="width:42.9%">'));
// ── 접은글 ──
check('접은글', render_body("+++ 더보기\n안 글\n+++") === "<details class=\"fold\"><summary>더보기</summary><div class=\"fold-body\"><p>안 글</p>\n</div></details>\n");
check('접은글: 제목 꾸밈, 안에 블록', str_contains(render_body("+++ **설정** 과정\n## 단계\n- a\n\n![](/uploads/" . str_repeat('a', 32) . ".png)\n+++"), '<summary><strong>설정</strong> 과정</summary><div class="fold-body"><h2>단계</h2>'));
check('접은글: 겹치기', substr_count(render_body("+++ 밖\n+++ 안\n글\n+++\n+++"), '<details class="fold">') === 2);
check('접은글: 코드 안의 +++ 는 닫는 줄이 아님', str_contains(render_body("+++ 밖\n```\n+++\n```\n+++"), '<pre class="code"><code>+++</code></pre>'));
check('접은글: 닫는 줄이 없으면 글자', render_body("+++ 제목\n글") === "<p>+++ 제목<br>\n글</p>\n");
check('접은글: 앞뒤 문단과 나뉨', str_starts_with(render_body("위\n+++ 제목\n안\n+++\n아래"), "<p>위</p>\n<details") && str_ends_with(render_body("위\n+++ 제목\n안\n+++\n아래"), "</details>\n<p>아래</p>\n"));
check('접은글: 너무 깊으면 글자', substr_count(render_body(str_repeat("+++ a\n", 6) . "글\n" . str_repeat("+++\n", 6)), '<details') === FOLD_MAX_DEPTH);
check('접은글: 제목 HTML은 글자로', str_contains(render_body("+++ <img src=x onerror=alert(1)>\n안\n+++"), '<summary>&lt;img src=x onerror=alert(1)&gt;</summary>'));
check('표: 칸 안 HTML은 글자로', str_contains(render_body("| <img src=x onerror=alert(1)> |\n| --- |"), "<th>&lt;img src=x onerror=alert(1)&gt;</th>"));

// ── 코드 블록 (```) ──
check('코드 블록', render_body("위\n```\nif (a < b) {\n    return 1;\n}\n```\n아래") === "<p>위</p>\n<pre class=\"code\"><code>if (a &lt; b) {\n    return 1;\n}</code></pre>\n<p>아래</p>\n");
check('코드 안은 꾸미지 않음', render_body("```python\ndef f(*args, **kw):\n- x\n## y\n\n> z\n```") === "<pre class=\"code\" data-lang=\"python\"><code>def f(*args, **kw):\n- x\n## y\n\n&gt; z</code></pre>\n");
check('코드 안의 HTML은 글자', render_body("```\n<script>alert(1)</script>\n```") === "<pre class=\"code\"><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre>\n");
check('닫는 줄이 없으면 끝까지 코드', render_body("```\na\n\nb") === "<pre class=\"code\"><code>a\n\nb</code></pre>\n");
check('긴 울타리 안의 ```', render_body("````\n```\n````") === "<pre class=\"code\"><code>```</code></pre>\n");
check('\\``` 는 글자', render_body("\\```") === "<p>```</p>\n");
check('이상한 언어 이름은 코드 블록이 아님', render_body('```"><script>') === "<p>```&quot;&gt;&lt;script&gt;</p>\n");

// ── 움직이는 그림 (::: 이름) ──
check('움직이는 그림', render_body("위\n::: sigmoid\n아래") === "<p>위</p>\n<figure class=\"demo\" data-demo=\"sigmoid\"><figcaption>시그모이드 함수</figcaption></figure>\n<p>아래</p>\n");
check('없는 그림 이름은 글자', render_body("::: rocket") === "<p>::: rocket</p>\n");
check('그림 이름에 HTML은 글자', render_body('::: <img src=x onerror=alert(1)>') === "<p>::: &lt;img src=x onerror=alert(1)&gt;</p>\n");
check('줄 앞 \\ 는 그림이 아니라 글자', render_body("\\::: sigmoid") === "<p>::: sigmoid</p>\n");

// ── 인라인 ──
check('굵게·기울임·밑줄·취소선', render_inline('**굵게** *기울임* ++밑줄++ ~~취소~~') === '<strong>굵게</strong> <em>기울임</em> <u>밑줄</u> <s>취소</s>');
check('링크', render_inline('[님다](https://example.com/a?b=1&c=2)') === '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer nofollow">님다</a>');
check('링크 글자 안 꾸밈', str_contains(render_inline('[**굵은 링크**](https://example.com)'), '><strong>굵은 링크</strong></a>'));
check('\\ 로 기호를 글자로', render_inline('5 \\* 3 = 15, \\*\\*굵게 아님\\*\\*') === '5 * 3 = 15, **굵게 아님**');
check('곱하기 기호 사이 공백', render_inline('2 * 3 * 4') === '2 * 3 * 4');

check('\\= 는 글자 (편집기가 쓴 등호)', render_inline('a \\=\\= b, x\\=\\=y\\=\\=') === 'a == b, x==y==');
check('== 는 이제 꾸밈이 아님 (형광펜 기능 뺌)', render_inline('==글자==') === '==글자==');
check('수식 안 등호는 그대로', render_inline('$a \\= b$') === '<span class="math">$a = b$</span>');

// ── 후리가나 ({漢字|かんじ}) ──
check('후리가나', render_inline('{漢字|かんじ}を読む') === '<ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>を読む');
check('후리가나 여러 개', substr_count(render_inline('{今日|きょう}は{天気|てんき}がいい'), '<ruby>') === 2);
check('굵은 후리가나', render_inline('**{漢字|かんじ}**') === '<strong><ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby></strong>');
check('\\{ 는 글자 (후리가나 아님)', render_inline('\\{a|b\\}') === '{a|b}');
check('| 가 없으면 글자', render_inline('{漢字}') === '{漢字}');
check('수식 안 중괄호는 그대로', render_inline('$\\frac{a|b}{c}$') === '<span class="math">$\\frac{a|b}{c}$</span>');

// ── 수식 ($…$, $$…$$) ──  편집기는 \ 와 + 를 \\, \+ 로 저장한다 (public/editor.js의 escapeText)
check('문장 안 수식', render_inline('결합식($w_0 \\+ w_1 x$)의') === '결합식(<span class="math">$w_0 + w_1 x$</span>)의');
check('수식 안 \\ 는 원래 글자로', render_inline('$-\\\\infty$에서') === '<span class="math">$-\\infty$</span>에서');
check('한 글자 수식', render_inline('확률($P$)은') === '확률(<span class="math">$P$</span>)은');
check('따로 보이는 수식', render_inline('$$\\\\ln(P) = w^T x$$') === '<span class="math math-display">$$\\ln(P) = w^T x$$</span>');
check('여러 줄 수식은 한 줄로 (줄바꿈이 <br>이 되지 않게)', render_body("$$\na = b\n$$") === "<p><span class=\"math math-display\">$$ a = b $$</span></p>\n");
check('수식 안의 *는 기울임이 아님', render_inline('$a *b* c$') === '<span class="math">$a *b* c$</span>');
check('돈 표시는 수식이 아님', render_inline('사과 $5, 배 $10') === '사과 $5, 배 $10');
check('$ 하나만 있으면 글자', render_inline('가격은 $3입니다') === '가격은 $3입니다');

// ── XSS: 정해진 태그 말고는 나가지 않는다 ──
$evil = [
    "+++ <script>alert(1)</script> [x](javascript:alert(1))\n<details open ontoggle=alert(1)>\n+++ \" onclick=alert(1)\n<summary>\n+++\n+++",
    "| <col style=\"background:url(x)\"> | b |\n| ------ | ---- |\n| \" style=x | <colgroup> |",
    "| <script>alert(1)</script> | [x](javascript:alert(1)) |\n| --- | --- |\n| <img src=x onerror=alert(1)> | \" onmouseover=alert(1) |",
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '[누르기](javascript:alert(1))',
    '[누르기](https://a.com" onmouseover="alert(1))',
    '[x](https://a.com/"><script>alert(1)</script>)',
    '![x](https://evil.com/a.jpg)',
    '![x](/uploads/../../etc/passwd)',
    '![a" onerror="alert(1)](/uploads/0123456789abcdef0123456789abcdef.jpg)',
    "**<b>굵게</b>**",
    "> <iframe src=//evil>",
    '## <svg onload=alert(1)>',
    '$<script>alert(1)</script>$',
    '$$<img src=x onerror=alert(1)>$$',
    '$x$<img src=x onerror=alert(1)>$y$',
    '$a" onmouseover="alert(1)$',
    '{<script>alert(1)</script>|x}',
    '{漢字|<img src=x onerror=alert(1)>}',
    '{a" onclick="alert(1)|b}',
    '![x](/uploads/0123456789abcdef0123456789abcdef.jpg){60%" onerror="alert(1)}',
    '![x](/uploads/0123456789abcdef0123456789abcdef.jpg){60%} <img src=x onerror=alert(1)>',
    '![a" onerror="x](/uploads/0123456789abcdef0123456789abcdef.jpg){40%} ![](/uploads/0123456789abcdef0123456789abcdef.png){999%}',
];
// 결과 HTML을 실제로 파싱해서, 허용한 태그·속성만 있는지, 주소가 안전한지 본다 (글자로 찾으면 alt 안의 글자까지 잡는다)
const ALLOWED = ['p' => [], 'br' => [], 'h2' => ['id'], 'h3' => ['id'], 'blockquote' => [], 'ul' => [], 'ol' => [], 'li' => [], 'hr' => [],
    'div' => ['class'], 'details' => ['class'], 'summary' => [], 'table' => [], 'colgroup' => [], 'col' => ['style'], 'thead' => [], 'tbody' => [], 'tr' => [], 'th' => [], 'td' => [],
    'figure' => ['class', 'data-demo', 'style'], 'pre' => ['class', 'data-lang'], 'code' => [], 'figcaption' => [], 'span' => ['class'], 'ruby' => [], 'rt' => [], 'rp' => [], 'img' => ['src', 'alt', 'loading'], 'strong' => [], 'em' => [], 'u' => [], 's' => [], 'a' => ['href', 'target', 'rel']];
function unsafe_parts(string $html): array
{
    $doc = new DOMDocument();
    @$doc->loadHTML('<?xml encoding="utf-8"?><div id="root">' . $html . '</div>', LIBXML_NOERROR);
    $problems = [];
    foreach ($doc->getElementById('root')->getElementsByTagName('*') as $element) {
        $tag = strtolower($element->tagName);
        if (!isset(ALLOWED[$tag])) {
            $problems[] = "<$tag>";
            continue;
        }
        foreach ($element->attributes as $attr) {
            if (!in_array($attr->name, ALLOWED[$tag], true)) {
                $problems[] = "$tag@{$attr->name}";
            }
        }
        if ($tag === 'a' && !preg_match('#^https?://#', $element->getAttribute('href'))) {
            $problems[] = 'a@href=' . $element->getAttribute('href');
        }
        if ($tag === 'img' && !preg_match(UPLOAD_PATH_PATTERN, $element->getAttribute('src'))) {
            $problems[] = 'img@src=' . $element->getAttribute('src');
        }
    }
    return $problems;
}
foreach ($evil as $input) {
    check('XSS 막힘: ' . $input, unsafe_parts(render_body($input)) === []);
}
foreach ($evil as $input) {
    check('XSS 막힘 (목차 id): ' . $input, unsafe_parts(heading_toc(render_body("## $input\n\n$input"))['html']) === []);
}
check('시험 도구가 위험한 HTML을 실제로 잡는지', unsafe_parts('<img src=x onerror=alert(1)><script></script>') !== []);

// ── 목차 (글 화면) ──
$toc = heading_toc(render_body("## 개요\n\n글\n\n### Why **GA4**?\n\n## 개요\n\n## Comments\n\n## c-3\n\n## !!!"));
check('목차: 제목에 id', str_contains($toc['html'], '<h2 id="개요">개요</h2>') && str_contains($toc['html'], '<h3 id="why-ga4">Why <strong>GA4</strong>?</h3>'));
check('목차: 같은 제목은 -2', str_contains($toc['html'], '<h2 id="개요-2">'));
check('목차: 글 화면의 id(comments, 댓글 c-숫자)와 안 겹침', str_contains($toc['html'], 'id="comments-2"') && str_contains($toc['html'], 'id="c-3-2"'));
check('목차: 글자가 없으면 section', str_contains($toc['html'], '<h2 id="section">!!!</h2>'));
check('목차: 목록은 꾸밈 없는 글자와 단계', array_map(fn ($i) => $i['level'] . ':' . $i['text'], $toc['items']) === ['2:개요', '3:Why GA4?', '2:개요', '2:Comments', '2:c-3', '2:!!!']);
$toc = heading_toc(render_body("## 위\n\n+++ 접은글\n## 안쪽\n+++\n\n```\n## 코드 안\n```\n\n## {漢字|かんじ} 읽기"));
check('목차: 접은글 안 제목은 id만', str_contains($toc['html'], '<h2 id="안쪽">') && !in_array('안쪽', array_column($toc['items'], 'text'), true));
check('목차: 코드 안 ## 는 제목 아님', array_column($toc['items'], 'text') === ['위', '漢字 읽기']);
check('목차: 글자는 다시 이스케이프할 원문', heading_toc(render_body('## <b>x</b>'))['items'][0]['text'] === '<b>x</b>');

// ── 글자만 (요약·챗봇용) ──
check('글자만: 기호와 사진 줄을 뺌', plain_text("## 제목\n\n**굵게** [링크](https://a.com)\n\n![x](/uploads/0123456789abcdef0123456789abcdef.png)\n\n- 하나\n\n5 \\* 3") === "제목\n\n굵게 링크\n\n하나\n\n5 * 3");
check('글자만: 움직이는 그림 줄을 뺌', plain_text("위\n\n::: linear-vs-logistic\n\n아래") === "위\n\n아래");
check('글자만: 코드는 울타리 줄만 뺌', plain_text("위\n\n```js\nconst a = 1;\n```\n\n아래") === "위\n\nconst a = 1;\n\n아래");
check('글자만: 후리가나는 한자만', plain_text('{漢字|かんじ}を読む、\\{a|b\\}') === '漢字を読む、{a|b}');
check('글자만: 접은글은 제목과 안 글만', plain_text("위\n\n+++ 더보기\n안 글\n+++\n\n아래") === "위\n\n더보기\n안 글\n\n아래");
check('글자만: 표는 칸을 · 로 잇고 칸 나눔 줄을 뺌', plain_text("위\n\n| 이름 | 뜻 |\n| --- | --- |\n| a | **b** |\n\n아래") === "위\n\n이름 · 뜻\na · b\n\n아래");
check('본문의 사진 경로', body_upload_paths("![](/uploads/0123456789abcdef0123456789abcdef.webp)\n\n![](https://x.com/a.jpg)") === ['/uploads/0123456789abcdef0123456789abcdef.webp']);

echo $failed ? "\n{$failed}개 실패\n" : "\n모두 통과\n";
exit($failed ? 1 : 0);
