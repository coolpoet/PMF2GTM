#!/usr/bin/env python3
"""외부에서 가져온 실패 사례 묶음(imports/<날짜>/)을 기존 cases.csv 분류 체계로 정규화하고 집계한다.

사용법 (저장소 루트에서):
  python3 -I data/failure-cases/scripts/analyze_import.py data/failure-cases/imports/2026-12-13

입력: <dir>/cases.csv (사례 카드), <dir>/case_sources.csv (원문 인용), <dir>/reality_cases.csv (부업·수익화 현실 사례)
출력:
  <dir>/cases_normalized.csv  회사 단위로 합친 사례 + 기존 체계 필드(domain_group, stage_bucket,
                              failure_category, validation_methods, validation_gaps, solo_relevance, dup_of_existing)
  <dir>/stats.json            리포트에 쓰는 집계값

분류 규칙은 모두 키워드·코드 매핑 기반 휴리스틱이다. 원문에 검증 단계·방법이 명시되지 않은 사례가 많아
'불명/언급 없음' 비율이 높게 나오는 것이 정상이다.
"""
import collections, csv, json, os, re, sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 원 데이터의 산업(18종) → 기존 cases.csv domain_group(9종)
DOMAIN_GROUP = {
    "SaaS/B2B": "B2B SaaS", "AI/데이터": "콘텐츠/AI", "콘텐츠/미디어": "콘텐츠/AI", "게임": "콘텐츠/AI",
    "커머스": "커머스/D2C", "푸드/F&B": "커머스/D2C", "소셜/커뮤니티": "커뮤니티/소셜",
    "O2O/로컬서비스": "마켓플레이스/O2O", "모빌리티": "마켓플레이스/O2O", "여행/숙박": "마켓플레이스/O2O",
    "부동산/프롭테크": "마켓플레이스/O2O", "교육": "에듀테크", "헬스케어": "헬스/웰니스", "바이오": "헬스/웰니스",
}
# 원 데이터의 실패 코드(20종) → 기존 failure_category(10종)
CATEGORY = {
    "NO_MARKET_NEED": "no_market_need", "CUSTOMER_FOCUS": "no_market_need",
    "GTM": "acquisition", "BUSINESS_MODEL": "monetization", "PRICING_COST": "monetization",
    "COMPETITION": "competition", "TEAM": "team", "BURNOUT": "team",
    "CASH_OUT": "funding", "INVESTOR_ISSUES": "funding",
    "PRODUCT": "execution", "SCALING": "execution", "PIVOT_FAIL": "execution",
    "TIMING": "timing", "MACRO": "timing",
    "REGULATION": "regulation", "LEGAL_IP": "regulation", "GOV_DEPENDENCE": "regulation",
    "PARTNER_DEPENDENCE": "other", "OTHER": "other",
}
# 실패 코드 → 'PMF/GTM 관점에서 놓친 검증'
GAP = {
    "NO_MARKET_NEED": "수요(문제) 검증", "CUSTOMER_FOCUS": "수요(문제) 검증",
    "BUSINESS_MODEL": "지불의사·수익구조 검증", "PRICING_COST": "지불의사·수익구조 검증",
    "GTM": "획득 채널(GTM) 검증", "COMPETITION": "대안·경쟁 검증",
    "PRODUCT": "제품 완성도·실행", "SCALING": "확장 준비도",
}
# 검증 단계 버킷 (우선순위 순)
STAGE_RULES = [
    ("확장기(시리즈B+·상장·대규모 투자)", re.compile(
        r"시리즈\s?[B-F]|series\s?[b-f]|상장|IPO|유니콘|억\s?달러|billion|천억|수백억|수천억|\$\s?\d+(\.\d+)?\s?B\b", re.I)),
    ("투자 초기(엔젤·시드·시리즈A)", re.compile(
        r"시드|seed|엔젤|angel|시리즈\s?A|series\s?a|프리\s?A|pre-?a\b|액셀러레이터|Y\s?Combinator|\bYC\b|\$\s?\d+(\.\d+)?\s?M\b|\d+억\s?원", re.I)),
    ("초기(아이디어·MVP·출시 직후)", re.compile(
        r"MVP|프로토타입|시제품|베타|출시 전|출시 직후|아이디어 단계|1인 ?(개발|창업)|혼자|사이드\s?프로젝트|크라우드펀딩|킥스타터|kickstarter|"
        r"부트스트랩|bootstrap|자기 ?자본|자비로|초기 사용자|첫 고객", re.I)),
]
BIG_MONEY = re.compile(r"\$\s?(\d+(?:\.\d+)?)\s?M\b", re.I)
# 검증 방법 키워드
METHODS = [
    ("고객 인터뷰·설문", re.compile(r"인터뷰|설문|고객 조사|사용자 조사|질적 조사|interview|survey|포커스 ?그룹", re.I)),
    ("랜딩페이지·사전등록", re.compile(r"랜딩|사전 ?등록|사전 ?예약|대기자|waitlist|웨이팅 ?리스트", re.I)),
    ("MVP·베타·파일럿", re.compile(r"MVP|베타|프로토타입|시제품|파일럿|시범 ?(서비스|운영|사업)|PoC|최소 기능", re.I)),
    ("크라우드펀딩·사전판매", re.compile(r"크라우드 ?펀딩|킥스타터|kickstarter|인디고고|indiegogo|와디즈|사전 ?주문|선주문|프리 ?오더|pre-?order|사전 ?판매", re.I)),
    ("유료화·가격 테스트", re.compile(r"유료 ?전환|유료화|가격 ?(테스트|실험)|결제 ?전환|지불 ?의(사|향)|첫 결제|유료 고객", re.I)),
    ("광고·채널 테스트", re.compile(r"(유료|퍼포먼스|페이스북|구글|인스타그램|SNS) ?광고|광고비|광고 ?(집행|테스트|캠페인)|CAC|고객 ?획득 ?비용|SEO|ASO", re.I)),
    ("지표 분석(리텐션·A/B)", re.compile(r"리텐션|retention|A/B|코호트|재방문|재구매|이탈률|churn|DAU|MAU", re.I)),
    ("외부 프로그램(액셀·정부지원)", re.compile(r"액셀러레이터|Y\s?Combinator|\bYC\b|정부 ?지원|지원 ?사업|공모전|창업경진|TIPS", re.I)),
]
NO_VALIDATION = re.compile(r"검증(하지| 없이|을 건너|을 생략| 부족)|조사 없이|수요를? 확인하지|시장 조사(를)? (하지|없이|부족)|확인하지 않고|가정만", re.I)
SOLO_HINT = re.compile(r"1인 ?(개발|창업)|혼자 (만든|개발|창업|운영)|사이드\s?프로젝트|부트스트랩|bootstrap|indie ?hacker|인디 ?해커|소규모 팀|개발자 한 명|단독 창업|solo ?founder", re.I)
SOLO_LOW_IND = {"하드웨어/IoT", "바이오", "에너지/환경", "모빌리티"}


def norm_company(s):
    s = re.sub(r"\(.*?\)", "", s or "").lower()
    return re.sub(r"[^0-9a-z가-힣]", "", s)


def jload(s, default):
    try:
        v = json.loads(s)
        return v if v is not None else default
    except Exception:
        return default


def text_of(r):
    fr = jload(r["failure_reasons"], [])
    details = " ".join(f.get("detail_ko", "") for f in fr if isinstance(f, dict))
    return " ".join([r["item"], r["business_model"], r["customer"], r["summary_ko"], details, r["funding"]])


def stage_of(text):
    for name, rx in STAGE_RULES:
        if rx.search(text):
            if name.startswith("투자 초기"):
                big = [float(m) for m in BIG_MONEY.findall(text)]
                if big and max(big) >= 30:
                    return "확장기(시리즈B+·상장·대규모 투자)"
            return name
    return "불명"


def main(d):
    rows = list(csv.DictReader(open(os.path.join(d, "cases.csv"), encoding="utf-8-sig")))
    existing = list(csv.DictReader(open(os.path.join(BASE, "cases.csv"), encoding="utf-8-sig")))
    ex_by = collections.defaultdict(list)
    for e in existing:
        k = norm_company(e["company"])
        if len(k) >= 2:
            ex_by[k].append(e["id"])

    rejected = [r for r in rows if r["review_status"] == "reject"]
    kept = [r for r in rows if r["review_status"] != "reject"]

    # 회사 단위로 합치기 (회사명이 없으면 행 단위로 둔다)
    groups = collections.OrderedDict()
    for r in kept:
        k = norm_company(r["company"])
        key = k if len(k) >= 2 else f"__row{r['id']}"
        groups.setdefault(key, []).append(r)

    out = []
    for key, rs in groups.items():
        codes = []
        for r in rs:
            for f in jload(r["failure_reasons"], []):
                if isinstance(f, dict) and f.get("code") and f["code"] not in codes:
                    codes.append(f["code"])
        text = " ".join(text_of(r) for r in rs)
        lessons = " ".join(r["lessons"] for r in rs)
        industry = collections.Counter(r["industry"] for r in rs).most_common(1)[0][0]
        outcome = collections.Counter(r["outcome"] for r in rs).most_common(1)[0][0]
        stage = stage_of(text)
        methods = [n for n, rx in METHODS if rx.search(text)]
        lesson_methods = [n for n, rx in METHODS if rx.search(lessons)]
        gaps = sorted({GAP[c] for c in codes if c in GAP})
        cats = sorted({CATEGORY.get(c, "other") for c in codes})
        if industry not in SOLO_LOW_IND and not stage.startswith("확장기") and (
                SOLO_HINT.search(text) or stage.startswith("초기")):
            solo = "high"
        elif industry in SOLO_LOW_IND or stage.startswith("확장기"):
            solo = "low"
        else:
            solo = "mid"
        best = max(rs, key=lambda r: float(r["confidence"] or 0))
        out.append({
            "import_ids": ";".join(r["id"] for r in rs),
            "company": best["company"],
            "item": best["item"],
            "industry": industry,
            "domain_group": DOMAIN_GROUP.get(industry, "기타"),
            "outcome": outcome,
            "stage_bucket": stage,
            "failure_codes": ";".join(codes),
            "failure_category": ";".join(cats),
            "validation_methods": ";".join(methods),
            "no_validation_flag": "1" if NO_VALIDATION.search(text + " " + lessons) else "",
            "lesson_methods": ";".join(lesson_methods),
            "validation_gaps": ";".join(gaps),
            "solo_relevance": solo,
            "dup_of_existing": ";".join(ex_by.get(key, [])),
            "confidence": max(r["confidence"] for r in rs),
            "summary_ko": best["summary_ko"],
        })

    with open(os.path.join(d, "cases_normalized.csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)

    # ---- 집계 ----
    N = len(out)
    C = collections.Counter
    pct = lambda a, b: round(100 * a / b, 1) if b else 0.0
    code_cnt = C(c for o in out for c in o["failure_codes"].split(";") if c)
    cat_cnt = C(c for o in out for c in o["failure_category"].split(";") if c)
    ind_cnt = C(o["industry"] for o in out)
    by_ind = {}
    for ind, n in ind_cnt.most_common():
        sub = [o for o in out if o["industry"] == ind]
        cc = C(c for o in sub for c in o["failure_codes"].split(";") if c)
        by_ind[ind] = {"n": n, "group": DOMAIN_GROUP.get(ind, "기타"),
                       "top": [(c, v, pct(v, n)) for c, v in cc.most_common(3)],
                       "outcome_closed": pct(sum(o["outcome"] == "폐업" for o in sub), n)}
    by_group = C(o["domain_group"] for o in out)
    stage_cnt = C(o["stage_bucket"] for o in out)
    by_stage = {}
    for st, n in stage_cnt.most_common():
        sub = [o for o in out if o["stage_bucket"] == st]
        cc = C(c for o in sub for c in o["failure_codes"].split(";") if c)
        by_stage[st] = {"n": n, "top": [(c, v, pct(v, n)) for c, v in cc.most_common(5)]}
    meth_cnt = C(m for o in out for m in o["validation_methods"].split(";") if m)
    lmeth_cnt = C(m for o in out for m in o["lesson_methods"].split(";") if m)
    any_method = sum(bool(o["validation_methods"]) for o in out)
    by_method = {}
    for m, n in meth_cnt.most_common():
        sub = [o for o in out if m in o["validation_methods"].split(";")]
        cc = C(c for o in sub for c in o["failure_codes"].split(";") if c)
        by_method[m] = {"n": n, "top": [(c, v, pct(v, n)) for c, v in cc.most_common(3)]}
    nm = [o for o in out if not o["validation_methods"]]
    nm_cc = C(c for o in nm for c in o["failure_codes"].split(";") if c)
    gap_cnt = C(g for o in out for g in o["validation_gaps"].split(";") if g)
    # 자금 고갈 뒤에 숨은 원인
    cash = [o for o in out if "CASH_OUT" in o["failure_codes"].split(";")]
    cash_only = sum(o["failure_codes"] == "CASH_OUT" for o in cash)
    cash_co = C(c for o in cash for c in o["failure_codes"].split(";") if c and c != "CASH_OUT")
    pairs = C()
    for o in out:
        cs = sorted(c for c in o["failure_codes"].split(";") if c)
        for i in range(len(cs)):
            for j in range(i + 1, len(cs)):
                pairs[(cs[i], cs[j])] += 1
    ncodes = C(min(len([c for c in o["failure_codes"].split(";") if c]), 4) for o in out)
    solo = [o for o in out if o["solo_relevance"] == "high"]
    solo_cc = C(c for o in solo for c in o["failure_codes"].split(";") if c)
    solo_ind = C(o["industry"] for o in solo)
    ex_cat = C(c for e in existing for c in (e["failure_category"] or "").split(";") if c)
    ex_filled = sum(bool(e["failure_category"]) for e in existing)
    cat_filled = sum(bool(o["failure_category"]) for o in out)
    dup = [o for o in out if o["dup_of_existing"]]

    # reality_cases
    rc = list(csv.DictReader(open(os.path.join(d, "reality_cases.csv"), encoding="utf-8-sig")))
    ex_urls = {re.sub(r"^https?://(www\.)?", "", e["url"]).rstrip("/") for e in existing}
    rc_dup = [x for x in rc if re.sub(r"^https?://(www\.)?", "", x["source_url"]).rstrip("/") in ex_urls]

    src = list(csv.DictReader(open(os.path.join(d, "case_sources.csv"), encoding="utf-8-sig")))

    stats = {
        "rows": len(rows), "rejected": len(rejected), "kept_rows": len(kept), "unique_cases": N,
        "merged_rows": len(kept) - N, "dup_existing": len(dup), "new_cases": N - len(dup),
        "dup_existing_list": [(o["company"], o["dup_of_existing"]) for o in dup],
        "sources_rows": len(src), "source_documents": len({s["document_id"] for s in src}),
        "outcome": C(o["outcome"] for o in out).most_common(),
        "industry": by_ind, "domain_group": by_group.most_common(),
        "stage": by_stage, "methods": [(m, n, pct(n, N)) for m, n in meth_cnt.most_common()],
        "any_method": [any_method, pct(any_method, N)],
        "no_validation_flag": sum(bool(o["no_validation_flag"]) for o in out),
        "by_method": by_method,
        "no_method_top": [(c, v, pct(v, len(nm))) for c, v in nm_cc.most_common(5)],
        "lesson_methods": [(m, n, pct(n, N)) for m, n in lmeth_cnt.most_common()],
        "codes": [(c, v, pct(v, N)) for c, v in code_cnt.most_common()],
        "categories": [(c, v, pct(v, cat_filled)) for c, v in cat_cnt.most_common()],
        "existing_categories": [(c, v, pct(v, ex_filled)) for c, v in ex_cat.most_common()],
        "existing_filled": ex_filled, "gaps": [(g, v, pct(v, N)) for g, v in gap_cnt.most_common()],
        "cash_out": {"n": len(cash), "only": cash_only,
                     "co": [(c, v, pct(v, len(cash))) for c, v in cash_co.most_common(6)]},
        "pairs": [(f"{a}+{b}", v) for (a, b), v in pairs.most_common(10)],
        "n_codes": sorted(ncodes.items()),
        "solo": {"n": len(solo), "top": [(c, v, pct(v, len(solo))) for c, v in solo_cc.most_common(8)],
                 "industry": solo_ind.most_common(8)},
        "reality": {"n": len(rc), "dup_existing": len(rc_dup),
                    "category": C(x["category"] for x in rc).most_common(),
                    "case_type": C(x["case_type"] for x in rc).most_common(),
                    "platform": C(x["platform"] for x in rc).most_common(),
                    "reliability": C(x["evidence_reliability"] for x in rc).most_common()},
    }
    json.dump(stats, open(os.path.join(d, "stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(stats, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
