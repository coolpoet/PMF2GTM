# 2026-12-13 외부 실패 사례 묶음

사용자가 업로드한 원본 3개와, 기존 `cases.csv` 체계로 정규화한 결과다.

| 파일 | 내용 |
|---|---|
| `cases.csv` | 원본 사례 카드 1,738행 (강연·인터뷰·기사 기반, 실패 코드 20종) |
| `case_sources.csv` | 사례별 원문 인용과 원문 문서 id (1,805행) |
| `reality_cases.csv` | 부업·수익화 실패 현실 사례 31건 (출처 URL 포함) |
| `cases_normalized.csv` | reject 25행 제외, 회사 단위로 합친 1,248건 + domain_group·stage_bucket·failure_category·validation_methods·validation_gaps·solo_relevance·dup_of_existing |
| `stats.json` | 리포트에 쓴 집계값 |

다시 만들기 (저장소 루트에서):
`python3 -I data/failure-cases/scripts/analyze_import.py data/failure-cases/imports/2026-12-13`

분석 리포트: [`reports/2026-12-13-import-analysis.md`](../../reports/2026-12-13-import-analysis.md)
