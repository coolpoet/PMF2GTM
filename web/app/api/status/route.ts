import { NextResponse } from "next/server";
import { MODEL, isMockMode } from "@/lib/claude";
import { loadFailureCases, usableCases } from "@/lib/failureCases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cases = await loadFailureCases();
  return NextResponse.json({
    mock: isMockMode(),
    model: MODEL,
    caseCount: cases.length,
    usableCaseCount: usableCases(cases).length,
  });
}
