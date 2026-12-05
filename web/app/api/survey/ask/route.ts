import { NextResponse } from "next/server";
import { z } from "zod";
import { addUsage, errorMessage, estimateUSD, isMockMode, MODEL, structured, type Usage } from "@/lib/claude";
import { normalizeValue, SurveyBatchSchema, type SurveyAnswer, type SurveyQuestion } from "@/lib/survey";
import { mockAnswers } from "@/lib/surveyMock";
import { chunk, PersonaBody, pool, QuestionBody } from "@/lib/surveyApi";
import { SURVEY_SYSTEM, surveyBatchUser, surveyContext } from "@/lib/surveyPrompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const BATCH_SIZE = 10; // 한 번 호출에 10명씩
const CONCURRENCY = 5;

const Body = z.object({
  service: z.string().trim().min(10).max(3000),
  target: z.string().trim().min(2).max(1000),
  personas: z.array(PersonaBody).min(1).max(100),
  questions: z.array(QuestionBody).min(1, "질문을 하나 이상 고르세요.").max(8, "한 번에 최대 8개 질문까지 물어볼 수 있어요."),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, target, personas } = parsed.data;
  const questions = parsed.data.questions as SurveyQuestion[];

  if (isMockMode()) {
    return NextResponse.json({ answers: mockAnswers(personas, questions), missing: 0, mock: true });
  }

  try {
    let usage: Usage = { input: 0, cacheRead: 0, output: 0 };
    const context = surveyContext(service, target, questions);
    const groups = chunk(personas, BATCH_SIZE);
    const results = await pool(groups, CONCURRENCY, async (group) => {
      try {
        return await structured({
          schema: SurveyBatchSchema,
          system: SURVEY_SYSTEM,
          cachedPrefix: context,
          user: surveyBatchUser(group),
          effort: "low",
          onUsage: (u) => (usage = addUsage(usage, u)),
        });
      } catch (err) {
        // 한 묶음이 실패해도 나머지 결과는 살린다.
        console.error(err);
        return null;
      }
    });
    if (results.every((r) => r === null)) throw new Error("모든 묶음이 실패했습니다.");

    const validP = new Set(personas.map((p) => p.id));
    const qById = new Map(questions.map((q) => [q.id, q]));
    const seen = new Set<string>();
    const answers: SurveyAnswer[] = [];
    for (const r of results) {
      for (const resp of r?.responses ?? []) {
        if (!validP.has(resp.personaId)) continue;
        for (const a of resp.answers) {
          const q = qById.get(a.questionId);
          const key = `${resp.personaId}:${a.questionId}`;
          if (!q || seen.has(key)) continue;
          seen.add(key);
          answers.push({
            personaId: resp.personaId,
            questionId: q.id,
            value: normalizeValue(q, a.value),
            quote: a.quote.trim(),
          });
        }
      }
    }
    const missing = personas.length * questions.length - answers.length;
    return NextResponse.json({ answers, missing, usage, costUSD: estimateUSD(usage), model: MODEL });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
