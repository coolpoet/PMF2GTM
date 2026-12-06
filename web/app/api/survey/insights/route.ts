import { NextResponse } from "next/server";
import { z } from "zod";
import { errorMessage, estimateUSD, isMockMode, structured, type Usage } from "@/lib/claude";
import { casesForPrompt, keywordMatch, loadFailureCases } from "@/lib/failureCases";
import {
  ARCHETYPES,
  computeStats,
  formatKRW,
  pct,
  representativeQuotes,
  segmentBreakdown,
  type PanelPersona,
  type SurveyAnswer,
  type SurveyQuestion,
} from "@/lib/survey";
import { AnswerBody, PersonaBody, QuestionBody } from "@/lib/surveyApi";
import { INSIGHTS_SYSTEM } from "@/lib/surveyPrompts";

export const runtime = "nodejs";
export const maxDuration = 120;

const InsightsSchema = z.object({
  headline: z.string().describe("결과를 가설 형태로 요약한 1~2문장"),
  hypotheses: z
    .array(
      z.object({
        hypothesis: z.string(),
        surveySignal: z.string().describe("가상 설문에서 이 가설을 시사한 신호"),
        howToTest: z.string().describe("실제 세계에서 확인하는 방법 (누구에게, 무엇을, 어떤 행동 신호)"),
      }),
    )
    .describe("3~5개"),
  biasWarnings: z.array(z.string()).describe("이 결과를 믿으면 안 되는 지점 2~4개 (부풀려졌을 가능성이 큰 수치 등)"),
  openThemes: z
    .array(z.object({ questionId: z.string(), themes: z.array(z.string()).describe("자주 나온 주제 2~4개, '주제 (대략 n명)' 형식") }))
    .describe("open 질문별 주제 정리 (open 질문이 없으면 빈 배열)"),
  interviewQuestions: z.array(z.string()).describe("실제 인터뷰에서 쓸 과거 행동 질문 5~8개"),
  similarCases: z.array(z.object({ caseId: z.string(), why: z.string() })),
});

const Body = z.object({
  service: z.string().trim().min(10).max(3000),
  target: z.string().trim().min(2).max(1000),
  personas: z.array(PersonaBody).min(1).max(100),
  questions: z.array(QuestionBody).min(1).max(30),
  answers: z.array(AnswerBody).max(3000),
});

function summarize(questions: SurveyQuestion[], answers: SurveyAnswer[], personas: PanelPersona[]) {
  const mix = ARCHETYPES.map((a) => `${a.label} ${personas.filter((p) => p.archetype === a.key).length}명`).join(", ");
  const blocks = questions.map((q) => {
    const s = computeStats(q, answers, personas);
    let line = "";
    if (s.type === "scale")
      line = `평균 ${s.mean.toFixed(2)}점, 4~5점 ${pct(s.top2)}, 5점 ${pct(s.top1)}, 분포(1~5점) ${s.counts.join("/")}`;
    else if (s.type === "price")
      line = `말한 금액 중앙값 ${formatKRW(s.median)} (0원 제외 ${formatKRW(s.paidMedian)}), 평균 ${formatKRW(s.mean)}, 0원 응답 ${pct(s.zeroShare)} | 현재 실제 지출 중앙값 ${formatKRW(s.actualMedian)}, 지금 돈을 쓰는 사람 ${pct(s.actualPayingShare)} | 지금 0원인데 유료 금액을 말한 비율 ${pct(s.zeroSpendButStatedPaid)}`;
    else if (s.type === "choice") line = s.counts.map((c) => `${c.option} ${c.count}명`).join(", ");
    else line = `응답 ${s.n}개`;
    const seg = segmentBreakdown(q, answers, personas)
      .map((r) => `${r.label} ${r.value}`)
      .join(", ");
    const quotes = representativeQuotes(q, answers, personas, q.type === "open" ? 15 : 5)
      .map((x) => `  - (${x.persona?.archetype ?? "?"}, ${x.bucket})${q.type === "open" ? `[${x.answer.value}] ` : ""}${x.answer.quote}`)
      .join("\n");
    return `### [${q.id}] ${q.text} (${q.type}${q.hypothetical ? ", 미래·가정형" : ""})
- 결과: ${line}
${seg ? `- 유형별: ${seg}\n` : ""}- 대표 응답:
${quotes}`;
  });
  return `## 패널 구성 (AI 가상 인물 ${personas.length}명)\n${mix}\n\n## 질문별 결과\n${blocks.join("\n\n")}`;
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, target } = parsed.data;
  const personas = parsed.data.personas as PanelPersona[];
  const questions = parsed.data.questions as SurveyQuestion[];
  const answers = parsed.data.answers as SurveyAnswer[];
  const cases = await loadFailureCases();
  const byId = new Map(cases.map((c) => [c.id, c]));

  try {
    let usage: Usage | null = null;
    const insights = isMockMode()
      ? {
          headline: "(데모) API 키를 설정하면 설문 결과를 가설로 정리해 드립니다.",
          hypotheses: [
            {
              hypothesis: "문제를 자주 겪는 소수(얼리어답터·경쟁 제품 사용자)만 돈을 낼 수 있다",
              surveySignal: "(데모) 지금 돈을 쓰는 사람이 패널의 소수",
              howToTest: "지금 비슷한 도구에 돈을 내는 사람 5명을 찾아 마지막 결제 경험을 물어보기",
            },
          ],
          biasWarnings: ["말한 금액은 실제 지출보다 높게 나오는 경향이 있습니다."],
          openThemes: [],
          interviewQuestions: [
            "이 문제를 마지막으로 겪은 게 언제였나요?",
            "그때 어떻게 해결하셨어요?",
            "그 방법에 한 달에 돈이나 시간을 얼마나 쓰세요?",
          ],
          similarCases: keywordMatch(cases, `${service} ${target}`, 2).map((c) => ({ caseId: c.id, why: "(데모) 키워드가 겹치는 사례" })),
        }
      : await structured({
          schema: InsightsSchema,
          system: INSIGHTS_SYSTEM,
          user: `## 서비스\n${service}\n\n## 타깃\n${target}\n\n${summarize(questions, answers, personas)}\n\n## 실패 사례 목록\n${casesForPrompt(cases) || "(없음)"}`,
          effort: "medium",
          onUsage: (u) => (usage = u),
        });
    const similarCases = insights.similarCases
      .filter((s) => byId.has(s.caseId))
      .slice(0, 3)
      .map((s) => {
        const c = byId.get(s.caseId)!;
        return { ...s, title: c.title, url: c.url, failure_cause: c.failure_cause };
      });
    return NextResponse.json({
      insights: { ...insights, similarCases },
      costUSD: usage ? estimateUSD(usage) : null,
      mock: isMockMode(),
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
