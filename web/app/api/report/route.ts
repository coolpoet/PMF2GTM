import { NextResponse } from "next/server";
import { z } from "zod";
import { errorMessage, isMockMode, structured } from "@/lib/claude";
import { casesForPrompt, keywordMatch, loadFailureCases } from "@/lib/failureCases";
import { mockReport } from "@/lib/mock";
import { REPORT_SYSTEM, reportUser } from "@/lib/prompts";
import { CoachingSchema, PersonaSchema, ReportSchema, type ChatTurn } from "@/lib/schemas";

export const runtime = "nodejs";

const Turn = z.object({
  role: z.enum(["interviewer", "persona"]),
  text: z.string().max(4000),
  coaching: CoachingSchema.optional(),
});
const Body = z.object({
  service: z.string().max(3000),
  target: z.string().max(1000),
  persona: PersonaSchema,
  transcript: z.array(Turn).min(2, "최소 한 번은 질문하고 답을 받아야 합니다.").max(80),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, target, persona, transcript } = parsed.data;
  const cases = await loadFailureCases();
  const byId = new Map(cases.map((c) => [c.id, c]));

  try {
    const report = isMockMode()
      ? mockReport(persona, transcript as ChatTurn[], keywordMatch(cases, `${service} ${target}`))
      : await structured({
          schema: ReportSchema,
          system: REPORT_SYSTEM,
          user: reportUser({ service, target, persona, transcript: transcript as ChatTurn[], casesText: casesForPrompt(cases) }),
          effort: "medium",
        });

    // 모델이 고른 사례 id를 실제 CSV 행과 합쳐서 내려준다 (없는 id는 버림).
    const similarCases = report.similarCases
      .filter((s) => byId.has(s.caseId))
      .map((s) => {
        const c = byId.get(s.caseId)!;
        return { ...s, title: c.title, url: c.url, failure_cause: c.failure_cause, lessons: c.lessons };
      });
    return NextResponse.json({ report: { ...report, similarCases }, mock: isMockMode() });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
