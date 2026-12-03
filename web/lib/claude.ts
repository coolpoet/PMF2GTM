import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

export function isMockMode(): boolean {
  if (process.env.PMF_MOCK === "1") return true;
  return !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN;
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

// 서버 측 refusal fallback: 정책상 거절되면 API가 같은 요청을 다른 모델로 재시도한다.
// 이 기능을 지원하지 않는 모델(CLAUDE_MODEL로 바꾼 경우)에서는 끈다.
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
  "claude-fable-5-1",
  "claude-fable-5-2",
]);
function fallbackParams() {
  return FALLBACK_MODELS.has(MODEL)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};
}

export class ClaudeError extends Error {}

/** 구조화 출력(JSON 스키마 강제)으로 한 번 호출한다. */
export async function structured<T extends z.ZodType>(opts: {
  schema: T;
  system: string;
  user: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<z.infer<T>> {
  const res = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
    output_config: {
      effort: opts.effort ?? "medium",
      format: betaZodOutputFormat(opts.schema),
    },
    ...fallbackParams(),
  });
  if (res.stop_reason === "refusal") {
    throw new ClaudeError("모델이 요청을 거절했습니다. 입력을 바꿔 다시 시도해 주세요.");
  }
  if (res.stop_reason === "max_tokens") {
    throw new ClaudeError("응답이 너무 길어 잘렸습니다. 다시 시도해 주세요.");
  }
  if (!res.parsed_output) {
    throw new ClaudeError("응답 형식을 해석하지 못했습니다. 다시 시도해 주세요.");
  }
  return res.parsed_output as z.infer<T>;
}

/** 페르소나 대화처럼 평문 응답이 필요한 다중 턴 호출. */
export async function chat(opts: {
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort?: "low" | "medium" | "high";
}): Promise<string> {
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: opts.system,
    messages: opts.messages,
    output_config: { effort: opts.effort ?? "low" },
    ...fallbackParams(),
  });
  if (res.stop_reason === "refusal") {
    throw new ClaudeError("모델이 응답을 거절했습니다. 질문을 바꿔 보세요.");
  }
  const text = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!text) throw new ClaudeError("빈 응답이 왔습니다. 다시 시도해 주세요.");
  return text;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ClaudeError) return err.message;
  if (err instanceof Anthropic.AuthenticationError)
    return "API 키가 올바르지 않습니다. ANTHROPIC_API_KEY 를 확인해 주세요.";
  if (err instanceof Anthropic.RateLimitError)
    return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
  if (err instanceof Anthropic.APIConnectionError)
    return "Claude API에 연결하지 못했습니다. 네트워크를 확인해 주세요.";
  if (err instanceof Anthropic.APIError) return `Claude API 오류: ${err.message}`;
  return "알 수 없는 오류가 발생했습니다.";
}
