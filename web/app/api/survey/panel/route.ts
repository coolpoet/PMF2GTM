import { NextResponse } from "next/server";
import { z } from "zod";
import { addUsage, errorMessage, estimateUSD, isMockMode, MODEL, structured, type Usage } from "@/lib/claude";
import { ARCHETYPES, PANEL_SIZE, PanelBatchSchema, type PanelPersona } from "@/lib/survey";
import { mockPanel } from "@/lib/surveyMock";
import { pool } from "@/lib/surveyApi";
import { PANEL_GEN_SYSTEM, panelGenUser } from "@/lib/surveyPrompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const BATCHES = 5; // 20명씩 5번, 병렬

const Body = z.object({
  service: z.string().trim().min(10, "서비스 설명을 10자 이상 적어 주세요.").max(3000),
  target: z.string().trim().min(2, "타깃 고객을 적어 주세요.").max(1000),
});

/** 유형별 인원을 배치마다 고르게 나눈다. */
function allocations(): Record<string, number>[] {
  const out = Array.from({ length: BATCHES }, () => ({}) as Record<string, number>);
  let cursor = 0;
  for (const a of ARCHETYPES) {
    for (let k = 0; k < a.count; k++) {
      const b = out[cursor % BATCHES];
      b[a.key] = (b[a.key] ?? 0) + 1;
      cursor++;
    }
  }
  return out;
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  const { service, target } = parsed.data;

  if (isMockMode()) {
    return NextResponse.json({ personas: mockPanel(service, target), mock: true });
  }

  try {
    let usage: Usage = { input: 0, cacheRead: 0, output: 0 };
    const batches = await pool(allocations(), BATCHES, (allocation, batchIndex) =>
      structured({
        schema: PanelBatchSchema,
        system: PANEL_GEN_SYSTEM,
        user: panelGenUser({ service, target, allocation, batchIndex }),
        effort: "low",
        onUsage: (u) => (usage = addUsage(usage, u)),
      }),
    );
    const personas: PanelPersona[] = batches
      .flatMap((b) => b.personas)
      .slice(0, PANEL_SIZE)
      .map((p, i) => ({
        ...p,
        id: `p${String(i + 1).padStart(3, "0")}`,
        monthlySpendKRW: Math.max(0, p.monthlySpendKRW),
      }));
    return NextResponse.json({ personas, usage, costUSD: estimateUSD(usage), model: MODEL });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 502 });
  }
}
