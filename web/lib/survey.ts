import { z } from "zod";

/**
 * 예비고객 100명 가상 설문.
 * 클라이언트와 서버가 같이 쓰는 타입, 유형 구성, 집계 로직.
 */

export const PANEL_SIZE = 100;

/**
 * 패널 유형 구성 (합계 100).
 * AI는 기본적으로 우호적인 사람을 많이 만들기 때문에, 유형 비율을 코드로 고정한다.
 * 현실의 신규 서비스 반응에 가깝게 열성 사용자는 소수, 무관심·기존 대안 만족·무료만 쓰는 사람이 다수.
 */
export const ARCHETYPES = [
  { key: "early_adopter", label: "열성 얼리어답터", count: 8, desc: "문제를 자주 겪고 새 도구를 적극적으로 찾아 써 봄. 그래도 돈은 따져 봄." },
  { key: "satisfied_alt", label: "기존 대안에 만족", count: 20, desc: "문제는 있지만 엑셀·카톡·기존 앱 등으로 그럭저럭 해결 중. 갈아탈 이유가 약함." },
  { key: "busy_indifferent", label: "바쁘고 무관심", count: 18, desc: "문제를 인식은 하지만 우선순위가 낮음. 새 도구를 배울 시간이 없음." },
  { key: "signup_no_pay", label: "가입은 하지만 결제는 안 함", count: 16, desc: "말로는 좋다고 하고 무료 가입도 하지만, 실제로 돈을 낸 적은 거의 없음." },
  { key: "price_sensitive", label: "가격에 민감", count: 14, desc: "필요는 느끼지만 월 몇천 원도 아까워함. 무료 대안을 먼저 찾음." },
  { key: "small_problem", label: "문제가 작다고 느낌", count: 12, desc: "이 문제로 손해 본 기억이 거의 없음. 해결할 필요를 못 느낌." },
  { key: "competitor_payer", label: "이미 경쟁 제품 유료 사용", count: 8, desc: "비슷한 유료 서비스를 이미 쓰고 있음. 전환 비용과 차별점을 까다롭게 봄." },
  { key: "edge_fit", label: "타깃 경계(조건이 애매함)", count: 4, desc: "타깃 조건에 일부만 해당. 문제 상황이 가끔만 생김." },
] as const;

export type ArchetypeKey = (typeof ARCHETYPES)[number]["key"];
export const ARCHETYPE_KEYS = ARCHETYPES.map((a) => a.key) as [ArchetypeKey, ...ArchetypeKey[]];
export const ARCHETYPE_LABEL: Record<string, string> = Object.fromEntries(
  ARCHETYPES.map((a) => [a.key, a.label]),
);

export const PAIN_FREQ = ["매일", "주 몇 번", "월 몇 번", "거의 없음"] as const;

export const PanelPersonaGenSchema = z.object({
  name: z.string().describe("한국식 가명, 예: 김지은"),
  age: z.number().int(),
  job: z.string().describe("구체적인 직업/상황, 예: 클라이언트 5곳과 일하는 4년차 프리랜서 디자이너"),
  archetype: z.enum(ARCHETYPE_KEYS),
  situation: z.string().describe("이 문제와 관련된 지금 상황 한 문장"),
  currentAlternative: z.string().describe("지금 이 문제를 실제로 해결하는 방법 (도구 이름, 그냥 참기 등)"),
  monthlySpendKRW: z
    .number()
    .int()
    .describe("이 문제 해결에 지금 실제로 쓰는 돈 (월, 원). 안 쓰면 0"),
  painFrequency: z.enum(PAIN_FREQ).describe("이 문제를 겪는 빈도"),
});
export const PanelBatchSchema = z.object({ personas: z.array(PanelPersonaGenSchema) });

export type PanelPersona = z.infer<typeof PanelPersonaGenSchema> & { id: string };

export type QuestionType = "scale" | "choice" | "price" | "open";

export type SurveyQuestion = {
  id: string;
  type: QuestionType;
  text: string;
  /** choice 전용 */
  options?: string[];
  /** scale 전용: [1점 라벨, 5점 라벨] */
  scaleLabels?: [string, string];
  /** 미래·가정형 질문 여부 (응답이 특히 부풀려지는 질문) */
  hypothetical?: boolean;
};

export type SurveyAnswer = {
  personaId: string;
  questionId: string;
  /** scale: 1~5, price: 원, choice: 보기 문자열, open: 짧은 요약 */
  value: number | string | null;
  quote: string;
};

export const SurveyBatchSchema = z.object({
  responses: z.array(
    z.object({
      personaId: z.string(),
      answers: z.array(
        z.object({
          questionId: z.string(),
          value: z
            .string()
            .describe("scale은 1~5 숫자, price는 월 금액(원) 숫자만, choice는 보기 중 하나 그대로, open은 한 줄 요약"),
          quote: z.string().describe("그 사람이 실제로 할 법한 말 한두 문장, 구어체"),
        }),
      ),
    }),
  ),
});

export const PRESET_QUESTIONS: SurveyQuestion[] = [
  {
    id: "pain",
    type: "scale",
    text: "이 문제 때문에 지금 얼마나 불편하신가요?",
    scaleLabels: ["전혀 불편하지 않음", "매우 불편함"],
  },
  {
    id: "solves",
    type: "choice",
    text: "서비스 설명을 들어 보니, 이 서비스가 그 문제를 해결해 줄 것 같나요?",
    options: ["확실히 해결해 줄 것 같다", "일부만 해결될 것 같다", "잘 모르겠다", "해결 못 할 것 같다"],
    hypothetical: true,
  },
  {
    id: "wtp",
    type: "price",
    text: "이 서비스에 한 달에 최대 얼마까지 내실 수 있나요?",
    hypothetical: true,
  },
  {
    id: "switch",
    type: "scale",
    text: "지금 쓰는 방법 대신 이 서비스로 바꿀 가능성은 얼마나 되나요?",
    scaleLabels: ["전혀 없음", "매우 높음"],
    hypothetical: true,
  },
  {
    id: "hesitation",
    type: "open",
    text: "이 서비스를 쓰는 데 가장 망설여지는 점은 무엇인가요?",
  },
];

const FUTURE_RE = /(쓰시겠|쓸 ?거|사용하시겠|하시겠어|내시겠|낼 ?수|얼마면|얼마까지|있다면|있으면|생기면|의향|바꿀|가능성|해결해 줄|좋을까|어떨까)/;
export function looksHypothetical(text: string): boolean {
  return FUTURE_RE.test(text);
}

/* ---------------- 집계 ---------------- */

export type ScaleStats = {
  type: "scale";
  n: number;
  counts: number[]; // index 0 => 1점
  mean: number;
  top2: number; // 4~5점 비율 (0~1)
  top1: number; // 5점 비율
};
export type PriceStats = {
  type: "price";
  n: number;
  buckets: { label: string; count: number }[];
  median: number;
  /** 0원보다 큰 금액을 말한 사람들만의 중앙값 */
  paidMedian: number;
  mean: number;
  zeroShare: number;
  /** 같은 사람들이 지금 이 문제에 실제로 쓰는 돈 */
  actualMedian: number;
  actualPayingShare: number;
  /** 지금 0원을 쓰는 사람 중 유료 금액을 말한 비율 (말과 행동의 차이) */
  zeroSpendButStatedPaid: number;
};
export type ChoiceStats = { type: "choice"; n: number; counts: { option: string; count: number }[] };
export type OpenStats = { type: "open"; n: number };
export type QuestionStats = ScaleStats | PriceStats | ChoiceStats | OpenStats;

export type SegmentRow = { archetype: string; label: string; n: number; value: string };

const PRICE_BUCKETS: [number, number, string][] = [
  [0, 0, "0원"],
  [1, 4999, "5천 원 미만"],
  [5000, 9999, "5천~1만 원"],
  [10000, 19999, "1만~2만 원"],
  [20000, 49999, "2만~5만 원"],
  [50000, Infinity, "5만 원 이상"],
];

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function answersFor(answers: SurveyAnswer[], qid: string) {
  return answers.filter((a) => a.questionId === qid);
}

export function computeStats(
  q: SurveyQuestion,
  answers: SurveyAnswer[],
  personas: PanelPersona[],
): QuestionStats {
  const rows = answersFor(answers, q.id);
  if (q.type === "scale") {
    const vals = rows.map((r) => Number(r.value)).filter((v) => v >= 1 && v <= 5);
    const counts = [1, 2, 3, 4, 5].map((k) => vals.filter((v) => v === k).length);
    const n = vals.length || 1;
    return {
      type: "scale",
      n: vals.length,
      counts,
      mean: vals.reduce((a, b) => a + b, 0) / n,
      top2: (counts[3] + counts[4]) / n,
      top1: counts[4] / n,
    };
  }
  if (q.type === "price") {
    const byId = new Map(personas.map((p) => [p.id, p]));
    const pairs = rows
      .map((r) => ({ v: Number(r.value), p: byId.get(r.personaId) }))
      .filter((x) => Number.isFinite(x.v) && x.v >= 0);
    const vals = pairs.map((x) => x.v);
    const actual = pairs.map((x) => x.p?.monthlySpendKRW ?? 0);
    const zeroSpenders = pairs.filter((x) => (x.p?.monthlySpendKRW ?? 0) === 0);
    const n = vals.length || 1;
    return {
      type: "price",
      n: vals.length,
      buckets: PRICE_BUCKETS.map(([lo, hi, label]) => ({
        label,
        count: vals.filter((v) => v >= lo && v <= hi).length,
      })),
      median: median(vals),
      paidMedian: median(vals.filter((v) => v > 0)),
      mean: Math.round(vals.reduce((a, b) => a + b, 0) / n),
      zeroShare: vals.filter((v) => v === 0).length / n,
      actualMedian: median(actual),
      actualPayingShare: actual.filter((v) => v > 0).length / n,
      zeroSpendButStatedPaid: zeroSpenders.length
        ? zeroSpenders.filter((x) => x.v > 0).length / zeroSpenders.length
        : 0,
    };
  }
  if (q.type === "choice") {
    const opts = q.options ?? [];
    const counts = opts.map((o) => ({ option: o, count: rows.filter((r) => r.value === o).length }));
    const other = rows.filter((r) => !opts.includes(String(r.value))).length;
    if (other) counts.push({ option: "기타/무응답", count: other });
    return { type: "choice", n: rows.length, counts };
  }
  return { type: "open", n: rows.length };
}

/** 유형별 요약 (scale: 평균, price: 중앙값, choice: 첫 보기 비율) */
export function segmentBreakdown(
  q: SurveyQuestion,
  answers: SurveyAnswer[],
  personas: PanelPersona[],
): SegmentRow[] {
  if (q.type === "open") return [];
  const rows = answersFor(answers, q.id);
  const byId = new Map(personas.map((p) => [p.id, p]));
  return ARCHETYPES.map((a) => {
    const rs = rows.filter((r) => byId.get(r.personaId)?.archetype === a.key);
    let value = "-";
    if (rs.length) {
      if (q.type === "scale") {
        const vs = rs.map((r) => Number(r.value)).filter((v) => v >= 1 && v <= 5);
        value = vs.length ? (vs.reduce((x, y) => x + y, 0) / vs.length).toFixed(1) + "점" : "-";
      } else if (q.type === "price") {
        value = formatKRW(median(rs.map((r) => Number(r.value) || 0)));
      } else if (q.type === "choice") {
        const first = q.options?.[0];
        const share = rs.filter((r) => r.value === first).length / rs.length;
        value = `${Math.round(share * 100)}%`;
      }
    }
    return { archetype: a.key, label: a.label, n: rs.length, value };
  }).filter((r) => r.n > 0);
}

/** 대표 의견: 응답 구간별로 고르게, 유형이 겹치지 않게 뽑는다. */
export function representativeQuotes(
  q: SurveyQuestion,
  answers: SurveyAnswer[],
  personas: PanelPersona[],
  limit = 5,
): { answer: SurveyAnswer; persona?: PanelPersona; bucket: string }[] {
  const byId = new Map(personas.map((p) => [p.id, p]));
  const rows = answersFor(answers, q.id).filter((r) => r.quote.trim());
  const groups = new Map<string, SurveyAnswer[]>();
  const bucketOf = (r: SurveyAnswer): string => {
    if (q.type === "scale") {
      const v = Number(r.value);
      return v >= 4 ? "긍정" : v === 3 ? "중립" : "부정";
    }
    if (q.type === "price") {
      const v = Number(r.value);
      return v === 0 ? "0원" : v < 10000 ? "1만 원 미만" : "1만 원 이상";
    }
    if (q.type === "choice") return String(r.value);
    return ARCHETYPE_LABEL[byId.get(r.personaId)?.archetype ?? ""] ?? "기타";
  };
  for (const r of rows) {
    const b = bucketOf(r);
    groups.set(b, [...(groups.get(b) ?? []), r]);
  }
  // 큰 구간부터 라운드로빈
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const out: { answer: SurveyAnswer; persona?: PanelPersona; bucket: string }[] = [];
  const usedArch = new Set<string>();
  let round = 0;
  while (out.length < limit && round < 10) {
    for (const [bucket, list] of ordered) {
      if (out.length >= limit) break;
      const pick =
        list.find((r) => !usedArch.has(byId.get(r.personaId)?.archetype ?? "")) ?? list[0];
      if (!pick) continue;
      list.splice(list.indexOf(pick), 1);
      const persona = byId.get(pick.personaId);
      usedArch.add(persona?.archetype ?? "");
      out.push({ answer: pick, persona, bucket });
    }
    round++;
  }
  return out;
}

export function formatKRW(v: number): string {
  if (!v) return "0원";
  if (v >= 10000) {
    const man = v / 10000;
    return `${Number.isInteger(man) ? man : man.toFixed(1)}만 원`;
  }
  return `${v.toLocaleString("ko-KR")}원`;
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

/** 모델 응답 문자열을 질문 유형에 맞게 정규화 */
export function normalizeValue(q: SurveyQuestion, raw: string): number | string | null {
  const s = raw.trim();
  if (q.type === "scale") {
    const m = s.match(/[1-5]/);
    return m ? Number(m[0]) : null;
  }
  if (q.type === "price") {
    const digits = s.replace(/[,\s]/g, "");
    const man = digits.match(/(\d+(?:\.\d+)?)만/);
    if (man) return Math.round(Number(man[1]) * 10000);
    const num = digits.match(/\d+/);
    return num ? Number(num[0]) : 0;
  }
  if (q.type === "choice") {
    const opts = q.options ?? [];
    return opts.find((o) => o === s) ?? opts.find((o) => s.includes(o) || o.includes(s)) ?? s;
  }
  return s;
}
