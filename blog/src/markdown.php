<?php
// 글 본문 형식: 글쓰기 편집기(public/editor.js)가 저장하고, 화면과 챗봇이 읽는 '제한된 마크다운'.
// HTML을 그대로 저장하지 않는 이유: 저장된 HTML을 믿으면 <script> 같은 XSS를 막기 위해 HTML 정화기가 필요하다.
// 대신 아래 규칙만 있는 글자 형식으로 저장하고, 화면에 낼 때 모든 글자를 먼저 h()로 바꾼 뒤 정해진 태그만 끼운다.
// → 무엇이 저장돼 있든 정해진 태그 말고는 HTML이 나갈 수 없다. 규칙은 blog/README.md의 '본문 형식'.
//
// 블록 (한 줄 단위)              인라인 (문장 안)
//   ## 제목 / ### 작은 제목        **굵게**  *기울임*  ++밑줄++  ~~취소선~~
//   > 인용                         [글자](https://주소)   (http, https만)
//                                  {漢字|かんじ}  후리가나 (한자 위에 작게 읽는 법, <ruby>)
//   - 글머리 목록 / 1. 번호 목록    \*  처럼 앞에 \ 를 붙이면 기호를 글자로 쓴다 (\{ \} 도)
//   ---  구분선
//   ![설명](/uploads/32자리16진수.jpg)  이 블로그에 올린 사진만
//   ![설명](/uploads/….jpg){60%}       사진 폭 (본문 폭의 60%, 가운데). 편집기에서 사진 양옆 손잡이를 끌어 정한다
//   ![](/uploads/….jpg){40%} ![](/uploads/….png){60%}   한 줄에 사진 2~3장 = 나란히 (폭은 그 줄 안의 몫. 없으면 똑같이)
//   ::: sigmoid  움직이는 그림 (아래 DEMOS에 있는 이름만, public/demos.js가 그린다)
//   | 머리 | 머리 |   표: | 로 칸을 나눈 줄들. 둘째 줄은 | --- | --- | (첫 줄이 머리칸). 칸 안의 | 는 \| 로 쓴다
//   | --- | --- |       칸 안에는 문장 안 꾸밈만 (굵게, 링크, 수식 …). 줄 맨 앞의 \| 는 표가 아니라 글자
//   ```          코드 블록: ``` 줄과 ``` 줄 사이를 꾸밈 없이 그대로 (```python 처럼 언어 이름을 붙여도 된다).
//                코드에 ``` 줄이 있으면 ```` 처럼 더 긴 줄로 감싼다. 글 화면에서 10줄이 넘으면 접힌다 (public/theme.js)
//   +++ 제목     접은글: 제목만 보이고 누르면 펼쳐진다 (<details>). 다음 +++ 줄까지가 안의 글이고,
//   안의 글      그 안에는 어떤 블록이든 (사진, 코드, 표, 접은글도) 쓸 수 있다
//   +++
//   수식: $문장 안$, $$따로 보이는 수식$$ (LaTeX. public/math.js가 KaTeX로 그린다)
//   빈 줄 = 문단 나눔, 문단 안의 줄바꿈 = <br>

const UPLOAD_PATH_PATTERN = '#^/uploads/[0-9a-f]{32}\.(?:jpg|png|gif|webp)$#';
const PHOTO_TOKEN = '!\[([^\]\n]*)\]\(([^)\s]+)\)(?:\{(\d{1,3})%\})?'; // 사진 하나: ![설명](주소){폭%}
const PHOTO_ROW_MAX = 3;                                                     // 한 줄에 나란히 놓는 사진은 3장까지
const DEMO_LINE_PATTERN = '/^::: *([a-z0-9-]+)$/';
const CODE_FENCE_PATTERN = '/^(`{3,})([A-Za-z0-9_+#.-]{0,20}) *$/'; // 코드 블록을 여는 줄: ``` + 언어 이름(없어도 됨)
// 편집기 코드 칸에서 고를 수 있는 언어 (키는 ```java 처럼 저장되고, 글 화면에서 highlight.js가 그 언어로 색칠한다: public/code.js)
const CODE_LANGS = [
    'java' => 'Java', 'kotlin' => 'Kotlin', 'python' => 'Python', 'javascript' => 'JavaScript', 'typescript' => 'TypeScript',
    'sql' => 'SQL', 'bash' => 'Bash', 'yaml' => 'YAML', 'json' => 'JSON', 'go' => 'Go', 'xml' => 'HTML · XML', 'css' => 'CSS',
    'php' => 'PHP', 'c' => 'C', 'cpp' => 'C++', 'rust' => 'Rust', 'diff' => 'Diff',
];

// 본문에 넣을 수 있는 움직이는 그림. 이름 → 설명 (편집기와, 스크립트가 꺼진 화면에 보이는 글자).
// 그림 자체는 public/demos.js에 있다. 새 그림을 만들면 두 곳에 같은 이름으로 더한다.
const DEMOS = [
    'linear-vs-logistic' => '선형 회귀와 로지스틱 회귀 비교',
    'sigmoid' => '시그모이드 함수',
    'observer-flow' => 'Observer가 서버 기록을 읽어 오는 흐름',
];

// 접은글: "+++ 제목" 줄로 열고 "+++" 줄로 닫는다. 안에 접은글이 또 있으면 짝을 세고, 코드 블록 안의 +++ 는 세지 않는다
const FOLD_OPEN_PATTERN = '/^\+\+\+ +(\S.*?) *$/';
const FOLD_CLOSE = '+++';
const FOLD_MAX_DEPTH = 4; // 이보다 깊게 겹친 접은글은 글자로 둔다

// lines[start]의 접은글을 닫는 줄 번호. 닫는 줄이 없으면 null (그러면 그 줄은 글자다)
function fold_end(array $lines, int $start): ?int
{
    $depth = 1;
    $fence = null;
    for ($j = $start + 1, $count = count($lines); $j < $count; $j++) {
        $line = $lines[$j];
        if ($fence !== null) {
            if (trim($line) === $fence) $fence = null;
        } elseif (preg_match(CODE_FENCE_PATTERN, $line, $m)) {
            $fence = $m[1];
        } elseif (preg_match(FOLD_OPEN_PATTERN, $line)) {
            $depth++;
        } elseif (trim($line) === FOLD_CLOSE && --$depth === 0) {
            return $j;
        }
    }
    return null;
}

// 표: 양 끝이 | 인 줄이 이어지고, 둘째 줄이 | --- | 처럼 칸 나눔 줄이면 표다 (:---: 같은 정렬 표시는 받기만 하고 쓰지 않는다)
const TABLE_ROW_PATTERN = '/^\s*\|.*\|\s*$/';
const TABLE_SEPARATOR_PATTERN = '/^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/';

// 표 한 줄 → 칸 글자들. 칸 나눔은 \ 가 앞에 없는 | 만, 칸 안의 \| 는 | 로 되돌린다
function table_cells(string $line): array
{
    $line = trim($line);
    $line = substr($line, 1, -1); // 양 끝의 |
    return array_map(fn($cell) => str_replace('\|', '|', trim($cell)), preg_split('/(?<!\\\\)\|/', $line));
}

// 칸 나눔 줄 → 칸 너비(%). - 개수의 비율이 너비다: | ------ | --- | 는 2:1.
// 모두 --- 이거나 칸 수가 머리 줄과 다르면 null (너비는 글자에 맞춘다)
function table_widths(string $separator, int $columns): ?array
{
    $dashes = array_map(fn($cell) => substr_count($cell, '-'), table_cells($separator));
    if (count($dashes) !== $columns || max($dashes) === 3) {
        return null;
    }
    $total = array_sum($dashes);
    return array_map(fn($count) => round($count / $total * 100, 1), $dashes);
}

// 표 하나: 첫 줄은 머리칸(th). 칸 수는 첫 줄에 맞춘다 (모자라면 빈칸, 넘치면 버림). 좁은 화면에서는 옆으로 굴린다.
// 너비를 정한 표는 <col>로 칸마다 너비를 준다 (글자가 더 길면 그만큼은 넓어진다)
function table_html(array $rows, ?array $widths = null): string
{
    $width = count($rows[0]);
    $row = function (array $cells, string $tag) use ($width): string {
        $cells = array_slice(array_pad($cells, $width, ''), 0, $width);
        return '<tr>' . implode('', array_map(fn($cell) => "<$tag>" . render_inline($cell) . "</$tag>", $cells)) . '</tr>';
    };
    $body = implode('', array_map(fn($cells) => $row($cells, 'td'), array_slice($rows, 1)));
    $columns = $widths ? '<colgroup>' . implode('', array_map(fn($w) => '<col style="width:' . $w . '%">', $widths)) . '</colgroup>' : '';
    return '<div class="table-wrap"><table>' . $columns . '<thead>' . $row($rows[0], 'th') . '</thead>'
        . ($body !== '' ? "<tbody>$body</tbody>" : '') . "</table></div>\n";
}

// "::: 이름" 줄이면 그림 이름, 아니면 null
function demo_name(string $line): ?string
{
    return preg_match(DEMO_LINE_PATTERN, trim($line), $m) && isset(DEMOS[$m[1]]) ? $m[1] : null;
}

// 코드 블록 하나: 글자를 전부 h()로 바꾸고 꾸밈은 하나도 하지 않는다
function code_block(array $lines, string $lang): string
{
    while ($lines && trim(end($lines)) === '') {
        array_pop($lines);
    }
    return '<pre class="code"' . ($lang !== '' ? ' data-lang="' . h($lang) . '"' : '') . '><code>' . h(implode("\n", $lines)) . "</code></pre>\n";
}

function render_body(string $text, int $depth = 0): string
{
    $html = '';
    $paragraph = [];
    $quote = [];
    $list = null;   // 'ul' 또는 'ol'
    $items = [];
    $code = null;   // 코드 블록 안이면 지금까지의 줄 목록
    $fence = '';    // 코드 블록을 연 ``` (닫는 줄도 같아야 한다)
    $codeLang = '';

    $flushParagraph = function () use (&$html, &$paragraph) {
        if ($paragraph) {
            $html .= '<p>' . str_replace("\n", "<br>\n", render_inline(implode("\n", $paragraph))) . "</p>\n";
            $paragraph = [];
        }
    };
    $flushQuote = function () use (&$html, &$quote) {
        if ($quote) {
            $inner = '';
            foreach (preg_split('/\n{2,}/', trim(implode("\n", $quote))) as $part) {
                $inner .= '<p>' . str_replace("\n", "<br>\n", render_inline($part)) . '</p>';
            }
            $html .= "<blockquote>$inner</blockquote>\n";
            $quote = [];
        }
    };
    $flushList = function () use (&$html, &$list, &$items) {
        if ($list) {
            $html .= "<$list>" . implode('', array_map(fn($item) => '<li>' . render_inline($item) . '</li>', $items)) . "</$list>\n";
            $list = null;
            $items = [];
        }
    };
    $flushAll = function () use ($flushParagraph, $flushQuote, $flushList) {
        $flushParagraph();
        $flushQuote();
        $flushList();
    };

    $lines = explode("\n", str_replace(["\r\n", "\r"], "\n", trim($text)));
    for ($i = 0, $count = count($lines); $i < $count; $i++) {
        $line = $lines[$i];
        if ($code !== null) {
            if (trim($line) === $fence) {
                $html .= code_block($code, $codeLang);
                $code = null;
            } else {
                $code[] = $line; // 빈 줄도, 기호로 시작하는 줄도 그대로
            }
            continue;
        }
        if (preg_match(CODE_FENCE_PATTERN, $line, $m)) {
            $flushAll();
            [$fence, $codeLang, $code] = [$m[1], $m[2], []];
            continue;
        }
        if ($depth < FOLD_MAX_DEPTH && preg_match(FOLD_OPEN_PATTERN, $line, $m) && ($end = fold_end($lines, $i)) !== null) {
            $flushAll();
            $inner = render_body(implode("\n", array_slice($lines, $i + 1, $end - $i - 1)), $depth + 1);
            $html .= '<details class="fold"><summary>' . render_inline($m[1]) . '</summary><div class="fold-body">' . $inner . "</div></details>\n";
            $i = $end;
            continue;
        }
        if (trim($line) === '') {
            // 인용 안의 빈 줄('>'만 있는 줄)은 인용 안 문단 나눔, 그 밖의 빈 줄은 블록 끝
            $flushAll();
            continue;
        }
        // 줄 맨 앞의 \ = 그 줄은 블록 기호가 아니라 글자 (예: "\- 이건 목록이 아님", "\```", "\| 표 아님")
        if (preg_match('/^\\\\([#>!:\-`|]|\d)/', $line)) {
            $flushQuote();
            $flushList();
            $paragraph[] = substr($line, 1);
            continue;
        }
        if (preg_match(TABLE_ROW_PATTERN, $line) && isset($lines[$i + 1]) && preg_match(TABLE_SEPARATOR_PATTERN, $lines[$i + 1])) {
            $flushAll();
            $rows = [table_cells($line)];
            $widths = table_widths($lines[++$i], count($rows[0])); // 칸 나눔 줄
            while ($i + 1 < $count && preg_match(TABLE_ROW_PATTERN, $lines[$i + 1]) && !preg_match(TABLE_SEPARATOR_PATTERN, $lines[$i + 1])) {
                $rows[] = table_cells($lines[++$i]);
            }
            $html .= table_html($rows, $widths);
            continue;
        }
        if (preg_match('/^(#{2,3}) +(.+)$/', $line, $m)) {
            $flushAll();
            $tag = strlen($m[1]) === 2 ? 'h2' : 'h3';
            $html .= "<$tag>" . render_inline(trim($m[2])) . "</$tag>\n";
        } elseif (trim($line) === '---') {
            $flushAll();
            $html .= "<hr>\n";
        } elseif (($photos = photo_line($line)) !== null) {
            $flushAll();
            $html .= photos_html($photos);
        } elseif (($demo = demo_name($line)) !== null) {
            $flushAll();
            $html .= '<figure class="demo" data-demo="' . h($demo) . '"><figcaption>' . h(DEMOS[$demo]) . '</figcaption></figure>' . "\n";
        } elseif (preg_match('/^>(?: (.*))?$/', $line, $m)) {
            $flushParagraph();
            $flushList();
            $quote[] = $m[1] ?? '';
        } elseif (preg_match('/^- +(.+)$/', $line, $m)) {
            $flushParagraph();
            $flushQuote();
            if ($list !== 'ul') {
                $flushList();
                $list = 'ul';
            }
            $items[] = $m[1];
        } elseif (preg_match('/^\d+\. +(.+)$/', $line, $m)) {
            $flushParagraph();
            $flushQuote();
            if ($list !== 'ol') {
                $flushList();
                $list = 'ol';
            }
            $items[] = $m[1];
        } else {
            $flushQuote();
            $flushList();
            $paragraph[] = $line;
        }
    }
    if ($code !== null) {
        $html .= code_block($code, $codeLang); // 닫는 ``` 없이 끝나면 끝까지 코드
    }
    $flushAll();
    return $html;
}

// 문장 안 꾸밈. 순서가 중요하다: ① \기호 를 자리표시로 빼 둠 → ② 수식을 자리표시로 → ③ 전부 h() → ④ 링크를 자리표시로
// → ⑤ 굵게 등 → ⑥ 되돌림
// (\= 도 글자로 되돌린다: 형광펜 기능이 있던 동안 편집기가 = 를 \= 로 저장했다)
function render_inline(string $text): string
{
    $escaped = [];
    $text = preg_replace_callback('/\\\\([\\\\*~+=\[\]{}])/', function ($m) use (&$escaped) {
        $escaped[] = $m[1];
        return "\x00E" . (count($escaped) - 1) . "\x00";
    }, $text);

    // 수식은 꾸밈 규칙(* + ~ [ ])이 건드리지 않게 먼저 빼 둔다. 안의 \기호 는 원래 글자로 되돌린다
    $math = [];
    $text = preg_replace_callback(MATH_PATTERN, function ($m) use (&$math, $escaped) {
        $source = preg_replace_callback("/\x00E(\d+)\x00/", fn($e) => $escaped[(int) $e[1]], $m[0]);
        $math[] = math_html($source);
        return "\x00M" . (count($math) - 1) . "\x00";
    }, $text);

    $text = h($text);

    $links = [];
    $text = preg_replace_callback('/\[([^\]\n]+)\]\((https?:\/\/[^\s()<>]+)\)/', function ($m) use (&$links) {
        $links[] = '<a href="' . $m[2] . '" target="_blank" rel="noopener noreferrer nofollow">' . format_inline($m[1]) . '</a>';
        return "\x00L" . (count($links) - 1) . "\x00";
    }, $text);

    $text = format_inline($text);

    $text = preg_replace_callback("/\x00L(\d+)\x00/", fn($m) => $links[(int) $m[1]], $text);
    $text = preg_replace_callback("/\x00M(\d+)\x00/", fn($m) => $math[(int) $m[1]], $text);
    return preg_replace_callback("/\x00E(\d+)\x00/", fn($m) => h($escaped[(int) $m[1]]), $text);
}

// 수식: $$...$$ (따로 보이는 수식) 또는 $...$ (문장 안 수식).
// $$ 는 여러 줄에 걸쳐도 된다. $ 하나는 한 줄 안에서만, 그리고 돈 표시("$5와 $10")를 수식으로 잡지 않도록
// 여는 $ 바로 뒤와 닫는 $ 바로 앞은 공백이 아니어야 하고 닫는 $ 뒤에 숫자가 오면 안 된다.
const MATH_PATTERN = '/\$\$(.+?)\$\$|\$(?=[^\s$])([^$\n]*?[^\s$\\\\])\$(?!\d)/s';

// 수식은 원문($ 포함)을 글자 그대로 span에 담는다. 화면에서는 public/math.js가 KaTeX로 그리고,
// 스크립트가 없거나 편집기에서는 원문이 그대로 보인다 (편집기는 그 글자를 다시 저장하므로 수식이 사라지지 않는다).
// 줄바꿈은 공백으로 (문단의 줄바꿈 → <br> 이 수식 안에 끼지 않게. TeX에서 줄바꿈은 원래 공백이다)
function math_html(string $source): string
{
    $source = str_replace("\n", ' ', $source);
    $class = str_starts_with($source, '$$') ? 'math math-display' : 'math';
    return '<span class="' . $class . '">' . h($source) . '</span>';
}

// 후리가나: {漢字|かんじ} → <ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>. 글자는 이미 h()를 거쳤다.
// <rp> 괄호는 루비를 못 그리는 곳(복사, 오래된 브라우저)에서 '漢字(かんじ)' 로 보이게 한다
const RUBY_PATTERN = '/\{([^{}|\n]+)\|([^{}|\n]+)\}/u';

function format_inline(string $text): string
{
    $text = preg_replace(RUBY_PATTERN, '<ruby>$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>', $text);
    $text = preg_replace('/\*\*(?=\S)(.+?)(?<=\S)\*\*/su', '<strong>$1</strong>', $text);
    $text = preg_replace('/\+\+(?=\S)(.+?)(?<=\S)\+\+/su', '<u>$1</u>', $text);
    $text = preg_replace('/~~(?=\S)(.+?)(?<=\S)~~/su', '<s>$1</s>', $text);
    return preg_replace('/(?<![*\w])\*(?=\S)(.+?)(?<=\S)\*(?![*\w])/su', '<em>$1</em>', $text);
}

// 목차 (글 화면의 위 목차와 오른쪽 따라다니는 목차): render_body가 그린 HTML의 h2·h3에 id를 붙이고, 목차에 넣을 제목 목록을 돌려준다.
// 본문의 글자는 모두 h()를 거쳐서, 결과 HTML의 "<h2>"·"<h3>"는 제목 줄(## · ###)이 그린 것뿐이다.
// id는 제목 글자로 만든다 (글자·숫자 말고는 -). 같은 것이 또 나오면 -2, -3 …, 글 화면의 다른 id(comments, 댓글 c-숫자)와도 겹치지 않게 한다.
// 접은글(<details>) 안의 제목은 id만 붙이고 목차에는 넣지 않는다 (접혀 있어서 눌러도 보이지 않는다)
const TOC_RESERVED_IDS = ['comments' => true];

function heading_toc(string $html): array
{
    $items = [];
    $used = TOC_RESERVED_IDS;
    $foldDepth = 0;
    $html = preg_replace_callback('#<details class="fold">|</details>|<(h[23])>(.*?)</\1>#s', function (array $m) use (&$items, &$used, &$foldDepth) {
        if ($m[0] === '</details>') {
            $foldDepth--;
            return $m[0];
        }
        if (!isset($m[1])) {
            $foldDepth++;
            return $m[0];
        }
        $inner = preg_replace('#<(rp|rt)>.*?</\1>#s', '', $m[2]); // 후리가나는 한자만
        $text = trim(html_entity_decode(strip_tags($inner), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $base = trim(mb_substr(trim(preg_replace('/[^\p{L}\p{M}\p{N}]+/u', '-', mb_strtolower($text)), '-'), 0, 60), '-');
        $base = $base === '' ? 'section' : $base;
        $id = $base;
        for ($n = 2; isset($used[$id]) || preg_match('/^c-\d+$/', $id); $n++) {
            $id = "$base-$n";
        }
        $used[$id] = true;
        if ($foldDepth === 0) {
            $items[] = ['level' => (int) $m[1][1], 'id' => $id, 'text' => $text];
        }
        return "<{$m[1]} id=\"" . h($id) . "\">{$m[2]}</{$m[1]}>";
    }, $html);
    return ['html' => $html, 'items' => $items];
}

// 기호를 뺀 글자만: 목록 요약, 읽는 시간, 챗봇(RAG)에 보내는 문서에 쓴다. 문단 나눔(빈 줄)은 남긴다
function plain_text(string $text): string
{
    $lines = [];
    $fence = null;
    foreach (explode("\n", str_replace(["\r\n", "\r"], "\n", $text)) as $line) {
        if ($fence !== null) { // 코드 블록 안: 여닫는 ``` 줄만 빼고 그대로
            if (trim($line) === $fence) {
                $fence = null;
            } else {
                $lines[] = $line;
            }
            continue;
        }
        if (preg_match(CODE_FENCE_PATTERN, $line, $m)) {
            $fence = $m[1];
            continue;
        }
        if (preg_match('/^!\[[^\]]*\]\([^)]*\)(?:\{\d{1,3}%\})?(?: +!\[[^\]]*\]\([^)]*\)(?:\{\d{1,3}%\})?)*$/', trim($line)) || trim($line) === '---' || trim($line) === FOLD_CLOSE || demo_name($line) !== null) {
            continue; // 사진, 구분선, 접은글 닫는 줄, 움직이는 그림
        }
        if (preg_match(FOLD_OPEN_PATTERN, $line, $m)) {
            $lines[] = $m[1]; // 접은글 제목은 한 줄 글로
            continue;
        }
        if (preg_match('/^\\\\([#>!:\-`|]|\d)/', $line)) {
            $lines[] = substr($line, 1);
            continue;
        }
        if (preg_match(TABLE_SEPARATOR_PATTERN, $line)) {
            continue; // 표의 칸 나눔 줄
        }
        if (preg_match(TABLE_ROW_PATTERN, $line)) {
            $lines[] = implode(' · ', array_filter(table_cells($line), fn($cell) => $cell !== ''));
            continue;
        }
        $line = preg_replace(['/^#{2,3} +/', '/^> ?/', '/^- +/', '/^(\d+)\. +/'], ['', '', '', '$1. '], $line);
        $lines[] = $line;
    }
    $text = implode("\n", $lines);
    $text = preg_replace('/\[([^\]\n]+)\]\(https?:\/\/[^\s()<>]+\)/', '$1', $text);
    $text = preg_replace(['/\*\*(?=\S)(.+?)(?<=\S)\*\*/su', '/\+\+(?=\S)(.+?)(?<=\S)\+\+/su', '/~~(?=\S)(.+?)(?<=\S)~~/su', '/(?<![*\w])\*(?=\S)(.+?)(?<=\S)\*(?![*\w])/su'], '$1', $text);
    $text = preg_replace('/(?<!\\\\)\{([^{}|\n]+)\|([^{}|\n\\\\]+)\}/u', '$1', $text); // 후리가나는 한자만 (\{ 로 쓴 글자는 그대로)
    $text = preg_replace('/\\\\([\\\\*~+=\[\]{}])/', '$1', $text);
    return trim(preg_replace("/\n{3,}/", "\n\n", $text));
}

// 본문에 쓰인 업로드 사진 경로 목록 (글을 저장할 때 uploads 표에 어느 글의 사진인지 적는다)
function body_upload_paths(string $text): array
{
    $paths = [];
    foreach (explode("\n", $text) as $line) {
        foreach (photo_line($line) ?? [] as $photo) {
            $paths[] = $photo['src'];
        }
    }
    return array_values(array_unique($paths));
}

// 사진 줄이면 사진들 [['alt', 'src', 'width' (폭 % 또는 null)], …], 아니면 null.
// 한 줄에 PHOTO_ROW_MAX장까지, 모두 이 블로그에 올린 사진이어야 한다 (하나라도 아니면 사진 줄이 아니라 글자)
function photo_line(string $line): ?array
{
    $line = trim($line);
    if (!preg_match('/^' . PHOTO_TOKEN . '(?: +' . PHOTO_TOKEN . '){0,' . (PHOTO_ROW_MAX - 1) . '}$/', $line)) {
        return null;
    }
    preg_match_all('/' . PHOTO_TOKEN . '/', $line, $all, PREG_SET_ORDER);
    $photos = [];
    foreach ($all as $m) {
        if (!preg_match(UPLOAD_PATH_PATTERN, $m[2])) {
            return null;
        }
        $width = isset($m[3]) && $m[3] !== '' ? (int) $m[3] : null;
        $photos[] = ['alt' => $m[1], 'src' => $m[2], 'width' => $width !== null && $width >= 1 && $width <= 100 ? $width : null];
    }
    return $photos;
}

// 사진 줄 → HTML. 한 장: 폭이 있으면 가운데에 그 폭(15~99%). 여러 장: 한 줄에 나란히, 폭은 그 줄 안의 몫 (없으면 똑같이)
function photos_html(array $photos): string
{
    $image = fn($photo) => '<img src="' . h($photo['src']) . '" alt="' . h($photo['alt']) . '" loading="lazy">';
    if (count($photos) === 1) {
        $width = $photos[0]['width'];
        $style = $width !== null && $width >= 15 && $width < 100 ? ' style="width:' . $width . '%"' : '';
        return "<figure$style>" . $image($photos[0]) . "</figure>\n";
    }
    $even = in_array(null, array_column($photos, 'width'), true); // 하나라도 몫이 없으면 모두 똑같이
    $html = '<div class="photo-row">';
    foreach ($photos as $photo) {
        $html .= '<figure style="flex:' . ($even ? 1 : $photo['width']) . ' 1 0%">' . $image($photo) . '</figure>';
    }
    return $html . "</div>\n";
}
