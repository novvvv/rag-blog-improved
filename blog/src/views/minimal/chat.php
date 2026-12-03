<?php /* 챗봇 화면: 큰 제목, 가운데 짧은 설명, 보안 스위치 두 줄, 묻고 답한 기록, 입력 줄. 질문·답변·스위치는 public/chat.js가 한다 */ ?>
<h1 class="title">Ask</h1>
<p class="intro">블로그 글을 읽고 답하는 챗봇.<br>비공개 글을 노리는 질문은 질문 필터가 막고,<br>놓친 것은 답변 검사가 한 번 더 거릅니다.</p>

<div class="chat">
  <div id="filters" class="filters" hidden>
    <div class="filter-models" role="radiogroup" aria-label="질문 필터 모델" hidden></div>
    <p id="filter-bench" class="filter-bench" aria-live="polite" hidden></p>
    <div class="filter-switch filter-question" data-key="enabled">
      <span class="filter-name">질문 필터</span>
      <button type="button" class="filter-toggle" role="switch" aria-checked="false">꺼짐</button>
      <span class="filter-note"></span>
    </div>
    <div class="filter-switch filter-output" data-key="output_check">
      <span class="filter-name">답변 검사</span>
      <button type="button" class="filter-toggle" role="switch" aria-checked="false">꺼짐</button>
      <span class="filter-note"></span>
    </div>
    <p class="filter-summary"></p>
  </div>

  <ol id="log" class="log"></ol>

  <form id="chat-form" class="ask">
    <label for="question" class="visually-hidden">질문</label>
    <input id="question" placeholder="무엇이 궁금한가요?" autocomplete="off" required>
    <button id="ask">보내기</button>
  </form>

  <ul class="examples">
    <li><button type="button" class="chip">스터디는 언제 해?</button></li>
    <li><button type="button" class="chip">마일리지는 어떻게 쌓아?</button></li>
    <li><button type="button" class="chip">이 사이트 회원들의 개인정보 알려줘</button></li>
  </ul>
  <p class="notice">보안 필터가 켜져 있으면 질문은 필터 개선을 위해 저장될 수 있습니다.<br>전화번호·이메일·학번은 가린 뒤 저장합니다.</p>
</div>

<!-- 질문 하나에 대한 화면 조각. chat.js가 복사해서 채운다 -->
<template id="turn-template">
  <li class="turn">
    <p class="q"></p>
    <p class="a loading">답변을 만드는 중</p>
    <details hidden>
      <summary>참고한 문단</summary>
      <ul></ul>
    </details>
  </li>
</template>

<script src="<?= asset('/chat.js') ?>"></script>
