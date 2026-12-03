import { NextResponse } from "next/server";
import { z } from "zod";
import { errorMessage, isMockMode, structured } from "@/lib/claude";
import { casesForPrompt, keywordMatch, loadFailureCases } from "@/lib/failureCases";
import { mockPersonas } from "@/lib/mock";
import { PERSONA_GEN_SYSTEM, personaGenUser } from "@/lib/prompts";
import { PersonasResponseSchema } from "@/lib/schemas";

export const runtime = "nodejs";

const Body = z.object({
  service: z.string().trim().min(10, "서비스 설명을 10자 이상 적어 주세요.").max(3000),
  target: z.string().trim().min(2, "타깃 고객을 적어 주세요.").max(1000),
  count: z.number().int().min(3).max(5).default(4),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, target, count } = parsed.data;
  const cases = await loadFailureCases();
  const validIds = new Set(cases.map((c) => c.id));

  if (isMockMode()) {
    return NextResponse.json({
      personas: mockPersonas(service, target, keywordMatch(cases, `${service} ${target}`)),
      mock: true,
    });
  }

  try {
    const out = await structured({
      schema: PersonasResponseSchema,
      system: PERSONA_GEN_SYSTEM,
      user: personaGenUser(service, target, count, casesForPrompt(cases)),
      effort: "medium",
    });
    const personas = out.personas.slice(0, 5).map((p, i) => ({
      ...p,
      id: p.id || `persona-${i}`,
      relatedCaseIds: p.relatedCaseIds.filter((id) => validIds.has(id)),
    }));
    return NextResponse.json({ personas });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
