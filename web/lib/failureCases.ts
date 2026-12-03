import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import type { FailureCase } from "./schemas";

const CASES_PATH =
  process.env.FAILURE_CASES_PATH ||
  path.join(process.cwd(), "..", "data", "failure-cases", "cases.csv");

/**
 * data/failure-cases/cases.csv 를 매 요청마다 읽는다.
 * (매일 수집 작업이 이 파일을 갱신하므로 캐시하지 않는다.)
 */
export async function loadFailureCases(): Promise<FailureCase[]> {
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ CASES_PATH, "utf-8");
    const rows = parse(raw, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
    }) as Record<string, string>[];
    return rows.map((r) => ({
      id: r.id ?? "",
      title: r.title ?? "",
      url: r.url ?? "",
      company: r.company ?? "",
      domain: r.domain ?? "",
      stage: r.stage ?? "",
      hypothesis: r.hypothesis ?? "",
      failure_cause: r.failure_cause ?? "",
      failure_category: r.failure_category ?? "",
      lessons: r.lessons ?? "",
      solo_relevance: r.solo_relevance ?? "",
      confidence: r.confidence ?? "",
    }));
  } catch (err) {
    console.warn(`[failure-cases] ${CASES_PATH} 를 읽지 못했습니다:`, err);
    return [];
  }
}

/** 원인이 적힌 사례만 프롬프트에 넣는다 (제목만 있는 사례는 근거가 약함). */
export function usableCases(cases: FailureCase[]): FailureCase[] {
  return cases.filter((c) => c.failure_cause.trim() || c.hypothesis.trim());
}

export function casesForPrompt(cases: FailureCase[]): string {
  return usableCases(cases)
    .map((c) =>
      [
        `id: ${c.id}`,
        `제목: ${c.title}`,
        c.domain && `분야: ${c.domain}`,
        c.stage && `단계: ${c.stage}`,
        c.hypothesis && `가설: ${c.hypothesis}`,
        c.failure_cause && `실패 원인: ${c.failure_cause}`,
        c.failure_category && `분류: ${c.failure_category}`,
        c.lessons && `교훈: ${c.lessons}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n---\n");
}

/** 키워드 겹침으로 고르는 단순 매칭 (데모 모드와 LLM 결과 보강용). */
export function keywordMatch(
  cases: FailureCase[],
  text: string,
  limit = 3,
): FailureCase[] {
  const tokens = new Set(
    text
      .toLowerCase()
      .split(/[^0-9a-z가-힣]+/)
      .filter((t) => t.length >= 2),
  );
  return usableCases(cases)
    .map((c) => {
      const hay = `${c.title} ${c.domain} ${c.hypothesis} ${c.failure_cause}`.toLowerCase();
      let score = 0;
      for (const t of tokens) if (hay.includes(t)) score++;
      if (c.solo_relevance === "high") score += 0.5;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.c);
}
