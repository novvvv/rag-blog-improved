// '구조' 탭의 그림 데이터. 온프레미스(지금 구조)와 AWS(옮길 때의 설계).
//
// 그림은 4개 층(floors) × 3칸(열). 같은 역할은 온프레미스와 AWS에서 같은 자리에 있고,
// 블록 한 개의 앞면이 온프레미스, 뒷면이 AWS다. 'AWS' 버튼을 누르면 블록이 뒤집혀 같은 자리의 AWS 부품이 보인다.
// 좌표는 그림 전체를 가로 1000 × 세로 640으로 본 값 (블록 가운데 x, 층 번호). 선은 그 좌표계의 점 목록.

window.ARCH = {
  width: 1000,
  height: 640,
  floors: [
    { y: 70, name: "사용자" },
    { y: 230, name: "화면 · 서비스", onprem: "이 컴퓨터에서만 접속 (127.0.0.1)", aws: "CloudFront + WAF를 거쳐 들어옴" },
    { y: 390, name: "판정 · 학습" },
    { y: 550, name: "저장" },
  ],
  flows: {
    detect: { name: "질문 판정 흐름", note: "방문객 질문 → 웹 → 탐지 모델이 점수 → 통과하면 LLM이 답변 → 질문·점수 저장" },
    retrain: { name: "재학습 흐름", note: "관리자 검토 → 파이프라인이 저장된 정답으로 재학습 → 비교 · 승인 → 새 모델을 탐지에 배포" },
  },
  blocks: [
    { id: "visitor", x: 260, floor: 0, person: true,
      onprem: { name: "방문객", sub: "블로그 챗봇에 질문", desc: "공격자일 수도 있다고 가정합니다." },
      aws: { name: "방문객", sub: "블로그 챗봇에 질문", desc: "주소만 CloudFront 도메인으로 바뀝니다." } },
    { id: "admin", x: 820, floor: 0, person: true,
      onprem: { name: "관리자", sub: "검토 · 승인", desc: "질문에 정답을 붙이고, 재학습 결과를 보고 승인하거나 반려합니다." },
      aws: { name: "관리자", sub: "검토 · 승인", desc: "Cognito로 로그인해서 같은 일을 합니다." } },

    { id: "web", x: 260, floor: 1,
      onprem: { name: "블로그 + RAG", sub: "PHP · :3000 · :3001", desc: "블로그 화면과 RAG 서버. 질문을 탐지 API에 먼저 보내 판정받고, 통과하면 글을 검색해 LLM으로 답을 만든 뒤 답변 검사까지 합니다. 탐지 API가 응답하지 않으면 모든 질문을 막습니다." },
      aws: { name: "Lambda web", sub: "CloudFront → 컨테이너", desc: "블로그와 RAG를 컨테이너 이미지 하나로. CloudFront와 WAF가 입구에서 요청 수 제한과 흔한 공격을 거르고, 서명된 요청만 넘깁니다." } },
    { id: "llm", x: 540, floor: 1,
      onprem: { name: "Ollama", sub: "로컬 LLM", desc: "EXAONE 3.5 2.4B로 답을 만들고 bge-m3로 글을 임베딩합니다. 인터넷 없이 이 컴퓨터에서 돌아갑니다." },
      aws: { name: "Bedrock", sub: "관리형 LLM (설계 범위 밖)", desc: "답변 생성을 관리형 LLM에 맡깁니다. 이 설계의 범위 밖입니다." } },
    { id: "dash", x: 820, floor: 1,
      onprem: { name: "관리 대시보드", sub: "FastAPI · :4000", desc: "지금 보는 화면. 비밀번호 로그인과 CSRF 토큰으로 보호합니다." },
      aws: { name: "Lambda admin", sub: "+ Cognito 로그인", desc: "같은 대시보드를 Lambda로. 로그인은 Cognito가 맡습니다." } },

    { id: "det", x: 260, floor: 2, key: true,
      onprem: { name: "탐지 허브", sub: "FastAPI · :8000", desc: "질문의 악성 점수를 냅니다. 배포 모델·필터 v2·Prompt Guard 2 등을 골라 쓰고, 판정한 질문을 저장합니다. 배포 모델이 바뀌면 다음 판정부터 새 버전을 읽습니다." },
      aws: { name: "Lambda detector", sub: "live 별칭", desc: "탐지 API. 배포는 새 Lambda 버전을 발행하고 live 별칭을 옮기는 방식이라, 되돌리기도 별칭만 다시 옮기면 됩니다." } },
    { id: "mon", x: 540, floor: 2,
      onprem: { name: "개요 집계", sub: "대시보드 개요 탭", desc: "판정 수, 차단 비율, 애매 구간, 유출을 대시보드가 저장소에서 바로 집계합니다." },
      aws: { name: "CloudWatch", sub: "→ SNS 알림", desc: "같은 지표와 파이프라인 실패를 모아 알림을 보냅니다. SageMaker Model Monitor는 신규 제공이 중단돼 쓰지 않습니다." } },
    { id: "pipe", x: 820, floor: 2, key: true,
      onprem: { name: "재학습 파이프라인", sub: "Python 프로세스", desc: "스냅샷 → 검증 → 학습 → 평가 → 자동 관문 → 등록 → 관리자 승인 → 배포 준비 → 확인 후 전환. 동시에 한 번만 실행합니다." },
      aws: { name: "Step Functions", sub: "+ Lambda control · train", desc: "같은 단계를 Step Functions가 순서대로 부르고, 관리자 승인을 최대 7일 기다립니다. 학습은 Lambda pipeline-train이 합니다." } },

    { id: "store", x: 260, floor: 3, data: true,
      onprem: { name: "질문 저장소", sub: "SQLite", desc: "질문(개인정보는 가린 뒤), 점수, 판정한 모델, 유출 표시, 관리자가 붙인 정답. 기한이 지난 기록은 지웁니다." },
      aws: { name: "DynamoDB", sub: "TTL로 자동 삭제", desc: "같은 기록을 DynamoDB에. 기한이 지나면 TTL로 지워집니다." } },
    { id: "models", x: 820, floor: 3, data: true,
      onprem: { name: "모델 레지스트리", sub: "모델 폴더 + active.json", desc: "버전별 모델 파일, 해시, 성능 기록. active.json을 한 번에 바꿔 배포하고, 같은 방식으로 되돌립니다." },
      aws: { name: "S3 + Model Registry", sub: "버전 관리", desc: "모델 파일과 보고서는 S3(버전 관리), 승인 상태는 SageMaker Model Registry에 둡니다." } },
  ],
  // 선: 점 목록 [x, y]. flow가 detect면 실선, retrain이면 점선. label은 at 위치에 쓴다
  links: [
    { flow: "detect", points: [[260, 98], [260, 186]], label: "질문", at: [282, 142], anchor: "start" },
    { flow: "detect", points: [[372, 230], [428, 230]], label: "답변", at: [400, 220] },
    { flow: "detect", points: [[260, 274], [260, 346]], label: "판정 요청", at: [282, 310], anchor: "start" },
    { flow: "detect", points: [[372, 412], [428, 412]], label: "", at: [400, 430] },
    { flow: "detect", points: [[260, 434], [260, 506]], label: "질문 · 점수 저장", at: [282, 470], anchor: "start" },
    { flow: "retrain", points: [[820, 98], [820, 186]], label: "검토 · 승인", at: [842, 142], anchor: "start" },
    { flow: "retrain", points: [[820, 274], [820, 346]], label: "재학습 실행", at: [842, 310], anchor: "start" },
    { flow: "retrain", points: [[372, 562], [680, 562], [680, 404], [708, 404]], label: "검토한 정답", at: [560, 578] },
    { flow: "retrain", points: [[820, 434], [820, 506]], label: "새 버전 등록", at: [842, 470], anchor: "start" },
    { flow: "retrain", points: [[708, 540], [400, 540], [400, 366], [372, 366]], label: "배포 (새 모델로 교체)", at: [560, 532] },
  ],
};
