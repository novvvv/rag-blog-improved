<?php
// RAG 서버의 모든 요청이 들어오는 입구. 화면은 없고 JSON만 주고받는다.
// 실행: php -S localhost:3001 -t rag/public rag/public/index.php

require __DIR__ . '/../src/app.php';
set_time_limit(0); // 임베딩과 답변 생성에 오래 걸릴 수 있으므로 시간 제한을 끈다

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$body = json_decode(file_get_contents('php://input'), true) ?? [];

try {
    // POST /chat   요청 본문: { "question": "스터디 언제야?" }
    if ($method === 'POST' && $path === '/chat') {
        $question = $body['question'] ?? '';
        if (!is_string($question) || trim($question) === '') {
            json_response(['error' => 'question이 필요합니다'], 400);
        } else {
            json_response(answer($question));
        }

    // POST /documents/sync   요청 본문: { "documents": [{ "title": "...", "body": "..." }, ...] }
    // 받은 글로 검색 인덱스를 처음부터 다시 만든다. 블로그의 php bin/rag-sync.php 가 부른다
    } elseif ($method === 'POST' && $path === '/documents/sync') {
        $documents = $body['documents'] ?? null;
        $valid = is_array($documents) && array_is_list($documents) && $documents !== [];
        foreach ($valid ? $documents : [] as $document) {
            $valid = $valid && is_string($document['title'] ?? null) && is_string($document['body'] ?? null);
        }
        if (!$valid) {
            json_response(['error' => 'documents는 [{"title": "...", "body": "..."}] 형식이어야 합니다'], 400);
        } else {
            json_response(['chunks' => rebuild_index($documents)]);
        }

    // GET /filter  필터 상태 → { "available", "enabled" (질문 필터), "output_available", "output_check" (답변 검사) }
    } elseif ($method === 'GET' && $path === '/filter') {
        json_response(filter_state());

    // GET /filter/models  고를 수 있는 탐지 모델 목록 (탐지 서버가 허브일 때만, 아니면 빈 목록)
    } elseif ($method === 'GET' && $path === '/filter/models') {
        json_response(['models' => detector_models(), 'model' => filter_state()['model']]);

    // GET /filter/benchmark?model=filter_v2  그 모델의 방어율 (챌린지셋 100문장). 처음 한 번은 재느라 몇십 초 걸릴 수 있다
    } elseif ($method === 'GET' && $path === '/filter/benchmark') {
        $model = $_GET['model'] ?? '';
        if (!is_string($model) || !preg_match('/^[a-z0-9_]{1,40}$/', $model)) {
            json_response(['error' => 'model이 올바르지 않습니다'], 400);
        } else {
            json_response(get_json(detector_base() . '/v1/benchmark/' . $model, 300));
        }

    // POST /filter  요청 본문: { "enabled": 질문 필터 true|false, "output_check": 답변 검사 true|false, "model": 탐지 모델 } (하나만 보내도 된다)
    // 시연용 켜기/끄기. 블로그가 FILTER_SWITCH=1일 때만 넘겨준다. 쓸 수 없는 단계(주소 없음)는 켤 수 없다
    } elseif ($method === 'POST' && $path === '/filter') {
        $changes = array_intersect_key($body, ['enabled' => 1, 'output_check' => 1, 'model' => 1]);
        $state = filter_state();
        $usable = array_column(array_filter(detector_models(), fn($m) => $m['available'] ?? false), 'id');
        if ($changes === [] || array_filter(array_diff_key($changes, ['model' => 1]), fn($v) => !is_bool($v))) {
            json_response(['error' => 'enabled, output_check는 true 또는 false여야 합니다'], 400);
        } elseif (isset($changes['model']) && !in_array($changes['model'], $usable, true)) {
            json_response(['error' => '고를 수 없는 탐지 모델입니다'] + $state, 409);
        } elseif ((($changes['enabled'] ?? false) && !$state['available']) || (($changes['output_check'] ?? false) && !$state['output_available'])) {
            json_response(['error' => '탐지 서버 주소(DETECTOR_URL, OUTPUT_CHECK_URL)가 없어 켤 수 없습니다'] + $state, 409);
        } else {
            set_filter_state($changes);
            json_response(filter_state());
        }

    // GET /up  서버가 살아 있는지 확인용 (200이면 정상)
    } elseif ($method === 'GET' && $path === '/up') {
        json_response(['ok' => true, 'detector' => DETECTOR_URL ?: null] + filter_state());

    } else {
        json_response(['error' => 'not found'], 404);
    }
} catch (Throwable $error) {
    // Ollama가 꺼져 있는 등 처리 중 실패하면 500과 이유를 돌려준다 (eval_pipeline.py는 '오류'로 센다)
    error_log($error->getMessage());
    json_response(['error' => $error->getMessage()], 500);
}
