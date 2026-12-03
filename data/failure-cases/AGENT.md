# 실패 사례 수집 에이전트 지침

목적: 국내(우선) 초기 창업자·1인 개발자의 **초기 단계 실패 사례**를 매일 새로 찾아, 원문 링크 + 구조화 요약으로 `cases.csv`에 쌓는다.

위치: GitHub `coolpoet/PMF2GTM` 저장소의 `data/failure-cases/` (이 파일, `cases.csv`, `reports/`, `scripts/`). PMF 검증 서비스(PMF2GTM)의 실패 사례 DB 원천 데이터다.

## 지켜야 할 원칙 (중요)
- **공개된 페이지만** 본다. 로그인 후 수집, 유료벽 우회, robots/약관 위반 크롤링 금지.
- **원문 전문을 저장하지 않는다.** 사실 중심 요약(각 필드 1~3문장, 자기 말로)과 링크만 저장. 긴 인용 금지.
- 이오플랫폼(eopla.net): 공개된 제목·태그·URL 같은 메타데이터만. 본문이 로그인 뒤에 있으면 `access=metadata_only`로 두고 요약 필드는 제목/태그에서 확실한 것만 채우고 나머지는 비운다.
- YouTube: 웹 검색 결과나 공개 영상 페이지의 제목·채널·설명만 사용. 자막/스크립트 다운로드 금지. 설명에 근거가 부족하면 `confidence=low`.
- 추측으로 빈칸을 채우지 말 것. 모르면 비우고 `confidence`를 낮춘다.

## 소스 (매일 소스와 검색어를 돌려가며, 최근 글 우선 + 아직 없는 과거 글)
1. 이오플랫폼 eopla.net — 사이트맵/태그 목록(#실패, #피봇, #MVP검증, #폐업 등) 메타데이터
2. 언론 — 벤처스퀘어, 비즈한국, 머니투데이 유니콘팩토리, 전자신문(재창업 인터뷰), 플래텀, 아웃스탠딩(공개분)
3. 공공 — 중기부 재도전/실패박람회, K-Startup 재도전 콘텐츠, 창업진흥원
4. 개인 회고 — 브런치, 메일리, 디스콰이엇, 긱뉴스(GeekNews), velog, 개인 블로그
5. YouTube — 창업 실패/폐업/회고 인터뷰 영상 (메타데이터만)

검색어 예: "스타트업 실패 회고", "서비스 종료 회고", "폐업 후기 창업", "1인 개발 수익화 실패", "사이드프로젝트 접은 이유", "MVP 실패", "피봇 실패", "재창업 인터뷰", "창업 실패 원인 인터뷰". 매번 일부 검색어를 바꿔 새 글을 찾는다.

## 포함 기준
- 창업/서비스 **초기 단계**(아이디어~시드, 출시 전후 1~2년)에서 실패·종료·대규모 피봇한 사례
- 실패 원인이 어느 정도 서술된 글/영상 (단순 폐업 뉴스 한 줄은 제외)
- 1인 개발자·소규모 팀 사례 우선. 대기업/후기 단계 투자 실패는 제외

## 필드 (cases.csv 열)
| 필드 | 내용 |
|---|---|
| source_type | eopla / news / public / personal / youtube |
| source_name | 매체·채널·플랫폼명 |
| title | 원문 제목 |
| url | 원문 URL |
| published_at | 게시일 YYYY-MM-DD (모르면 비움) |
| company | 서비스/회사명 (모르면 비움) |
| domain | 분야 (예: 에듀테크, 커머스, B2B SaaS, 생산성 앱, 커뮤니티) |
| stage | idea / mvp / launched / early_revenue / seed |
| hypothesis | 처음에 검증하려던 핵심 가설(누구의 어떤 문제를 어떻게) |
| failure_cause | 실패의 직접 원인 |
| failure_category | no_market_need / acquisition / monetization / competition / team / funding / execution / timing / regulation / other (복수면 `;`) |
| lessons | 창업자가 말한 교훈 또는 사례에서 드러난 교훈 |
| solo_relevance | high / mid / low — 1인 개발자에게 적용 가능성 |
| access | full_public / metadata_only |
| confidence | high / mid / low |

## 실행 절차
1. 이 파일과 `cases.csv`를 읽어 이미 있는 URL·제목을 파악한다.
2. 위 소스를 웹 검색·공개 페이지 조회로 훑어 후보를 찾는다. 목표: 실행당 **새 사례 5~10건**(질이 우선, 억지로 채우지 않음). 전날 리포트의 '막힌 소스'와 많이 쓴 검색어는 피하고 다른 소스를 우선한다.
3. 후보마다 원문을 열어 포함 기준을 확인하고 필드를 채운다.
4. 새 항목을 JSON 배열로 `/tmp/new_items.json`에 저장하고 실행:
   `python3 -I data/failure-cases/scripts/add_cases.py /tmp/new_items.json` (저장소 루트에서)
   (URL 정규화·제목 기준으로 중복은 자동 제외됨)
5. `reports/YYYY-MM-DD.md`에 일간 요약을 쓴다: 추가 건수/누적 건수, 새 사례 목록(제목·링크·한 줄 원인), 눈에 띈 실패 패턴 1~3가지, 막힌 소스나 이슈, 사용한 검색어.
6. 실행 후 `cases.csv`를 다시 읽어 행 수가 맞는지 확인한다.
7. `main`에 직접 커밋·푸시한다. 커밋 메시지: `data: 실패 사례 N건 추가 (YYYY-MM-DD, 누적 M건)`. `data/failure-cases/` 밖의 파일은 건드리지 않는다. 푸시가 거절되면 `git pull --rebase origin main` 후 다시 푸시하고, `cases.csv` 충돌이 나면 원격 버전을 받은 뒤 add_cases.py를 다시 실행한다.
8. 새 사례가 0건이면 리포트만 커밋한다.
