<?php
/* 글쓰기 편집기 (네이버 블로그 스마트에디터처럼 전체 화면).
   위 막대: 임시저장 · 임시저장 글 목록 · 발행 / 그 아래 꾸밈 도구 / 가운데 종이: 카테고리 · 제목 · 본문
   본문은 보이는 그대로 쓰는 편집기(contenteditable)이고, 저장할 때 public/editor.js가 제한된 마크다운으로 바꾼다 (src/markdown.php) */
$published = $post['status'] === 'published';
ob_start(); ?>
    <span id="save-state" class="save-state" aria-live="polite"></span>
    <?php if (!$published): ?>
      <button type="button" id="draft-save" class="text-btn">임시저장</button>
      <button type="button" id="draft-open" class="text-btn" aria-haspopup="dialog">임시저장 글 <b id="draft-count"><?= (int) $draftCount ?></b></button>
    <?php endif ?>
    <button type="button" id="publish-open" class="primary-btn" aria-haspopup="dialog"><?= $published ? '수정 발행' : '발행' ?></button>
<?php $barExtra = ob_get_clean(); $barTitle = $published ? '글 수정' : '글쓰기'; require __DIR__ . '/_bar.php' ?>

<div class="toolbar" role="toolbar" aria-label="글 꾸미기">
  <select id="block-format" aria-label="문단 형식">
    <option value="p">본문</option>
    <option value="h2">제목</option>
    <option value="h3">소제목</option>
  </select>
  <span class="tool-sep" aria-hidden="true"></span>
  <button type="button" data-cmd="bold" title="굵게 (Ctrl+B)" aria-label="굵게" aria-pressed="false"><b>B</b></button>
  <button type="button" data-cmd="italic" title="기울임 (Ctrl+I)" aria-label="기울임" aria-pressed="false"><i>I</i></button>
  <button type="button" data-cmd="underline" title="밑줄 (Ctrl+U)" aria-label="밑줄" aria-pressed="false"><u>U</u></button>
  <button type="button" data-cmd="strikeThrough" title="취소선" aria-label="취소선" aria-pressed="false"><s>S</s></button>
  <span class="tool-sep" aria-hidden="true"></span>
  <button type="button" data-cmd="quote" title="인용" aria-pressed="false">“ 인용</button>
  <button type="button" data-cmd="insertUnorderedList" title="글머리 목록" aria-pressed="false">• 목록</button>
  <button type="button" data-cmd="insertOrderedList" title="번호 목록" aria-pressed="false">1. 목록</button>
  <span class="tool-sep" aria-hidden="true"></span>
  <button type="button" data-cmd="link" title="링크">링크</button>
  <button type="button" data-cmd="ruby" title="후리가나: 한자를 고르고 누르면 위에 읽는 법을 답니다" lang="ja">ふりがな</button>
  <button type="button" data-cmd="hr" title="구분선">구분선</button>
  <button type="button" data-cmd="code" title="코드 칸 (고른 글자가 있으면 그 글자를 코드로)">코드</button>
  <button type="button" data-cmd="table" title="표 (Tab으로 다음 칸, 마지막 칸에서 Tab을 누르면 줄이 생깁니다)">표</button>
      <button type="button" data-cmd="fold" title="접은글 (글 화면에서 제목만 보이고 누르면 펼쳐집니다. 문단들을 골라 두고 누르면 그 문단들을 묶습니다)">접은글</button>
  <button type="button" data-cmd="photo" title="사진 (끌어다 놓거나 붙여 넣어도 됩니다)">사진</button>
  <input type="file" id="photo-input" accept="image/jpeg,image/png,image/gif,image/webp" multiple hidden>
  <span class="tool-sep" aria-hidden="true"></span>
  <button type="button" data-cmd="undo" title="되돌리기 (Ctrl+Z)" aria-label="되돌리기">↶</button>
  <button type="button" data-cmd="redo" title="다시 실행 (Ctrl+Shift+Z)" aria-label="다시 실행">↷</button>
</div>

<main class="canvas">
  <div class="paper">
    <button type="button" id="category-chip" class="category-chip" aria-haspopup="dialog"></button>
    <textarea id="title" class="title-input" placeholder="제목" maxlength="<?= MAX_TITLE ?>" rows="1" aria-label="제목"></textarea>
    <div id="editor" class="editor prose" contenteditable="true" role="textbox" aria-multiline="true" aria-label="본문"
         data-placeholder="본문을 입력하세요. 사진은 끌어다 놓거나 붙여 넣을 수 있어요."></div>
  </div>
  <p class="editor-foot"><span id="char-count">0자</span> · 사진은 JPG·PNG·GIF·WebP, 10MB까지 · Ctrl+S 임시저장</p>
</main>
<script type="application/json" id="code-langs"><?= json_encode(CODE_LANGS, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<div id="drop-hint" class="drop-hint" hidden><span>여기에 놓으면 사진을 올립니다</span></div>

<dialog id="publish-panel" class="panel" aria-labelledby="publish-title">
  <h2 id="publish-title">발행 설정</h2>
  <fieldset class="field">
    <legend>언어</legend>
    <?php foreach (LANGS as $key => $name): ?>
      <label class="radio"><input type="radio" name="lang" value="<?= h($key) ?>"> <?= h($name) ?></label>
    <?php endforeach ?>
    <p class="field-note">한국어판과 일본어판은 카테고리가 같고 글은 따로입니다. 고른 언어판 목록에만 나옵니다.</p>
  </fieldset>
  <label class="field">
    <span>카테고리</span>
    <select id="category">
      <?php foreach (array_keys(CATEGORY_NAMES) as $key): ?><option value="<?= h($key) ?>"><?= h(category_name($key)) ?></option><?php endforeach ?>
    </select>
  </label>
  <fieldset class="field">
    <legend>공개 설정</legend>
    <?php foreach (VISIBILITIES as $key => $name): ?>
      <label class="radio"><input type="radio" name="visibility" value="<?= h($key) ?>"> <?= h($name) ?></label>
    <?php endforeach ?>
    <p class="field-note">비공개 글은 운영진만 볼 수 있고, 챗봇도 읽지 않습니다.</p>
  </fieldset>
  <div class="field">
    <label for="tag-entry">태그 <span class="field-note">(<?= MAX_TAGS ?>개까지, Enter로 추가)</span></label>
    <div class="tag-box">
      <ul id="tag-list" class="tag-list"></ul>
      <input id="tag-entry" placeholder="#태그 입력" maxlength="<?= MAX_TAG_LENGTH + 1 ?>" autocomplete="off">
    </div>
  </div>
  <p id="publish-error" class="form-error" role="alert"></p>
  <div class="panel-foot">
    <button type="button" class="text-btn" data-close>취소</button>
    <button type="button" id="publish-now" class="primary-btn"><?= $published ? '수정 발행' : '발행' ?></button>
  </div>
</dialog>

<dialog id="draft-panel" class="panel" aria-labelledby="draft-title">
  <h2 id="draft-title">임시저장 글</h2>
  <ol id="draft-items" class="draft-items"></ol>
  <p id="draft-empty" class="field-note" hidden>임시저장한 글이 없습니다.</p>
  <div class="panel-foot"><button type="button" class="text-btn" data-close>닫기</button></div>
</dialog>

<div id="toast" class="toast" role="status" hidden></div>
<script type="application/json" id="initial-post"><?= json_encode($post, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?></script>
<script type="application/json" id="demo-names"><?= json_encode(DEMOS, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?></script>
<script src="<?= asset('/editor.js') ?>"></script>
