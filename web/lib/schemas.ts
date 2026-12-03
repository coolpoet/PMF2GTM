import { z } from "zod";

export const PersonaSchema = z.object({
  id: z.string().describe("짧은 영문 슬러그, 예: busy-freelancer"),
  name: z.string().describe("한국식 가명, 예: 김지은"),
  age: z.number().int(),
  job: z.string(),
  archetype: z
    .string()
    .describe("페르소나 유형 한 줄, 예: '가입은 하지만 결제는 안 하는 유형'"),
  dailyRoutine: z.string().describe("문제와 관련된 하루 일과 2~3문장"),
  currentAlternatives: z
    .array(z.string())
    .describe("지금 이 문제를 해결하려고 실제로 쓰는 방법/도구"),
  budget: z.string().describe("이 문제에 실제로 쓰는 돈/시간, 구체적으로"),
  skepticism: z.string().describe("이 서비스에 회의적인 이유"),
  hiddenTruth: z
    .string()
    .describe(
      "인터뷰어가 좋은 질문을 해야만 드러나는 사실 (문제의 실제 크기, 결제하지 않는 진짜 이유 등)",
    ),
  speakingStyle: z.string().describe("말투 특징"),
  relatedCaseIds: z
    .array(z.string())
    .describe("이 페르소나 설계에 참고한 실패 사례 id (없으면 빈 배열)"),
});
export type Persona = z.infer<typeof PersonaSchema>;

export const PersonasResponseSchema = z.object({
  personas: z.array(PersonaSchema),
});

export const CoachingSchema = z.object({
  verdict: z.enum(["good", "warning", "bad"]),
  issues: z
    .array(
      z.enum([
        "leading",
        "future_hypothetical",
        "pitching",
        "compliment_seeking",
        "closed",
        "multiple_questions",
      ]),
    )
    .describe("질문의 문제 유형 (없으면 빈 배열)"),
  explanation: z.string().describe("왜 좋은/나쁜 질문인지 1~2문장"),
  betterQuestion: z
    .string()
    .describe("과거 행동을 묻는 더 나은 질문. verdict가 good이면 빈 문자열"),
});
export type Coaching = z.infer<typeof CoachingSchema>;

export const ReportSchema = z.object({
  summary: z.string().describe("인터뷰 전체 요약 2~3문장"),
  confirmedPains: z
    .array(
      z.object({
        pain: z.string(),
        evidence: z.string().describe("페르소나가 말한 과거 행동 근거"),
      }),
    )
    .describe("과거 행동으로 뒷받침된 문제만"),
  willingnessToPay: z.object({
    level: z.enum(["none", "weak", "moderate", "strong"]),
    signals: z.array(z.string()),
  }),
  unverifiedAssumptions: z
    .array(z.string())
    .describe("아직 근거가 없는 가정, 실제 인터뷰에서 확인해야 할 것"),
  redFlags: z.array(z.string()).describe("실패 사례와 겹치는 위험 신호"),
  similarCases: z
    .array(
      z.object({
        caseId: z.string(),
        why: z.string().describe("이 서비스와 비슷한 점 한 문장"),
      }),
    )
    .describe("제공된 실패 사례 목록에서만 고를 것"),
  interviewSkill: z.object({
    score: z.number().int().describe("0~100"),
    feedback: z.string(),
  }),
  questionList: z
    .array(
      z.object({
        question: z.string(),
        purpose: z.string().describe("이 질문으로 확인하려는 것"),
      }),
    )
    .describe("실제 고객 인터뷰에 쓸 다듬어진 질문 8~12개"),
});
export type Report = z.infer<typeof ReportSchema>;

export type ChatTurn = {
  role: "interviewer" | "persona";
  text: string;
  coaching?: Coaching;
};

export type FailureCase = {
  id: string;
  title: string;
  url: string;
  company: string;
  domain: string;
  stage: string;
  hypothesis: string;
  failure_cause: string;
  failure_category: string;
  lessons: string;
  solo_relevance: string;
  confidence: string;
};
