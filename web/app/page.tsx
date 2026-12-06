"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChatTurn, Coaching, Persona, Report } from "@/lib/schemas";

type Step = "input" | "personas" | "interview" | "report";
type SimilarCase = Report["similarCases"][number] & {
  title?: string;
  url?: string;
  failure_cause?: string;
  lessons?: string;
};
type FullReport = Omit<Report, "similarCases"> & { similarCases: SimilarCase[] };
type Status = { mock: boolean; model: string; caseCount: number; usableCaseCount: number };

const STORAGE_KEY = "pmf2gtm-interview-v1";

const ISSUE_LABEL: Record<Coaching["issues"][number], string> = {
  leading: "유도 질문",
  future_hypothetical: "미래·가정 질문",
  pitching: "피칭",
  compliment_seeking: "칭찬 구하기",
  closed: "닫힌 질문",
  multiple_questions: "여러 질문",
};
const WTP_LABEL = { none: "없음", weak: "약함", moderate: "보통", strong: "강함" } as const;

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `요청 실패 (${res.status})`);
  return data as T;
}

export default function Home() {
  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<Step>("input");
  const [service, setService] = useState("");
  const [target, setTarget] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [transcript, setTranscript] = useState<ChatTurn[]>([]);
  const [report, setReport] = useState<FullReport | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => {});
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved) {
        setStep(saved.step ?? "input");
        setService(saved.service ?? "");
        setTarget(saved.target ?? "");
        setPersonas(saved.personas ?? []);
        setPersona(saved.persona ?? null);
        setTranscript(saved.transcript ?? []);
        setReport(saved.report ?? null);
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ step, service, target, personas, persona, transcript, report }),
      );
    } catch {}
  }, [hydrated, step, service, target, personas, persona, transcript, report]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript, loading]);

  async function generatePersonas() {
    setError("");
    setLoading(true);
    try {
      const data = await post<{ personas: Persona[] }>("/api/personas", { service, target, count: 4 });
      setPersonas(data.personas);
      setStep("personas");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function startInterview(p: Persona) {
    setPersona(p);
    setTranscript([]);
    setReport(null);
    setDraft("");
    setError("");
    setStep("interview");
  }

  async function ask() {
    if (!persona || !draft.trim() || loading) return;
    const question = draft.trim();
    setError("");
    setLoading(true);
    const history = transcript.map(({ role, text }) => ({ role, text }));
    setTranscript((t) => [...t, { role: "interviewer", text: question }]);
    setDraft("");
    try {
      const data = await post<{ coaching: Coaching; reply: string }>("/api/interview", {
        service,
        persona,
        history,
        question,
      });
      setTranscript((t) => {
        const next = [...t];
        next[next.length - 1] = { role: "interviewer", text: question, coaching: data.coaching };
        return [...next, { role: "persona", text: data.reply }];
      });
    } catch (e) {
      setTranscript((t) => t.slice(0, -1));
      setDraft(question);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function makeReport() {
    if (!persona) return;
    setError("");
    setLoading(true);
    try {
      const data = await post<{ report: FullReport }>("/api/report", { service, target, persona, transcript });
      setReport(data.report);
      setStep("report");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function resetAll() {
    setStep("input");
    setPersonas([]);
    setPersona(null);
    setTranscript([]);
    setReport(null);
    setError("");
  }

  const lastCoaching = [...transcript].reverse().find((t) => t.coaching)?.coaching;
  const questionCount = transcript.filter((t) => t.role === "interviewer").length;
  const steps: [Step, string][] = [
    ["input", "1. 서비스 입력"],
    ["personas", "2. 페르소나 선택"],
    ["interview", "3. 인터뷰 연습"],
    ["report", "4. 리포트·질문 내보내기"],
  ];
  const stepIdx = steps.findIndex(([s]) => s === step);

  return (
    <main className="container">
      <header className="top">
        <h1>AI 페르소나 고객 인터뷰 연습</h1>
        <span className="muted small">
          {status
            ? status.mock
              ? "데모 모드 (API 키 없음)"
              : `모델: ${status.model}`
            : ""}
          {status ? ` · 실패 사례 ${status.caseCount}건 연결됨` : ""}
        </span>
      </header>
      <nav className="tabs" aria-label="도구">
        <Link href="/" className="active" aria-current="page">1:1 인터뷰 연습</Link>
        <Link href="/survey">100명 가상 설문</Link>
      </nav>

      <div className="disclaimer" role="note">
        ⚠️ 여기서 만나는 고객은 <b>AI가 만든 가상 인물</b>입니다. 답변은 실제 시장의 목소리가 아니라{" "}
        <b>검증해야 할 가설</b>입니다. 이 연습은 실제 고객 인터뷰에서 좋은 질문을 하기 위한 준비 단계로만
        쓰세요.
      </div>

      <nav className="steps" aria-label="진행 단계">
        {steps.map(([s, label], i) => (
          <span key={s} className={`step ${i === stepIdx ? "active" : i < stepIdx ? "done" : ""}`}>
            {label}
          </span>
        ))}
      </nav>

      {error && <p className="error">{error}</p>}

      {step === "input" && (
        <section className="card stack">
          <div>
            <label htmlFor="service">어떤 서비스를 만들고 있나요?</label>
            <textarea
              id="service"
              rows={5}
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="예: 프리랜서 디자이너가 클라이언트별 작업 시간과 수정 요청을 자동으로 기록하고, 월말에 청구서를 만들어 주는 웹 서비스"
            />
          </div>
          <div>
            <label htmlFor="target">누구를 위한 서비스인가요?</label>
            <input
              id="target"
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="예: 클라이언트 3~10곳과 일하는 3년차 이상 프리랜서 디자이너"
            />
          </div>
          <div className="row">
            <button onClick={generatePersonas} disabled={loading || service.trim().length < 10 || target.trim().length < 2}>
              {loading && <span className="spinner" />}
              {loading ? "페르소나 만드는 중..." : "가상 고객 만들기"}
            </button>
            <span className="muted small">유사 분야 실패 사례를 참고해 3~5명을 만듭니다.</span>
          </div>
        </section>
      )}

      {step === "personas" && (
        <section className="stack">
          <p className="muted">
            인터뷰할 상대를 고르세요. 쉽게 &ldquo;좋네요&rdquo;라고 말하지만 돈은 안 내는 사람도 섞여 있습니다.
          </p>
          <div className="grid">
            {personas.map((p) => (
              <article key={p.id} className="card persona">
                <h3>
                  {p.name} <span className="muted small">{p.age}세 · {p.job}</span>
                </h3>
                <span className="tag">{p.archetype}</span>
                <dl>
                  <dt>하루 일과</dt>
                  <dd>{p.dailyRoutine}</dd>
                  <dt>지금 쓰는 방법</dt>
                  <dd>{p.currentAlternatives.join(", ")}</dd>
                  <dt>예산</dt>
                  <dd>{p.budget}</dd>
                  <dt>회의적인 이유</dt>
                  <dd>{p.skepticism}</dd>
                </dl>
                <button onClick={() => startInterview(p)}>이 사람과 인터뷰하기</button>
              </article>
            ))}
          </div>
          <div className="row">
            <button className="ghost" onClick={() => setStep("input")}>← 서비스 설명 고치기</button>
            <button className="ghost" onClick={generatePersonas} disabled={loading}>
              {loading && <span className="spinner" />}다시 만들기
            </button>
          </div>
        </section>
      )}

      {step === "interview" && persona && (
        <section className="interview">
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <strong>
                {persona.name} <span className="muted small">({persona.job}) · AI 가상 고객</span>
              </strong>
              <button className="ghost" onClick={() => setStep("personas")}>상대 바꾸기</button>
            </div>
            <div className="chat" aria-live="polite">
              {transcript.length === 0 && (
                <p className="muted small">
                  첫 질문을 해보세요. 예: &ldquo;요즘 하루 일과가 어떻게 되세요?&rdquo;
                </p>
              )}
              {transcript.map((t, i) => (
                <div key={i} className={`bubble ${t.role === "interviewer" ? "me" : "them"}`}>
                  <div className="who">{t.role === "interviewer" ? "나" : persona.name}</div>
                  {t.text}
                  {t.role === "persona" && <div className="ai-note">AI 응답 · 가설</div>}
                  {t.coaching && t.coaching.verdict !== "good" && (
                    <div className="flag">
                      ⚠️ {t.coaching.issues.map((x) => ISSUE_LABEL[x]).join(", ") || "개선 필요"}
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="bubble them">
                  <span className="spinner" />
                  답변 생각 중...
                </div>
              )}
              <div ref={chatEnd} />
            </div>
            <div className="composer">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    ask();
                  }
                }}
                placeholder="질문을 입력하고 Enter"
                aria-label="질문 입력"
              />
              <button onClick={ask} disabled={loading || !draft.trim()}>보내기</button>
            </div>
            <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
              <button className="secondary" onClick={makeReport} disabled={loading || questionCount < 1}>
                인터뷰 끝내고 리포트 보기
              </button>
            </div>
          </div>

          <aside className="stack">
            <div className="card">
              <strong>실시간 코칭</strong>
              <div style={{ marginTop: 8 }}>
                {lastCoaching ? (
                  <CoachingBox coaching={lastCoaching} onUse={(q) => setDraft(q)} />
                ) : (
                  <p className="muted small">질문을 보내면 The Mom Test 기준으로 바로 피드백합니다.</p>
                )}
              </div>
            </div>
            <div className="card small">
              <strong>좋은 질문의 기준</strong>
              <ul className="tips">
                <li>과거에 <b>실제로 한 일</b>을 묻기 (&ldquo;마지막으로 그랬던 게 언제예요?&rdquo;)</li>
                <li>지금 쓰는 방법과 거기에 쓰는 <b>돈·시간</b> 묻기</li>
                <li>&ldquo;쓰시겠어요?&rdquo;, &ldquo;얼마면 내시겠어요?&rdquo; 같은 미래형은 피하기</li>
                <li>내 아이디어 설명은 최대한 미루기</li>
              </ul>
            </div>
          </aside>
        </section>
      )}

      {step === "report" && report && persona && (
        <ReportView
          report={report}
          persona={persona}
          service={service}
          target={target}
          onBack={() => setStep("interview")}
          onAnother={() => setStep("personas")}
          onReset={resetAll}
        />
      )}
    </main>
  );
}

function CoachingBox({ coaching, onUse }: { coaching: Coaching; onUse: (q: string) => void }) {
  const icon = coaching.verdict === "good" ? "👍" : coaching.verdict === "warning" ? "🤔" : "⚠️";
  return (
    <div className={`coach ${coaching.verdict}`}>
      <div>
        {icon}{" "}
        {coaching.issues.length > 0
          ? coaching.issues.map((i) => (
              <span key={i} className="issue">{ISSUE_LABEL[i]}</span>
            ))
          : <span className="issue">좋은 질문</span>}
      </div>
      <div>{coaching.explanation}</div>
      {coaching.betterQuestion && (
        <div className="better">
          <b>이렇게 물어보세요:</b> {coaching.betterQuestion}
          <div>
            <button className="secondary" onClick={() => onUse(coaching.betterQuestion)}>입력창에 넣기</button>
          </div>
        </div>
      )}
    </div>
  );
}

function toMarkdown(report: FullReport, persona: Persona, service: string, target: string) {
  const lines = [
    "# 고객 인터뷰 질문 리스트",
    "",
    `- 서비스: ${service}`,
    `- 타깃: ${target}`,
    `- 연습 상대: ${persona.name} (${persona.job}, ${persona.archetype}) — AI 가상 고객`,
    "",
    "> 아래 내용은 AI 페르소나와의 연습에서 나온 가설입니다. 실제 고객 인터뷰로 확인하세요.",
    "",
    "## 실제 인터뷰에서 쓸 질문",
    ...report.questionList.map((q, i) => `${i + 1}. ${q.question}\n   - 목적: ${q.purpose}`),
    "",
    "## 확인해야 할 가정",
    ...report.unverifiedAssumptions.map((a) => `- [ ] ${a}`),
    "",
    "## 연습에서 드러난 문제 (가설)",
    ...report.confirmedPains.map((p) => `- ${p.pain} — 근거: ${p.evidence}`),
  ];
  if (report.similarCases.length) {
    lines.push("", "## 참고할 실패 사례");
    for (const c of report.similarCases) {
      lines.push(`- [${c.title ?? c.caseId}](${c.url ?? ""}) — ${c.why}`);
    }
  }
  return lines.join("\n") + "\n";
}

function ReportView({
  report,
  persona,
  service,
  target,
  onBack,
  onAnother,
  onReset,
}: {
  report: FullReport;
  persona: Persona;
  service: string;
  target: string;
  onBack: () => void;
  onAnother: () => void;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const md = toMarkdown(report, persona, service, target);

  function download() {
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `interview-questions-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  return (
    <section className="card report">
      <p className="muted small">
        {persona.name}님(AI 가상 고객)과의 연습 결과입니다. 모든 항목은 <b>실제 인터뷰에서 확인할 가설</b>입니다.
      </p>
      <section>
        <h2>요약</h2>
        <p>{report.summary}</p>
      </section>

      <section>
        <h2>과거 행동으로 뒷받침된 문제</h2>
        {report.confirmedPains.length ? (
          <ul>
            {report.confirmedPains.map((p, i) => (
              <li key={i}>
                <b>{p.pain}</b>
                <div className="muted small">근거: {p.evidence}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">과거 행동으로 확인된 문제가 아직 없습니다. 과거 경험을 묻는 질문을 더 해보세요.</p>
        )}
      </section>

      <section>
        <h2>
          결제 의사 신호 <span className={`meter ${report.willingnessToPay.level}`}>{WTP_LABEL[report.willingnessToPay.level]}</span>
        </h2>
        <ul>
          {report.willingnessToPay.signals.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      </section>

      <section>
        <h2>아직 검증되지 않은 가정</h2>
        <ul>
          {report.unverifiedAssumptions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </section>

      {report.redFlags.length > 0 && (
        <section>
          <h2>위험 신호</h2>
          <ul>
            {report.redFlags.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>비슷한 실패 사례</h2>
        {report.similarCases.length ? (
          <ul>
            {report.similarCases.map((c) => (
              <li key={c.caseId}>
                <a href={c.url} target="_blank" rel="noreferrer">{c.title ?? c.caseId}</a>
                <div className="small">{c.why}</div>
                {c.failure_cause && <div className="muted small">실패 원인: {c.failure_cause}</div>}
                {c.lessons && <div className="muted small">교훈: {c.lessons}</div>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">수집된 사례 중 뚜렷하게 비슷한 사례는 없었습니다.</p>
        )}
      </section>

      <section>
        <h2>인터뷰 실력 {report.interviewSkill.score}점</h2>
        <p>{report.interviewSkill.feedback}</p>
      </section>

      <section>
        <h2>실제 인터뷰용 질문 리스트</h2>
        <ol className="qlist">
          {report.questionList.map((q, i) => (
            <li key={i}>
              {q.question}
              <span className="purpose">{q.purpose}</span>
            </li>
          ))}
        </ol>
        <div className="row">
          <button onClick={download}>Markdown으로 내려받기</button>
          <button className="secondary" onClick={copy}>{copied ? "복사됨" : "복사하기"}</button>
        </div>
      </section>

      <section className="row">
        <button className="ghost" onClick={onBack}>← 인터뷰 이어하기</button>
        <button className="ghost" onClick={onAnother}>다른 페르소나와 인터뷰</button>
        <button className="ghost" onClick={onReset}>처음부터</button>
      </section>
    </section>
  );
}
