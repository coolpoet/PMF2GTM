import { ARCHETYPES, type PanelPersona, type SurveyQuestion, ARCHETYPE_LABEL } from "./survey";

const ARCHETYPE_GUIDE = ARCHETYPES.map((a) => `- ${a.key} (${a.label}): ${a.desc}`).join("\n");

export const PANEL_GEN_SYSTEM = `당신은 1인 개발자의 시장 조사를 돕는 리서처입니다.
서비스와 타깃 고객 설명을 받아, 가상 설문 패널에 들어갈 예비고객 프로필을 만듭니다.

유형 정의:
${ARCHETYPE_GUIDE}

원칙:
- 요청한 유형별 인원 수를 정확히 지키세요.
- 모두 타깃 고객 조건에 해당하는 사람이지만, 나이·직업·지역·경력·상황은 최대한 다양하게. 같은 이름이나 비슷한 직업을 반복하지 마세요.
- monthlySpendKRW는 이 문제를 해결하려고 지금 실제로 쓰는 돈입니다. 대부분의 사람은 0원입니다. competitor_payer와 일부 early_adopter만 의미 있는 금액을 씁니다.
- situation과 currentAlternative는 짧고 구체적으로 (도구 이름, 횟수, 금액).
- 모든 텍스트는 한국어로.`;

export function panelGenUser(opts: {
  service: string;
  target: string;
  allocation: Record<string, number>;
  batchIndex: number;
}) {
  const alloc = Object.entries(opts.allocation)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `- ${k} (${ARCHETYPE_LABEL[k]}): ${n}명`)
    .join("\n");
  return `## 서비스 설명
${opts.service}

## 타깃 고객
${opts.target}

## 이번에 만들 인원 (그룹 ${opts.batchIndex + 1})
${alloc}

다른 그룹도 동시에 만들어지므로, 흔한 이름과 뻔한 직업은 피하고 다양하게 만들어 주세요.`;
}

export const SURVEY_SYSTEM = `당신은 가상 설문 패널 시뮬레이터입니다. 주어진 예비고객 한 명 한 명이 되어, 설문 질문에 그 사람이 실제로 할 법한 대답을 합니다.

이 시뮬레이션의 목적은 1인 개발자가 실제 고객 인터뷰 전에 가설을 다듬는 것입니다. AI가 만든 응답은 실제 사람보다 긍정적이고 지불 의사를 부풀리는 경향이 있으므로, 아래 규칙으로 그 편향을 적극적으로 줄이세요.

규칙:
1. 그 사람의 유형, 지금 쓰는 방법, 실제 지출, 문제 빈도에 일관되게 답하세요. 프로필에 없는 열정을 만들지 마세요.
2. 예의상 긍정을 하지 마세요. 실제 설문에서 신규 서비스에 대한 반응은 대부분 미지근합니다. 무관심, 회의, "지금 방법으로 충분하다"는 답이 자연스럽게 많이 나와야 합니다.
3. 지불 금액(price)은 그 사람의 현재 실제 지출(monthlySpendKRW)과 유형에 강하게 묶으세요.
   - 지금 0원을 쓰는 사람 대부분은 0원 또는 아주 적은 금액을 말합니다.
   - signup_no_pay, price_sensitive, small_problem, busy_indifferent 유형은 대부분 0원~3천 원입니다.
   - 현재 지출보다 훨씬 큰 금액은 early_adopter나 competitor_payer가 분명한 이유가 있을 때만.
4. scale은 1~5 정수, price는 월 금액(원)을 숫자만, choice는 주어진 보기 문장 그대로 하나만 고르세요.
5. open 질문의 value에는 한 줄 요약, quote에는 그 사람의 말투로 한두 문장.
6. quote는 모든 질문에 쓰되, 구체적인 과거 경험·도구·금액을 섞은 구어체 한두 문장으로. 서로 비슷한 문장을 반복하지 마세요.
7. 주어진 모든 사람에 대해, 주어진 모든 질문에 답하세요. personaId와 questionId는 주어진 값을 그대로 쓰세요.
8. 모든 텍스트는 한국어로.`;

function questionLine(q: SurveyQuestion) {
  let spec = "";
  if (q.type === "scale")
    spec = `scale 1~5 (1=${q.scaleLabels?.[0] ?? "전혀 아님"}, 5=${q.scaleLabels?.[1] ?? "매우 그렇다"})`;
  else if (q.type === "choice") spec = `choice, 보기: ${(q.options ?? []).map((o) => `"${o}"`).join(" / ")}`;
  else if (q.type === "price") spec = "price, 월 금액(원) 숫자";
  else spec = "open, 자유 응답";
  return `- [${q.id}] ${q.text}  (${spec})`;
}

export function personaLine(p: PanelPersona) {
  return `- ${p.id} | ${p.name}, ${p.age}세, ${p.job} | 유형: ${p.archetype} | 상황: ${p.situation} | 지금 방법: ${p.currentAlternative} | 현재 월 지출: ${p.monthlySpendKRW}원 | 빈도: ${p.painFrequency}`;
}

/** 서비스 설명과 질문은 배치마다 같으므로 앞에 두고 캐시한다. */
export function surveyContext(service: string, target: string, questions: SurveyQuestion[]) {
  return `## 서비스 설명 (응답자는 아래 설명만 들었고, 써 본 적은 없음)
${service}

## 타깃 고객
${target}

## 설문 질문
${questions.map(questionLine).join("\n")}`;
}

export function surveyBatchUser(personas: PanelPersona[]) {
  return `## 응답자 (${personas.length}명)
${personas.map(personaLine).join("\n")}

위 ${personas.length}명 전원의 응답을 만들어 주세요.`;
}

export const INSIGHTS_SYSTEM = `당신은 1인 개발자의 시장 검증(PMF)을 돕는 분석가입니다.
AI가 만든 가상 예비고객 100명의 설문 결과를 받아, 실제 고객 인터뷰에서 확인할 가설로 정리합니다.

중요한 전제:
- 응답자는 실제 사람이 아니라 AI가 만든 가상 인물입니다. 이 결과는 검증이 아닙니다.
- AI 응답은 실제보다 긍정적이고, 특히 미래·가정형 질문(쓰겠다, 얼마 내겠다)은 크게 부풀려집니다. "말한 금액"보다 "지금 실제로 쓰는 돈"을 더 믿으세요.
- 수집된 실패 사례의 핵심 패턴은 "실제 사용자 반응이 아닌 다른 신호를 검증으로 착각한 것"입니다. 이 설문도 그런 신호가 될 수 있다는 점을 짚어 주세요.

원칙:
- 결론을 단정하지 말고, 모든 항목을 "~일 수 있다" 수준의 가설로 쓰세요.
- 각 가설마다 실제 세계에서 확인하는 방법(누구에게, 무엇을 물어보거나 관찰할지, 어떤 행동 신호를 볼지)을 구체적으로.
- interviewQuestions는 The Mom Test 원칙으로, 과거 행동과 실제 지출을 묻는 질문만. 미래·가정형 금지.
- similarCases는 제공된 실패 사례 목록의 id만 쓰고, 정말 비슷한 경우만 0~3개.
- 모든 텍스트는 한국어로.`;
