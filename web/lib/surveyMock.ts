import { ARCHETYPES, PAIN_FREQ, type ArchetypeKey, type PanelPersona, type SurveyAnswer, type SurveyQuestion } from "./survey";

/**
 * API 키 없이 흐름을 확인하기 위한 데모 패널과 응답.
 * 규칙 기반 난수일 뿐이며 어떤 판단도 하지 않는다.
 */

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}
function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황"];
const GIVEN = ["지은", "민수", "서연", "도윤", "하은", "준호", "수빈", "현우", "예린", "태민", "소율", "지호", "다인", "승현", "유나", "건우", "채원", "시우"];
const JOBS = ["프리랜서", "1인 사업자", "스타트업 직원", "대학원생", "중소기업 실무자", "부업 중인 직장인", "N잡러", "에이전시 실무자"];
const ALTS = ["엑셀 시트", "카카오톡 나에게 보내기", "노션 템플릿", "메모 앱", "그냥 참기", "무료 앱 두세 개 돌려쓰기", "유료 경쟁 서비스", "지인에게 부탁"];

/** 유형별 [불편 평균, 결제 확률, 결제 시 평균 금액] */
const PROFILE: Record<ArchetypeKey, [number, number, number]> = {
  early_adopter: [4.3, 0.75, 15000],
  satisfied_alt: [2.8, 0.15, 5000],
  busy_indifferent: [2.4, 0.1, 4000],
  signup_no_pay: [3.2, 0.08, 3000],
  price_sensitive: [3.4, 0.25, 3000],
  small_problem: [1.8, 0.03, 2000],
  competitor_payer: [3.6, 0.6, 12000],
  edge_fit: [2.2, 0.1, 3000],
};

export function mockPanel(service: string, target: string): PanelPersona[] {
  const r = rng(hash(service + target));
  const out: PanelPersona[] = [];
  let i = 0;
  for (const a of ARCHETYPES) {
    for (let k = 0; k < a.count; k++) {
      i++;
      const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
      const spend =
        a.key === "competitor_payer"
          ? 5000 + Math.round(r() * 3) * 5000
          : a.key === "early_adopter" && r() < 0.4
            ? 9900
            : 0;
      out.push({
        id: `p${String(i).padStart(3, "0")}`,
        name: pick(SURNAMES) + pick(GIVEN),
        age: 23 + Math.floor(r() * 30),
        job: `${pick(JOBS)} (${target.slice(0, 18) || "타깃"})`,
        archetype: a.key,
        situation: `(데모) ${a.desc}`,
        currentAlternative: a.key === "competitor_payer" ? "유료 경쟁 서비스" : pick(ALTS),
        monthlySpendKRW: spend,
        painFrequency: PAIN_FREQ[Math.min(3, Math.floor(r() * 2) + (PROFILE[a.key][0] > 3 ? 0 : 2))],
      });
    }
  }
  return out;
}

const QUOTES: Record<"pos" | "mid" | "neg", string[]> = {
  pos: [
    "지난주에도 이것 때문에 한 시간 날렸어요. 진짜 있으면 좋겠네요.",
    "지금 쓰는 방법이 너무 번거로워서 뭐든 바꿔 보고 싶긴 해요.",
  ],
  mid: [
    "있으면 써 볼 수는 있는데, 지금 방법으로도 크게 문제는 없어요.",
    "무료면 가입은 해 볼 것 같아요. 계속 쓸지는 모르겠고요.",
  ],
  neg: [
    "솔직히 이걸로 손해 본 기억이 별로 없어요.",
    "새 도구 배우는 시간이 더 아까워요. 엑셀로 충분해요.",
    "돈 내고 쓸 정도는 아닌 것 같아요.",
  ],
};

export function mockAnswers(personas: PanelPersona[], questions: SurveyQuestion[]): SurveyAnswer[] {
  const out: SurveyAnswer[] = [];
  for (const p of personas) {
    const [pain, payProb, payAmt] = PROFILE[p.archetype];
    for (const q of questions) {
      const r = rng(hash(p.id + q.id));
      const noise = (r() - 0.5) * 2.2;
      const mood = Math.max(1, Math.min(5, Math.round(pain + noise + (q.hypothetical ? 0.4 : 0))));
      const tone = mood >= 4 ? "pos" : mood === 3 ? "mid" : "neg";
      const quote = `(데모) ${QUOTES[tone][Math.floor(r() * QUOTES[tone].length)]}`;
      let value: number | string;
      if (q.type === "scale") value = mood;
      else if (q.type === "price") {
        const pays = r() < payProb || p.monthlySpendKRW > 0;
        value = pays ? Math.round((payAmt * (0.5 + r())) / 1000) * 1000 : 0;
      } else if (q.type === "choice") {
        const opts = q.options ?? ["예", "아니오"];
        const idx = Math.min(opts.length - 1, Math.max(0, Math.round((5 - mood) / 4 * (opts.length - 1) + (r() - 0.5))));
        value = opts[idx];
      } else value = tone === "neg" ? "필요성을 못 느낌" : tone === "mid" ? "지금 방법으로 충분" : "써 보고 싶음";
      out.push({ personaId: p.id, questionId: q.id, value, quote });
    }
  }
  return out;
}
