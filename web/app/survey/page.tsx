"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ARCHETYPES,
  ARCHETYPE_LABEL,
  PRESET_QUESTIONS,
  computeStats,
  formatKRW,
  looksHypothetical,
  pct,
  representativeQuotes,
  segmentBreakdown,
  type PanelPersona,
  type QuestionType,
  type SurveyAnswer,
  type SurveyQuestion,
} from "@/lib/survey";

type Status = { mock: boolean; model: string; caseCount: number };
type Insights = {
  headline: string;
  hypotheses: { hypothesis: string; surveySignal: string; howToTest: string }[];
  biasWarnings: string[];
  openThemes: { questionId: string; themes: string[] }[];
  interviewQuestions: string[];
  similarCases: { caseId: string; why: string; title?: string; url?: string; failure_cause?: string }[];
};

const STORAGE_KEY = "pmf2gtm-survey-v1";
const INTERVIEW_KEY = "pmf2gtm-interview-v1";

const TYPE_LABEL: Record<QuestionType, string> = {
  scale: "1~5점",
  choice: "객관식",
  price: "월 금액",
  open: "주관식",
};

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

function usd(x: number | null | undefined) {
  if (x == null) return "";
  return x < 0.01 ? "1센트 미만" : `약 $${x.toFixed(2)}`;
}

export default function SurveyPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [service, setService] = useState("");
  const [target, setTarget] = useState("");
  const [personas, setPersonas] = useState<PanelPersona[]>([]);
  const [asked, setAsked] = useState<SurveyQuestion[]>([]);
  const [answers, setAnswers] = useState<SurveyAnswer[]>([]);
  const [selected, setSelected] = useState<string[]>(PRESET_QUESTIONS.map((q) => q.id));
  const [custom, setCustom] = useState<SurveyQuestion[]>([]);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [spent, setSpent] = useState(0);
  const [loading, setLoading] = useState<"" | "panel" | "ask" | "insights">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => {});
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved) {
        setService(saved.service ?? "");
        setTarget(saved.target ?? "");
        setPersonas(saved.personas ?? []);
        setAsked(saved.asked ?? []);
        setAnswers(saved.answers ?? []);
        setCustom(saved.custom ?? []);
        setSelected(saved.selected ?? PRESET_QUESTIONS.map((q) => q.id));
        setInsights(saved.insights ?? null);
        setSpent(saved.spent ?? 0);
      } else {
        // 인터뷰 연습에서 적어 둔 서비스 설명을 이어받는다.
        const iv = JSON.parse(localStorage.getItem(INTERVIEW_KEY) ?? "null");
        if (iv) {
          setService(iv.service ?? "");
          setTarget(iv.target ?? "");
        }
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ service, target, personas, asked, answers, custom, selected, insights, spent }),
      );
    } catch {}
  }, [hydrated, service, target, personas, asked, answers, custom, selected, insights, spent]);

  const askedIds = new Set(asked.map((q) => q.id));
  const pending = [...PRESET_QUESTIONS, ...custom].filter((q) => selected.includes(q.id) && !askedIds.has(q.id));

  async function makePanel() {
    setError("");
    setNotice("");
    setLoading("panel");
    try {
      const data = await post<{ personas: PanelPersona[]; costUSD?: number | null }>("/api/survey/panel", {
        service,
        target,
      });
      setPersonas(data.personas);
      setAsked([]);
      setAnswers([]);
      setInsights(null);
      setSpent((s) => s + (data.costUSD ?? 0));
      if (data.costUSD != null) setNotice(`가상 고객 ${data.personas.length}명을 만들었어요 (API 비용 ${usd(data.costUSD)}).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading("");
    }
  }

  async function askPanel() {
    if (!pending.length) return;
    setError("");
    setNotice("");
    setLoading("ask");
    try {
      const data = await post<{ answers: SurveyAnswer[]; missing: number; costUSD?: number | null }>(
        "/api/survey/ask",
        { service, target, personas, questions: pending },
      );
      setAsked((a) => [...a, ...pending]);
      setAnswers((a) => [...a, ...data.answers]);
      setInsights(null);
      setSpent((s) => s + (data.costUSD ?? 0));
      const parts = [`질문 ${pending.length}개에 대한 응답 ${data.answers.length}개를 받았어요`];
      if (data.missing > 0) parts.push(`${data.missing}개는 응답이 빠졌어요`);
      if (data.costUSD != null) parts.push(`API 비용 ${usd(data.costUSD)}`);
      setNotice(parts.join(" · ") + ".");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading("");
    }
  }

  async function makeInsights() {
    setError("");
    setLoading("insights");
    try {
      const data = await post<{ insights: Insights; costUSD?: number | null }>("/api/survey/insights", {
        service,
        target,
        personas,
        questions: asked,
        answers,
      });
      setInsights(data.insights);
      setSpent((s) => s + (data.costUSD ?? 0));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading("");
    }
  }

  function removeAsked(id: string) {
    setAsked((a) => a.filter((q) => q.id !== id));
    setAnswers((a) => a.filter((x) => x.questionId !== id));
    setInsights(null);
  }

  function resetAll() {
    setPersonas([]);
    setAsked([]);
    setAnswers([]);
    setInsights(null);
    setNotice("");
    setError("");
  }

  return (
    <main className="container">
      <header className="top">
        <h1>예비고객 100명 가상 설문</h1>
        <span className="muted small">
          {status ? (status.mock ? "데모 모드 (API 키 없음)" : `모델: ${status.model}`) : ""}
          {spent > 0 ? ` · 이번 작업 누적 비용 ${usd(spent)}` : ""}
        </span>
      </header>
      <nav className="tabs" aria-label="도구">
        <Link href="/">1:1 인터뷰 연습</Link>
        <Link href="/survey" className="active" aria-current="page">100명 가상 설문</Link>
      </nav>

      <div className="disclaimer" role="note">
        ⚠️ 응답자 100명은 모두 <b>AI가 만든 가상 인물</b>입니다. AI 응답은 실제 사람보다 <b>긍정적</b>이고,
        특히 &ldquo;쓰겠다&rdquo;, &ldquo;얼마 내겠다&rdquo; 같은 답은 <b>지불 의사를 크게 부풀립니다</b>. 이 결과는
        검증이 아니라 <b>실제 인터뷰에서 확인할 가설과 질문</b>을 고르는 용도로만 쓰세요. 수집된 실패 사례에서 가장 흔한
        패턴이 바로 실제 고객의 행동이 아닌 신호를 검증으로 착각한 경우입니다.
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      {/* 1. 서비스 */}
      <section className="card stack">
        <h2 className="h2">1. 서비스와 타깃 고객</h2>
        <div>
          <label htmlFor="service">어떤 서비스를 만들고 있나요?</label>
          <textarea
            id="service"
            rows={4}
            value={service}
            onChange={(e) => setService(e.target.value)}
            placeholder="예: 프리랜서 디자이너가 클라이언트별 작업 시간과 수정 요청을 자동으로 기록하고, 월말에 청구서를 만들어 주는 웹 서비스"
            disabled={personas.length > 0}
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
            disabled={personas.length > 0}
          />
        </div>
        <div className="row">
          {personas.length === 0 ? (
            <>
              <button
                onClick={makePanel}
                disabled={!!loading || service.trim().length < 10 || target.trim().length < 2}
              >
                {loading === "panel" && <span className="spinner" />}
                {loading === "panel" ? "가상 고객 100명 만드는 중... (1분 안팎)" : "가상 고객 100명 만들기"}
              </button>
              <span className="muted small">유형 비율을 현실에 가깝게 고정해서 만듭니다 (열성 사용자는 8명뿐).</span>
            </>
          ) : (
            <button className="ghost" onClick={resetAll} disabled={!!loading}>
              서비스 설명 바꾸고 새 패널 만들기
            </button>
          )}
        </div>
      </section>

      {personas.length > 0 && <PanelView personas={personas} />}

      {/* 3. 질문 */}
      {personas.length > 0 && (
        <section className="card stack">
          <h2 className="h2">3. 100명에게 물어볼 질문</h2>
          <QuestionPicker
            presets={PRESET_QUESTIONS}
            custom={custom}
            selected={selected}
            askedIds={askedIds}
            onToggle={(id) =>
              setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
            }
            onAdd={(q) => {
              setCustom((c) => [...c, q]);
              setSelected((s) => [...s, q.id]);
            }}
            onRemoveCustom={(id) => {
              setCustom((c) => c.filter((q) => q.id !== id));
              setSelected((s) => s.filter((x) => x !== id));
            }}
          />
          <div className="row">
            <button onClick={askPanel} disabled={!!loading || pending.length === 0 || pending.length > 8}>
              {loading === "ask" && <span className="spinner" />}
              {loading === "ask"
                ? "100명이 답하는 중... (1~2분)"
                : pending.length
                  ? `새 질문 ${pending.length}개를 100명에게 물어보기`
                  : "물어볼 새 질문을 고르세요"}
            </button>
            {pending.length > 8 && <span className="error small">한 번에 8개까지만 물어볼 수 있어요.</span>}
            <span className="muted small">이미 물어본 질문은 다시 묻지 않고, 같은 100명에게 새 질문만 묻습니다.</span>
          </div>
        </section>
      )}

      {/* 4. 결과 */}
      {asked.length > 0 && (
        <section className="stack">
          <h2 className="h2" style={{ marginTop: 24 }}>4. 응답 결과</h2>
          {asked.map((q) => (
            <QuestionResult key={q.id} q={q} answers={answers} personas={personas} onRemove={() => removeAsked(q.id)} />
          ))}

          <section className="card stack">
            <h2 className="h2">5. 실제 인터뷰에서 확인할 가설</h2>
            {!insights && (
              <div className="row">
                <button onClick={makeInsights} disabled={!!loading}>
                  {loading === "insights" && <span className="spinner" />}
                  {loading === "insights" ? "정리하는 중..." : "결과를 가설과 인터뷰 질문으로 정리하기"}
                </button>
                <span className="muted small">실패 사례 {status?.caseCount ?? 0}건과도 비교합니다.</span>
              </div>
            )}
            {insights && (
              <InsightsView
                insights={insights}
                asked={asked}
                service={service}
                target={target}
                answers={answers}
                personas={personas}
                onRedo={makeInsights}
                loading={loading === "insights"}
              />
            )}
          </section>
        </section>
      )}
    </main>
  );
}

/* ---------------- 패널 ---------------- */

function PanelView({ personas }: { personas: PanelPersona[] }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const paying = personas.filter((p) => p.monthlySpendKRW > 0).length;
  const daily = personas.filter((p) => p.painFrequency === "매일" || p.painFrequency === "주 몇 번").length;
  const shown = filter ? personas.filter((p) => p.archetype === filter) : personas;

  return (
    <section className="card stack">
      <h2 className="h2">2. 가상 패널 {personas.length}명</h2>
      <div className="kpis">
        <div className="kpi">
          <div className="kpi-v">{paying}명</div>
          <div className="kpi-l">이 문제에 지금 돈을 쓰는 사람</div>
        </div>
        <div className="kpi">
          <div className="kpi-v">{daily}명</div>
          <div className="kpi-l">주 1회 이상 문제를 겪는 사람</div>
        </div>
      </div>
      <div>
        <div className="muted small" style={{ marginBottom: 6 }}>유형 구성 (눌러서 그 유형만 보기)</div>
        <div className="chips">
          {ARCHETYPES.map((a) => {
            const n = personas.filter((p) => p.archetype === a.key).length;
            return (
              <button
                key={a.key}
                className={`chip ${filter === a.key ? "on" : ""}`}
                onClick={() => {
                  setFilter(filter === a.key ? "" : a.key);
                  setOpen(true);
                }}
                title={a.desc}
              >
                {a.label} <b>{n}</b>
              </button>
            );
          })}
        </div>
      </div>
      <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>
          {filter ? `${ARCHETYPE_LABEL[filter]} ${shown.length}명 보기` : `${personas.length}명 전체 보기`}
        </summary>
        <div className="table-wrap">
          <table className="ptable">
            <thead>
              <tr>
                <th>이름</th>
                <th>직업·상황</th>
                <th>유형</th>
                <th>지금 쓰는 방법</th>
                <th>월 지출</th>
                <th>빈도</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.name}
                    <div className="muted small">{p.age}세</div>
                  </td>
                  <td>
                    {p.job}
                    <div className="muted small">{p.situation}</div>
                  </td>
                  <td className="small">{ARCHETYPE_LABEL[p.archetype]}</td>
                  <td className="small">{p.currentAlternative}</td>
                  <td className="small">{formatKRW(p.monthlySpendKRW)}</td>
                  <td className="small">{p.painFrequency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/* ---------------- 질문 선택 ---------------- */

function QuestionPicker({
  presets,
  custom,
  selected,
  askedIds,
  onToggle,
  onAdd,
  onRemoveCustom,
}: {
  presets: SurveyQuestion[];
  custom: SurveyQuestion[];
  selected: string[];
  askedIds: Set<string>;
  onToggle: (id: string) => void;
  onAdd: (q: SurveyQuestion) => void;
  onRemoveCustom: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [type, setType] = useState<QuestionType>("scale");
  const [options, setOptions] = useState("");
  const opts = options
    .split(/\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
  const canAdd = text.trim().length >= 4 && (type !== "choice" || (opts.length >= 2 && opts.length <= 6));

  function add() {
    if (!canAdd) return;
    onAdd({
      id: `c${Date.now().toString(36)}`,
      type,
      text: text.trim(),
      options: type === "choice" ? opts : undefined,
      scaleLabels: type === "scale" ? ["전혀 아니다", "매우 그렇다"] : undefined,
      hypothetical: type === "price" || looksHypothetical(text),
    });
    setText("");
    setOptions("");
  }

  const row = (q: SurveyQuestion, removable: boolean) => {
    const done = askedIds.has(q.id);
    return (
      <li key={q.id} className="qrow">
        <label className="check">
          <input
            type="checkbox"
            checked={done || selected.includes(q.id)}
            disabled={done}
            onChange={() => onToggle(q.id)}
          />
          <span>
            {q.text}{" "}
            <span className="badge">{TYPE_LABEL[q.type]}</span>
            {q.hypothetical && (
              <span className="badge warn" title="미래·가정형 질문은 실제보다 긍정적으로 나옵니다">
                미래·가정형: 부풀려짐
              </span>
            )}
            {done && <span className="badge done">물어봄</span>}
          </span>
        </label>
        {removable && !done && (
          <button className="link" onClick={() => onRemoveCustom(q.id)} aria-label="질문 삭제">
            삭제
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="stack">
      <ul className="qpick">
        {presets.map((q) => row(q, false))}
        {custom.map((q) => row(q, true))}
      </ul>
      <div className="addq">
        <label htmlFor="qtext">직접 질문 추가</label>
        <div className="row" style={{ alignItems: "stretch" }}>
          <input
            id="qtext"
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="예: 지금 이 문제에 한 달에 몇 시간 정도 쓰세요?"
            style={{ flex: 1, minWidth: 240 }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
            }}
          />
          <select value={type} onChange={(e) => setType(e.target.value as QuestionType)} aria-label="질문 유형">
            <option value="scale">1~5점</option>
            <option value="choice">객관식</option>
            <option value="price">월 금액</option>
            <option value="open">주관식</option>
          </select>
          <button className="secondary" onClick={add} disabled={!canAdd}>
            추가
          </button>
        </div>
        {type === "choice" && (
          <input
            type="text"
            value={options}
            onChange={(e) => setOptions(e.target.value)}
            placeholder="보기를 쉼표로 구분 (2~6개). 예: 매일, 주 몇 번, 월 몇 번, 거의 없음"
            style={{ marginTop: 8 }}
          />
        )}
        {text && looksHypothetical(text) && (
          <p className="hint">
            💡 미래·가정형 질문으로 보여요. 가상 응답은 이런 질문에서 특히 긍정적으로 나옵니다. &ldquo;지금 어떻게 하고
            있는지&rdquo;, &ldquo;실제로 얼마를 쓰고 있는지&rdquo;를 묻는 질문이 더 쓸모 있어요.
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------------- 결과 ---------------- */

function Bars({ rows, total }: { rows: { label: string; count: number; tone?: string }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <div className="bar-label">{r.label}</div>
          <div className="bar-track">
            <div className={`bar-fill ${r.tone ?? ""}`} style={{ width: `${(r.count / max) * 100}%` }} />
          </div>
          <div className="bar-val">
            {r.count}명 <span className="muted">({total ? Math.round((r.count / total) * 100) : 0}%)</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function QuestionResult({
  q,
  answers,
  personas,
  onRemove,
}: {
  q: SurveyQuestion;
  answers: SurveyAnswer[];
  personas: PanelPersona[];
  onRemove: () => void;
}) {
  const stats = useMemo(() => computeStats(q, answers, personas), [q, answers, personas]);
  const segs = useMemo(() => segmentBreakdown(q, answers, personas), [q, answers, personas]);
  const quotes = useMemo(
    () => representativeQuotes(q, answers, personas, q.type === "open" ? 8 : 4),
    [q, answers, personas],
  );

  return (
    <article className="card qresult">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <h3>
          {q.text} <span className="badge">{TYPE_LABEL[q.type]}</span>
          {q.hypothetical && <span className="badge warn">미래·가정형: 부풀려짐</span>}
        </h3>
        <button className="link" onClick={onRemove}>결과 지우기</button>
      </div>

      {stats.type === "scale" && (
        <>
          <p className="headline">
            평균 <b>{stats.mean.toFixed(1)}점</b> · 4~5점 {pct(stats.top2)} ·{" "}
            <span title="AI 응답의 긍정 편향을 감안해 가장 강한 응답만 센 값">
              5점만 세면 <b>{pct(stats.top1)}</b>
            </span>
          </p>
          <Bars
            total={stats.n}
            rows={[5, 4, 3, 2, 1].map((k) => ({
              label: `${k}점${k === 5 ? ` ${q.scaleLabels?.[1] ?? ""}` : k === 1 ? ` ${q.scaleLabels?.[0] ?? ""}` : ""}`,
              count: stats.counts[k - 1],
              tone: k >= 4 ? "pos" : k === 3 ? "mid" : "neg",
            }))}
          />
          {q.hypothetical && (
            <p className="caveat">
              실제 설문에서도 &ldquo;바꿀 것 같다&rdquo;고 답한 사람 중 실제로 바꾸는 사람은 일부뿐입니다. 가상 응답은 그보다 더
              긍정적이니, 4~5점 비율보다는 5점 비율과 아래 유형별 차이를 보세요.
            </p>
          )}
        </>
      )}

      {stats.type === "price" && (
        <>
          <div className="compare">
            <div className="kpi">
              <div className="kpi-v">{formatKRW(stats.median)}</div>
              <div className="kpi-l">
                말한 금액 중앙값 (가상 응답)
                {stats.paidMedian > 0 && <> · 0원 제외 시 {formatKRW(stats.paidMedian)}</>}
              </div>
            </div>
            <div className="kpi solid">
              <div className="kpi-v">{formatKRW(stats.actualMedian)}</div>
              <div className="kpi-l">같은 사람들이 지금 실제로 쓰는 돈 중앙값</div>
            </div>
            <div className="kpi solid">
              <div className="kpi-v">{pct(stats.actualPayingShare)}</div>
              <div className="kpi-l">지금 이 문제에 돈을 쓰는 사람</div>
            </div>
          </div>
          <Bars
            total={stats.n}
            rows={stats.buckets.map((b) => ({ label: b.label, count: b.count, tone: b.label === "0원" ? "neg" : "pos" }))}
          />
          <p className="caveat">
            지금 0원을 쓰는 사람 중 <b>{pct(stats.zeroSpendButStatedPaid)}</b>가 유료 금액을 말했습니다. 말한 금액은 상한선일 뿐이고,
            실제 결제는 대개 지금 쓰는 돈 근처에서 결정됩니다. 가격 가설은 &ldquo;지금 실제로 쓰는 돈&rdquo;을 기준으로 세우고,
            사전 결제나 유료 베타 신청 같은 행동으로 확인하세요.
          </p>
        </>
      )}

      {stats.type === "choice" && (
        <Bars
          total={stats.n}
          rows={stats.counts.map((c, i) => ({ label: c.option, count: c.count, tone: i === 0 ? "pos" : i === stats.counts.length - 1 ? "neg" : "mid" }))}
        />
      )}

      {stats.type === "open" && <p className="muted small">응답 {stats.n}개 중 유형별로 고른 대표 의견입니다.</p>}

      {quotes.length > 0 && (
        <div className="quotes">
          <div className="muted small">대표 의견 (응답 구간·유형별로 고름)</div>
          {quotes.map(({ answer, persona, bucket }) => (
            <blockquote key={answer.personaId}>
              &ldquo;{answer.quote}&rdquo;
              <footer>
                {persona ? `${persona.name}, ${persona.age}세 · ${persona.job}` : answer.personaId} ·{" "}
                <span className="badge">{ARCHETYPE_LABEL[persona?.archetype ?? ""] ?? bucket}</span>
                {q.type !== "open" && <span className="badge">{q.type === "price" ? formatKRW(Number(answer.value)) : q.type === "scale" ? `${answer.value}점` : String(answer.value)}</span>}
              </footer>
            </blockquote>
          ))}
        </div>
      )}

      {segs.length > 0 && (
        <details>
          <summary>유형별로 보기</summary>
          <table className="seg">
            <thead>
              <tr>
                <th>유형</th>
                <th>인원</th>
                <th>{q.type === "scale" ? "평균" : q.type === "price" ? "말한 금액 중앙값" : `"${q.options?.[0]}" 비율`}</th>
              </tr>
            </thead>
            <tbody>
              {segs.map((r) => (
                <tr key={r.archetype}>
                  <td>{r.label}</td>
                  <td>{r.n}</td>
                  <td>{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </article>
  );
}

/* ---------------- 가설 정리 ---------------- */

function toMarkdown(
  insights: Insights,
  asked: SurveyQuestion[],
  service: string,
  target: string,
  answers: SurveyAnswer[],
  personas: PanelPersona[],
) {
  const lines = [
    "# 가상 설문 결과: 실제 인터뷰에서 확인할 가설",
    "",
    `- 서비스: ${service}`,
    `- 타깃: ${target}`,
    `- 응답자: AI 가상 인물 ${personas.length}명`,
    "",
    "> 이 결과는 검증이 아닙니다. AI 응답은 실제보다 긍정적이고 지불 의사를 부풀립니다. 아래 가설을 실제 고객의 행동으로 확인하세요.",
    "",
    `## 요약`,
    insights.headline,
    "",
    "## 질문별 결과 (가상)",
  ];
  for (const q of asked) {
    const s = computeStats(q, answers, personas);
    let r = "";
    if (s.type === "scale") r = `평균 ${s.mean.toFixed(1)}점, 4~5점 ${pct(s.top2)}, 5점 ${pct(s.top1)}`;
    else if (s.type === "price")
      r = `말한 금액 중앙값 ${formatKRW(s.median)} / 지금 실제 지출 중앙값 ${formatKRW(s.actualMedian)} / 지금 돈 쓰는 사람 ${pct(s.actualPayingShare)}`;
    else if (s.type === "choice") r = s.counts.map((c) => `${c.option} ${c.count}명`).join(", ");
    else r = `주관식 응답 ${s.n}개`;
    lines.push(`- ${q.text}${q.hypothetical ? " (미래·가정형)" : ""}: ${r}`);
  }
  lines.push("", "## 가설과 확인 방법");
  insights.hypotheses.forEach((h, i) => {
    lines.push(`${i + 1}. **${h.hypothesis}**`, `   - 가상 설문 신호: ${h.surveySignal}`, `   - 확인 방법: ${h.howToTest}`);
  });
  lines.push("", "## 믿으면 안 되는 지점", ...insights.biasWarnings.map((w) => `- ${w}`));
  lines.push("", "## 실제 인터뷰 질문", ...insights.interviewQuestions.map((q, i) => `${i + 1}. ${q}`));
  if (insights.similarCases.length) {
    lines.push("", "## 참고할 실패 사례");
    for (const c of insights.similarCases) lines.push(`- [${c.title ?? c.caseId}](${c.url ?? ""}) — ${c.why}`);
  }
  return lines.join("\n") + "\n";
}

function InsightsView({
  insights,
  asked,
  service,
  target,
  answers,
  personas,
  onRedo,
  loading,
}: {
  insights: Insights;
  asked: SurveyQuestion[];
  service: string;
  target: string;
  answers: SurveyAnswer[];
  personas: PanelPersona[];
  onRedo: () => void;
  loading: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const md = toMarkdown(insights, asked, service, target, answers, personas);
  const qText = new Map(asked.map((q) => [q.id, q.text]));

  function download() {
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `synthetic-survey-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="report stack">
      <p className="headline">{insights.headline}</p>

      <section>
        <h3>가설과 실제로 확인하는 방법</h3>
        <ol>
          {insights.hypotheses.map((h, i) => (
            <li key={i} className="hyp">
              <b>{h.hypothesis}</b>
              <div className="small">가상 설문 신호: {h.surveySignal}</div>
              <div className="small test">확인 방법: {h.howToTest}</div>
            </li>
          ))}
        </ol>
      </section>

      <section className="warnbox">
        <h3>이 결과를 믿으면 안 되는 지점</h3>
        <ul>
          {insights.biasWarnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      </section>

      {insights.openThemes.length > 0 && (
        <section>
          <h3>주관식 응답 주제</h3>
          {insights.openThemes.map((t) => (
            <div key={t.questionId}>
              <div className="muted small">{qText.get(t.questionId) ?? t.questionId}</div>
              <ul>
                {t.themes.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section>
        <h3>실제 인터뷰에서 쓸 질문</h3>
        <ol className="qlist">
          {insights.interviewQuestions.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
        <p className="muted small">
          <Link href="/">1:1 인터뷰 연습</Link>에서 이 질문들을 먼저 연습해 볼 수 있어요.
        </p>
      </section>

      {insights.similarCases.length > 0 && (
        <section>
          <h3>비슷한 실패 사례</h3>
          <ul>
            {insights.similarCases.map((c) => (
              <li key={c.caseId}>
                <a href={c.url} target="_blank" rel="noreferrer">{c.title ?? c.caseId}</a>
                <div className="small">{c.why}</div>
                {c.failure_cause && <div className="muted small">실패 원인: {c.failure_cause}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row">
        <button onClick={download}>Markdown으로 내려받기</button>
        <button
          className="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(md);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {}
          }}
        >
          {copied ? "복사됨" : "복사하기"}
        </button>
        <button className="ghost" onClick={onRedo} disabled={loading}>
          {loading && <span className="spinner" />}다시 정리하기
        </button>
      </div>
    </div>
  );
}
