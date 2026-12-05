#!/usr/bin/env python3
"""새 실패 사례를 cases.csv에 추가한다. URL 정규화로 중복을 거른다.
사용법: python3 -I add_cases.py new_items.json
new_items.json: 아래 FIELDS 키를 가진 객체들의 JSON 배열 (collected_at, id는 자동)."""
import csv, json, sys, os, re, hashlib, datetime
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(BASE, "cases.csv")
FIELDS = ["id", "collected_at", "source_type", "source_name", "region", "title", "url",
          "published_at", "company", "domain", "domain_group", "stage", "hypothesis",
          "failure_cause", "failure_category", "lessons", "solo_relevance",
          "access", "confidence"]
DOMAIN_GROUPS = ["생산성/개발도구", "B2B SaaS", "커뮤니티/소셜", "마켓플레이스/O2O",
                 "에듀테크", "커머스/D2C", "헬스/웰니스", "콘텐츠/AI", "기타"]
DROP_Q = re.compile(r"^(utm_|fbclid|gclid|ref|si|feature)")

def norm(url):
    s = urlsplit(url.strip())
    host = s.netloc.lower().removeprefix("www.").removeprefix("m.")
    q = [(k, v) for k, v in parse_qsl(s.query) if not DROP_Q.match(k)]
    if host in ("youtu.be",):
        return "youtube.com/watch?v=" + s.path.strip("/")
    if host.endswith("youtube.com"):
        v = dict(q).get("v")
        if v: return "youtube.com/watch?v=" + v
    return urlunsplit(("", host, s.path.rstrip("/"), urlencode(sorted(q)), "")).lstrip("/")

def main():
    items = json.load(open(sys.argv[1], encoding="utf-8"))
    rows = []
    if os.path.exists(CSV_PATH):
        rows = list(csv.DictReader(open(CSV_PATH, encoding="utf-8-sig")))
    seen = {norm(r["url"]) for r in rows}
    seen_titles = {re.sub(r"\W", "", r["title"]).lower() for r in rows}
    today = datetime.date.today().isoformat()
    added, skipped = [], []
    for it in items:
        if not it.get("url") or not it.get("title"):
            skipped.append(("필수값 없음", it.get("title"))); continue
        if it.get("domain_group") not in DOMAIN_GROUPS:
            skipped.append(("domain_group 값 오류: " + str(it.get("domain_group")), it.get("title"))); continue
        n = norm(it["url"]); t = re.sub(r"\W", "", it["title"]).lower()
        if n in seen or t in seen_titles:
            skipped.append(("중복", it["title"])); continue
        row = {f: str(it.get(f, "")).strip() for f in FIELDS}
        row["id"] = hashlib.sha1(n.encode()).hexdigest()[:10]
        row["collected_at"] = today
        rows.append(row); seen.add(n); seen_titles.add(t); added.append(row)
    with open(CSV_PATH, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS); w.writeheader(); w.writerows(rows)
    print(json.dumps({"added": len(added), "skipped": len(skipped), "total": len(rows),
                      "added_titles": [r["title"] for r in added],
                      "skipped_detail": skipped}, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
