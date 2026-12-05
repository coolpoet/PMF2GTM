#!/usr/bin/env python3
"""심층 사례 목표 대비 진행 현황을 분야 그룹별로 보여준다.
사용법: python3 -I progress.py
심층 사례 기준: access=full_public 이고 failure_cause 가 채워져 있고 confidence 가 mid 또는 high."""
import csv, os, collections
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOAL, PER_GROUP = 300, 35
GROUPS = ["생산성/개발도구", "B2B SaaS", "커뮤니티/소셜", "마켓플레이스/O2O",
          "에듀테크", "커머스/D2C", "헬스/웰니스", "콘텐츠/AI", "기타"]
rows = list(csv.DictReader(open(os.path.join(BASE, "cases.csv"), encoding="utf-8-sig")))
deep = lambda r: (r.get("access") == "full_public" and r.get("failure_cause", "").strip()
                  and r.get("confidence") in ("mid", "high"))
d = collections.Counter(r.get("domain_group") or "기타" for r in rows if deep(r))
a = collections.Counter(r.get("domain_group") or "기타" for r in rows)
n = sum(d.values())
print(f"전체 {len(rows)}건 / 심층 {n}건 (목표 {GOAL}건, 남은 {max(0, GOAL - n)}건)")
print("분야 그룹 | 심층 | 전체 | 분야 목표")
for g in GROUPS:
    goal = "-" if g == "기타" else PER_GROUP
    print(f"{g} | {d[g]} | {a[g]} | {goal}")
short = sorted((g for g in GROUPS if g != "기타"), key=lambda g: d[g])[:3]
print("우선 채울 분야:", ", ".join(short))
