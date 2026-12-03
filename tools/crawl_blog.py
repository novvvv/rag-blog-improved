"""로컬 블로그를 정적 HTML로 떠서 site/ 에 넣는다 (Vercel 배포용). 보통은 tools/build_site.sh 가 부른다.
   /            → index.html          /posts/N        → posts/N.html
   /?category=x → category/x.html     /?month=YYYY-MM → month/YYYY-MM.html     /?tag=t → tag/t.html
   블로그 글만 담는다: 메뉴의 챗봇·대시보드, 로그인 링크, 디자인 고르기는 뺀다."""
import os, re, sys, urllib.parse, urllib.request
BASE = os.environ.get("BLOG_URL", "http://127.0.0.1:3000")
OUT = sys.argv[1]
seen, queue, assets = set(), ["/"], set()  # 블로그만 (챗봇 시연·대시보드는 배포하지 않는다)

def static_path(url):
    p = urllib.parse.urlparse(url)
    q = urllib.parse.parse_qs(p.query)
    if p.path == "/" and not q: return "/"
    for key, folder in (("category", "category"), ("month", "month"), ("tag", "tag")):
        if p.path == "/" and key in q: return f"/{folder}/{urllib.parse.quote(q[key][0])}"
    return p.path

def page_file(path):
    if path == "/": return "index.html"
    return urllib.parse.unquote(path.lstrip("/")) + ".html"

def rewrite(html):
    # 정적 블로그에는 LLM 챗봇과 MLOps 대시보드가 없으므로 메뉴에서 뺀다
    html = re.sub(r'\s*<a href="/chat"[^>]*>[^<]*</a>', '', html)
    html = re.sub(r'\s*<a href="http://127\.0\.0\.1:\d+"[^>]*>대시보드</a>', '', html)
    html = re.sub(r'href="http://127\.0\.0\.1:\d+"[^>]*>대시보드', 'href="/dashboard">대시보드', html)
    html = html.replace('href="/chat"', 'href="/chat"')
    html = re.sub(r'\s*·\s*<a href="/login">[^<]*</a>', '', html)
    html = re.sub(r'<a href="/login">[^<]*</a>', '', html)
    # 디자인 고르기(정적 사이트에서는 미니멀 하나뿐)와 서버로 보내는 저장 버튼 제거. 테마는 theme.js가 바로 바꾼다
    html = re.sub(r'<fieldset class="choice">\s*<legend>디자인</legend>.*?</fieldset>', '', html, flags=re.S)
    html = re.sub(r'<button class="btn primary">저장</button>', '', html)
    def fix(m):
        attr, url = m.group(1), m.group(2)
        if url.startswith("/?") or url == "/":
            return f'{attr}="{static_path(url.replace("&amp;", "&"))}"'
        return m.group(0)
    return re.sub(r'(href)="(/\??[^"]*)"', fix, html)

while queue:
    url = queue.pop()
    path = static_path(url)
    if path in seen: continue
    seen.add(path)
    html = urllib.request.urlopen(BASE + url).read().decode()
    for link in re.findall(r'href="(/(?:posts/\d+|\?(?:category|month|tag)=[^"]*))"', html):
        link = link.replace("&amp;", "&")
        if static_path(link) not in seen: queue.append(link)
    for a in re.findall(r'(?:src|href)="(/[^"?#]+\.(?:css|js|png|jpe?g|webp|gif|svg))(?:\?[^"]*)?"', html):
        assets.add(a)
    html = re.sub(r'((?:src|href)="/[^"?#]+\.(?:css|js|png|jpe?g|webp|gif|svg))\?v=\d+"', r'\1"', html)
    if path == "/chat":
        # 챗봇 화면은 원래 chat.js를 그대로 쓰고, 서버 대신 녹화 응답을 주는 mock.js와 시나리오 버튼을 붙인다
        html = html.replace("</head>", '    <link rel="stylesheet" href="/assets/demo-panel.css">\n  </head>', 1)
        html = re.sub(r'(<script src="/chat\.js)', '<script src="/assets/recorded.js"></script>\n<script src="/assets/data.js"></script>\n<script src="/assets/mock.js"></script>\n\\1', html, count=1)
    for old, new in {"/chat.js": "/assets/blog-chat.js"}.items():
        html = html.replace(f'src="{old}"', f'src="{new}"')
    out = os.path.join(OUT, page_file(path))
    os.makedirs(os.path.dirname(out) or OUT, exist_ok=True)
    open(out, "w").write(rewrite(html))
# Vercel은 cleanUrls로 chat.html을 /chat 에 두기 때문에 /chat.js 와 겹친다. 블로그 chat.js는 assets/blog-chat.js 로 옮겨 둔다
MOVED = {"/chat.js": "/assets/blog-chat.js"}
for a in sorted(assets):
    out = os.path.join(OUT, MOVED.get(a, a).lstrip("/"))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "wb").write(urllib.request.urlopen(BASE + a).read())
# 글이 0개인 카테고리는 페이지를 지우고 모든 페이지에서 그 링크를 뺀다
cat_dir = os.path.join(OUT, "category")
empty = [f[:-5] for f in os.listdir(cat_dir) if 'class="intro">글 0개' in open(os.path.join(cat_dir, f)).read()] if os.path.isdir(cat_dir) else []
for name in empty:
    os.remove(os.path.join(cat_dir, name + ".html"))
for root, _, files in os.walk(OUT):
    for f in files:
        if f.endswith(".html") and empty:
            fp = os.path.join(root, f); html = open(fp).read()
            for name in empty:
                html = re.sub(rf'\s*<a href="/category/{re.escape(name)}"[^>]*>[^<]*</a>', '', html)
            open(fp, "w").write(html)
print(len(seen), "pages,", len(assets), "assets", "| 빈 카테고리 제거:", empty)
print(sorted(seen)[:50])
print(sorted(assets))
