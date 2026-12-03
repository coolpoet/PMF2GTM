import type { ChatTurn, Coaching, FailureCase, Persona, Report } from "./schemas";

/**
 * API 키 없이도 흐름 전체를 눌러볼 수 있게 하는 데모 응답.
 * 실제 판단은 하지 않고 규칙 기반으로만 흉내 낸다.
 */
export function mockPersonas(service: string, target: string, cases: FailureCase[]): Persona[] {
  const ids = cases.map((c) => c.id);
  return [
    {
      id: "busy-practitioner",
      name: "김지은",
      age: 34,
      job: `${target.slice(0, 20) || "타깃 고객"} 실무자`,
      archetype: "바쁘고 이미 대충 버티는 방법이 있는 유형",
      dailyRoutine: "오전엔 회의, 오후엔 실무. 퇴근 전 30분 동안 밀린 정리를 몰아서 한다.",
      currentAlternatives: ["엑셀 시트", "카카오톡 나에게 보내기"],
      budget: "관련 도구에 쓰는 돈은 0원. 시간은 주 1~2시간.",
      skepticism: "새 도구를 배우는 시간이 더 아깝다고 느낀다.",
      hiddenTruth: "지난달 엑셀 정리를 놓쳐서 한 번 크게 곤란했던 적이 있다.",
      speakingStyle: "짧고 건조한 말투",
      relatedCaseIds: ids.slice(0, 1),
    },
    {
      id: "signup-no-pay",
      name: "박민수",
      age: 29,
      job: "스타트업 마케터",
      archetype: "가입은 하지만 결제는 하지 않는 유형",
      dailyRoutine: "새로운 툴을 써보는 걸 좋아해서 매주 2~3개 서비스에 가입한다.",
      currentAlternatives: ["무료 툴 여러 개 돌려쓰기", "노션 템플릿"],
      budget: "유료 구독은 회사 카드로 결제되는 것 1개뿐. 개인 돈은 안 쓴다.",
      skepticism: "무료로 충분하다고 생각한다.",
      hiddenTruth: "지금까지 가입한 생산성 툴 중 결제까지 간 건 하나도 없다.",
      speakingStyle: "밝고 칭찬을 잘 하는 말투",
      relatedCaseIds: ids.slice(1, 2),
    },
    {
      id: "small-problem",
      name: "이수현",
      age: 41,
      job: "1인 사업자",
      archetype: "문제가 생각보다 작아서 신경 안 쓰는 유형",
      dailyRoutine: "고객 응대와 정산이 하루의 대부분. 나머지는 미룬다.",
      currentAlternatives: ["그냥 참기", "가끔 지인에게 물어보기"],
      budget: "시간이 돈이라 생각하지만 이 문제엔 한 달 1시간도 안 쓴다.",
      skepticism: `"${service.slice(0, 30)}" 같은 건 큰 회사나 필요한 거라고 본다.`,
      hiddenTruth: "이 문제 때문에 손해 본 기억이 거의 없다.",
      speakingStyle: "느긋하고 솔직한 말투",
      relatedCaseIds: ids.slice(2, 3),
    },
  ];
}

const FUTURE = /(쓰시겠|쓸 ?거|사용하시겠|하시겠어|내시겠|얼마면|있다면|있으면|생기면|할 ?의향)/;
const LEADING = /(불편하시죠|힘드시죠|어렵지 않|그렇죠|필요하지 않|좋지 않)/;
const OPINION = /(어떻게 생각|어때요|괜찮을까|좋을까)/;

export function mockCoach(question: string): Coaching {
  const issues: Coaching["issues"] = [];
  if (FUTURE.test(question)) issues.push("future_hypothetical");
  if (LEADING.test(question)) issues.push("leading");
  if (OPINION.test(question)) issues.push("compliment_seeking");
  if ((question.match(/\?/g) ?? []).length > 1) issues.push("multiple_questions");
  if (issues.length === 0) {
    return {
      verdict: "good",
      issues: [],
      explanation: "(데모 코칭) 특별한 문제 패턴이 보이지 않습니다.",
      betterQuestion: "",
    };
  }
  return {
    verdict: issues.includes("future_hypothetical") || issues.includes("leading") ? "bad" : "warning",
    issues,
    explanation: "(데모 코칭) 미래나 의견을 묻는 질문은 예의상 긍정적인 답만 끌어냅니다.",
    betterQuestion: "마지막으로 이 문제를 겪었던 때를 떠올려 보면, 그때 실제로 어떻게 해결하셨어요?",
  };
}

export function mockReply(persona: Persona, question: string): string {
  if (FUTURE.test(question) || OPINION.test(question)) {
    return "아, 좋네요. 있으면 한번 써볼 것 같아요. 근데 지금 당장은 잘 모르겠어요.";
  }
  if (/(마지막|최근|지난|언제|어떻게 하셨|그때)/.test(question)) {
    return `음... 사실 ${persona.hiddenTruth} 그때는 그냥 ${persona.currentAlternatives[0]}로 어떻게든 넘겼어요.`;
  }
  return `저는 보통 ${persona.currentAlternatives.join(", ")} 정도로 해결해요. 크게 불편하다고 생각해 본 적은 별로 없어요.`;
}

export function mockReport(persona: Persona, transcript: ChatTurn[], cases: FailureCase[]): Report {
  const qs = transcript.filter((t) => t.role === "interviewer");
  const bad = qs.filter((t) => t.coaching && t.coaching.verdict !== "good").length;
  const score = qs.length ? Math.round(((qs.length - bad) / qs.length) * 100) : 0;
  return {
    summary: `(데모 리포트) ${persona.name}님과 ${qs.length}개의 질문으로 연습했습니다. API 키를 설정하면 실제 분석 결과가 나옵니다.`,
    confirmedPains: [
      { pain: "기존 방법으로 정리를 놓치는 경우가 있음", evidence: persona.hiddenTruth },
    ],
    willingnessToPay: { level: "weak", signals: [persona.budget] },
    unverifiedAssumptions: [
      "이 문제가 돈을 낼 만큼 자주, 크게 발생한다",
      "지금 쓰는 대안에서 갈아탈 이유가 충분하다",
    ],
    redFlags: ["미래형 질문에 대한 긍정적 답변만 있고 실제 지출 근거가 없음"],
    similarCases: cases.slice(0, 2).map((c) => ({ caseId: c.id, why: "(데모) 키워드가 겹치는 사례" })),
    interviewSkill: {
      score,
      feedback: `질문 ${qs.length}개 중 ${bad}개가 유도·가정형으로 표시됐습니다.`,
    },
    questionList: [
      { question: "이 문제를 마지막으로 겪은 게 언제였나요? 그때 이야기를 해주세요.", purpose: "문제의 실제 빈도와 맥락" },
      { question: "그때 어떻게 해결하셨어요?", purpose: "현재 대안" },
      { question: "그 방법에 돈이나 시간을 얼마나 쓰고 계세요?", purpose: "지불 의사의 실제 근거" },
      { question: "이 문제를 해결하려고 찾아보거나 시도해 본 다른 방법이 있나요?", purpose: "문제의 절실함" },
      { question: "그게 해결이 안 되면 어떤 일이 생기나요?", purpose: "문제의 비용" },
      { question: "이 문제에 대해 이야기 나눠볼 만한 다른 분을 소개해 주실 수 있나요?", purpose: "다음 인터뷰 확보" },
    ],
  };
}
