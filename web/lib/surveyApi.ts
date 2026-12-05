import "server-only";
import { z } from "zod";
import { ARCHETYPE_KEYS, PAIN_FREQ } from "./survey";

/** 요청 본문 검증용 스키마 (서버 전용) */
export const QuestionBody = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(["scale", "choice", "price", "open"]),
  text: z.string().trim().min(2).max(300),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(6).optional(),
  scaleLabels: z.tuple([z.string().max(40), z.string().max(40)]).optional(),
  hypothetical: z.boolean().optional(),
});

export const PersonaBody = z.object({
  id: z.string().max(10),
  name: z.string().max(40),
  age: z.number().int(),
  job: z.string().max(200),
  archetype: z.enum(ARCHETYPE_KEYS),
  situation: z.string().max(400),
  currentAlternative: z.string().max(200),
  monthlySpendKRW: z.number().int().min(0),
  painFrequency: z.enum(PAIN_FREQ),
});

export const AnswerBody = z.object({
  personaId: z.string().max(10),
  questionId: z.string().max(40),
  value: z.union([z.number(), z.string().max(400), z.null()]),
  quote: z.string().max(600),
});

/** 동시에 최대 limit개씩 실행 */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
