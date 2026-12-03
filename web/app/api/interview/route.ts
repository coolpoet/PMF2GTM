import { NextResponse } from "next/server";
import { z } from "zod";
import { chat, errorMessage, isMockMode, structured } from "@/lib/claude";
import { mockCoach, mockReply } from "@/lib/mock";
import { COACH_SYSTEM, coachUser, personaSystem } from "@/lib/prompts";
import { CoachingSchema, PersonaSchema, type ChatTurn } from "@/lib/schemas";

export const runtime = "nodejs";

const Turn = z.object({
  role: z.enum(["interviewer", "persona"]),
  text: z.string().max(4000),
});
const Body = z.object({
  service: z.string().max(3000),
  persona: PersonaSchema,
  history: z.array(Turn).max(80),
  question: z.string().trim().min(1, "질문을 입력해 주세요.").max(1000),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, persona, history, question } = parsed.data;

  if (isMockMode()) {
    return NextResponse.json({ coaching: mockCoach(question), reply: mockReply(persona, question) });
  }

  // 대화 기록을 Claude 메시지 형식으로: 인터뷰어 = user, 페르소나 = assistant
  const messages = [...history, { role: "interviewer" as const, text: question }].map((t) => ({
    role: t.role === "interviewer" ? ("user" as const) : ("assistant" as const),
    content: t.text,
  }));

  try {
    // 코칭과 페르소나 답변은 서로 독립적이라 동시에 요청한다.
    const [coaching, reply] = await Promise.all([
      structured({
        schema: CoachingSchema,
        system: COACH_SYSTEM,
        user: coachUser(question, history as ChatTurn[]),
        effort: "low",
        maxTokens: 4000,
      }),
      chat({ system: personaSystem(persona, service), messages, effort: "low" }),
    ]);
    return NextResponse.json({ coaching, reply });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
