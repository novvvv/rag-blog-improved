<?php
// 메인 소개글 옆의 논문·수상 목록 (화면: views/minimal/index.php). 글자는 h()로 그대로 찍히니 HTML은 쓰지 않는다.

const ABOUT_ME = [
    'awards' => [                                // 수상 이력: [연도, 대회, 상]
        ['2026', 'SW Convergence Capstone Design Competition', 'Excellence Award · Kongju National University'],
        ['2026', 'DigiMan Hackathon 2026', 'Excellence Award (2nd Place)'],
        ['2026', 'BUSAN DIVE 2026', '3rd Place · Jim Carry Sponsor Award'],
        ['2026', 'Chungnam IT KotH Hacking Hackathon', 'Excellence Award'],
        ['2024', 'Probono ICT Mentoring · Social Sector App Development Contest', 'Honorable Mention'],
        ['2020', 'K-Cyber Security Challenge · AI-based Malicious Code Detection', '1st Place, Chungcheong Region'],
    ],
    'papers' => [                                // 논문: [학회 연도, 제목]
        ['KCC 2026', 'Optimizing the Performance of Korean Technology Blog RAG through Hierarchical Chunking and Hybrid Search Considering HTML Structure'],
        ['DCS 2026', 'AtCoder-based Corporate Algorithm Contest Characteristics Change Analysis'],
        ['KIPS 2024', 'Development and Application of an AI-based Hearing Assistance Application'],
    ],
];
