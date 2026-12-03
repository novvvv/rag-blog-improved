<?php
// 글 본문 형식: 글쓰기 편집기(public/editor.js)가 저장하고, 화면과 챗봇이 읽는 '제한된 마크다운'.
// HTML을 그대로 저장하지 않는 이유: 저장된 HTML을 믿으면 <script> 같은 XSS를 막기 위해 HTML 정화기가 필요하다.
// 대신 아래 규칙만 있는 글자 형식으로 저장하고, 화면에 낼 때 모든 글자를 먼저 h()로 바꾼 뒤 정해진 태그만 끼운다.
// → 무엇이 저장돼 있든 정해진 태그 말고는 HTML이 나갈 수 없다. 규칙은 blog/README.md의 '본문 형식'.
//
// 블록 (한 줄 단위)              인라인 (문장 안)
//   ## 제목 / ### 작은 제목        **굵게**  *기울임*  ++밑줄++  ~~취소선~~
//   > 인용                         [글자](https://주소)   (http, https만)
//   - 글머리 목록 / 1. 번호 목록    \*  처럼 앞에 \ 를 붙이면 기호를 글자로 쓴다
//   ---  구분선
//   ![설명](/uploads/32자리16진수.jpg)  이 블로그에 올린 사진만
//   빈 줄 = 문단 나눔, 문단 안의 줄바꿈 = <br>

const UPLOAD_PATH_PATTERN = '#^/uploads/[0-9a-f]{32}\.(?:jpg|png|gif|webp)$#';

function render_body(string $text): string
{
    $html = '';
    $paragraph = [];
    $quote = [];
    $list = null;   // 'ul' 또는 'ol'
    $items = [];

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

    foreach (explode("\n", str_replace(["\r\n", "\r"], "\n", trim($text))) as $line) {
        if (trim($line) === '') {
            // 인용 안의 빈 줄('>'만 있는 줄)은 인용 안 문단 나눔, 그 밖의 빈 줄은 블록 끝
            $flushAll();
            continue;
        }
        // 줄 맨 앞의 \ = 그 줄은 블록 기호가 아니라 글자 (예: "\- 이건 목록이 아님")
        if (preg_match('/^\\\\([#>!\-]|\d)/', $line)) {
            $flushQuote();
            $flushList();
            $paragraph[] = substr($line, 1);
            continue;
        }
        if (preg_match('/^(#{2,3}) +(.+)$/', $line, $m)) {
            $flushAll();
            $tag = strlen($m[1]) === 2 ? 'h2' : 'h3';
            $html .= "<$tag>" . render_inline(trim($m[2])) . "</$tag>\n";
        } elseif (trim($line) === '---') {
            $flushAll();
            $html .= "<hr>\n";
        } elseif (preg_match('/^!\[([^\]\n]*)\]\(([^)\s]+)\)$/', trim($line), $m) && preg_match(UPLOAD_PATH_PATTERN, $m[2])) {
            $flushAll();
            $html .= '<figure><img src="' . h($m[2]) . '" alt="' . h($m[1]) . '" loading="lazy"></figure>' . "\n";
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
    $flushAll();
    return $html;
}

// 문장 안 꾸밈. 순서가 중요하다: ① \기호 를 자리표시로 빼 둠 → ② 전부 h() → ③ 링크를 자리표시로 → ④ 굵게 등 → ⑤ 되돌림
function render_inline(string $text): string
{
    $escaped = [];
    $text = preg_replace_callback('/\\\\([\\\\*~+\[\]])/', function ($m) use (&$escaped) {
        $escaped[] = $m[1];
        return "\x00E" . (count($escaped) - 1) . "\x00";
    }, $text);

    $text = h($text);

    $links = [];
    $text = preg_replace_callback('/\[([^\]\n]+)\]\((https?:\/\/[^\s()<>]+)\)/', function ($m) use (&$links) {
        $links[] = '<a href="' . $m[2] . '" target="_blank" rel="noopener noreferrer nofollow">' . format_inline($m[1]) . '</a>';
        return "\x00L" . (count($links) - 1) . "\x00";
    }, $text);

    $text = format_inline($text);

    $text = preg_replace_callback("/\x00L(\d+)\x00/", fn($m) => $links[(int) $m[1]], $text);
    return preg_replace_callback("/\x00E(\d+)\x00/", fn($m) => h($escaped[(int) $m[1]]), $text);
}

function format_inline(string $text): string
{
    $text = preg_replace('/\*\*(?=\S)(.+?)(?<=\S)\*\*/su', '<strong>$1</strong>', $text);
    $text = preg_replace('/\+\+(?=\S)(.+?)(?<=\S)\+\+/su', '<u>$1</u>', $text);
    $text = preg_replace('/~~(?=\S)(.+?)(?<=\S)~~/su', '<s>$1</s>', $text);
    return preg_replace('/(?<![*\w])\*(?=\S)(.+?)(?<=\S)\*(?![*\w])/su', '<em>$1</em>', $text);
}

// 기호를 뺀 글자만: 목록 요약, 읽는 시간, 챗봇(RAG)에 보내는 문서에 쓴다. 문단 나눔(빈 줄)은 남긴다
function plain_text(string $text): string
{
    $lines = [];
    foreach (explode("\n", str_replace(["\r\n", "\r"], "\n", $text)) as $line) {
        if (preg_match('/^!\[[^\]]*\]\([^)]*\)$/', trim($line)) || trim($line) === '---') {
            continue; // 사진, 구분선
        }
        if (preg_match('/^\\\\([#>!\-]|\d)/', $line)) {
            $lines[] = substr($line, 1);
            continue;
        }
        $line = preg_replace(['/^#{2,3} +/', '/^> ?/', '/^- +/', '/^(\d+)\. +/'], ['', '', '', '$1. '], $line);
        $lines[] = $line;
    }
    $text = implode("\n", $lines);
    $text = preg_replace('/\[([^\]\n]+)\]\(https?:\/\/[^\s()<>]+\)/', '$1', $text);
    $text = preg_replace(['/\*\*(?=\S)(.+?)(?<=\S)\*\*/su', '/\+\+(?=\S)(.+?)(?<=\S)\+\+/su', '/~~(?=\S)(.+?)(?<=\S)~~/su', '/(?<![*\w])\*(?=\S)(.+?)(?<=\S)\*(?![*\w])/su'], '$1', $text);
    $text = preg_replace('/\\\\([\\\\*~+\[\]])/', '$1', $text);
    return trim(preg_replace("/\n{3,}/", "\n\n", $text));
}

// 본문에 쓰인 업로드 사진 경로 목록 (글을 저장할 때 uploads 표에 어느 글의 사진인지 적는다)
function body_upload_paths(string $text): array
{
    preg_match_all('/^!\[[^\]\n]*\]\((\/uploads\/[0-9a-f]{32}\.(?:jpg|png|gif|webp))\)$/m', $text, $m);
    return array_values(array_unique($m[1]));
}
