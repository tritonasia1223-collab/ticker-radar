import { useEffect, useRef, useState, type PointerEvent } from "react";
import { MessageCircle, Minus, Plus, Send, Square } from "lucide-react";
import FiscusModel, { type FiscusMood } from "./FiscusModel";
import "./companion.css";

type Source = { resource: string | null; path: string[] | null; title: string; section: string; excerpt: string; href: string; editable: boolean };
type Proposal = { id: string; resource: string; path: string[]; title: string; section: string; href: string; version: number; before: string; after: string; find: string; replace: string };
type WholeProposal = { id: string; resource: string; version: number; title: string; section: string; href: string; rationale: string; changes: Array<{ path: string[]; before: string; after: string }> };
type Job = { id: string; kind: "ui" | "editorial"; prompt: string; page: string; status: "queued" | "running" | "review" | "failed" | "deployed"; createdAt: number; updatedAt: number; summary?: string; branch?: string; commit?: string; pullRequestUrl?: string; error?: string };
type Message = { id: number; role: "user" | "assistant"; content: string; sources?: Source[]; proposal?: Proposal; wholeProposal?: WholeProposal; job?: Job; applied?: boolean; applyError?: string; backupId?: string };
type Position = { x: number; y: number };
const prompts = ["앱 전체에서 브레턴우즈 관련 글 찾아줘", "오일쇼크 사건 글 전체를 다듬어줘", "이 화면의 UI를 바꾸고 싶어"];

export default function Companion() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [applyingId, setApplyingId] = useState<number | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [position, setPosition] = useState<Position | null>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const pending = useRef<{ controller: AbortController; before: Message[]; content: string } | null>(null);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout>>();
  const sequence = useRef(0);
  const clamp = (p: Position): Position => ({ x: Math.max(12, Math.min(p.x, window.innerWidth - 156)), y: Math.max(12, Math.min(p.y, window.innerHeight - 172)) });

  useEffect(() => {
    const resize = () => { setViewport({ width: window.innerWidth, height: window.innerHeight }); setPosition(p => p ? clamp(p) : p); };
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); pending.current?.controller.abort(); clearTimeout(celebrationTimer.current); };
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { if (open && (messages.length > 0 || busy || error)) bottom.current?.scrollIntoView({ block: "nearest" }); }, [messages, busy, open, error]);
  useEffect(() => {
    const active = messages.filter(message => message.job && ["queued", "running"].includes(message.job.status));
    if (!active.length) return;
    const timer = window.setInterval(() => {
      for (const message of active) void fetch(`/api/companion/jobs/${message.job!.id}`, { cache: "no-store" })
        .then(response => response.ok ? response.json() : null)
        .then((data: { job?: Job } | null) => { if (data?.job) setMessages(current => current.map(item => item.id === message.id ? { ...item, job: data.job } : item)); })
        .catch(() => {});
    }, 12000);
    return () => window.clearInterval(timer);
  }, [messages]);

  function close() { setOpen(false); launcher.current?.focus(); }
  function cancel() {
    sequence.current++;
    if (pending.current) {
      pending.current.controller.abort();
      setMessages(pending.current.before);
      setDraft(pending.current.content);
      pending.current = null;
    }
    setBusy(false);
    clearTimeout(celebrationTimer.current); setCelebrating(false);
  }
  function fresh() { cancel(); setMessages([]); setDraft(""); setError(""); input.current?.focus(); }
  async function send(text = draft) {
    const content = text.trim();
    if (!content || busy || applyingId !== null) return;
    const before = messages;
    const next: Message[] = [...before, { id: Date.now(), role: "user", content }];
    setMessages(next); setDraft(""); setError(""); setBusy(true);
    clearTimeout(celebrationTimer.current); setCelebrating(false);
    const ticket = ++sequence.current;
    const controller = new AbortController();
    pending.current = { controller, before, content };
    try {
      const context = next.slice(-20).map(({ role, content }) => ({ role, content }));
      let chars = 0;
      const transcript: typeof context = [];
      for (let i = context.length - 1; i >= 0; i--) {
        if (chars + context[i].content.length > 12000) break;
        transcript.unshift(context[i]); chars += context[i].content.length;
      }
      const response = await fetch("/api/companion/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ messages: transcript, page: window.location.hash.slice(1).split("?")[0] || "/" }),
      });
      const data = await response.json() as { reply?: string; error?: string; sources?: Source[]; proposal?: Proposal; job?: Job };
      if (!response.ok || !data.reply?.trim()) throw new Error(data.error || "GPT 답변을 받지 못했습니다.");
      if (sequence.current !== ticket) return;
      setMessages([...next, { id: Date.now() + 1, role: "assistant", content: data.reply, sources: data.sources, proposal: data.proposal, job: data.job }]);
      setCelebrating(true); celebrationTimer.current = setTimeout(() => setCelebrating(false), 3000);
    } catch (cause) {
      if (sequence.current !== ticket) return;
      setMessages(before); setDraft(content);
      setError(cause instanceof Error ? cause.message : "GPT 연결에 실패했습니다.");
    } finally {
      if (sequence.current === ticket) { pending.current = null; setBusy(false); }
    }
  }
  async function applyProposal(message: Message) {
    if (!message.proposal || message.applied || applyingId !== null || busy) return;
    setApplyingId(message.id);
    setMessages(current => current.map(item => item.id === message.id ? { ...item, applyError: "" } : item));
    try {
      const { id, resource, path, version, before, after, find, replace } = message.proposal;
      const response = await fetch("/api/companion/apply", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, resource, path, version, before, after, find, replace }),
      });
      const result = await response.json() as { backupId?: string; error?: string };
      if (!response.ok || !result.backupId) throw new Error(result.error || "저장 결과를 확인하지 못했습니다.");
      setMessages(current => [...current.map(item => item.id === message.id ? { ...item, applied: true, applyError: "" } : item),
        { id: Date.now(), role: "assistant", content: "수정을 저장했어요. 수정 전 자료도 백업했습니다.", backupId: result.backupId }]);
      window.dispatchEvent(new Event("focus"));
    } catch (cause) {
      setMessages(current => current.map(item => item.id === message.id ? { ...item, applyError: cause instanceof Error ? cause.message : "수정에 실패했습니다." } : item));
    } finally { setApplyingId(null); }
  }
  async function draftWhole(source: Source) {
    if (!source.resource || busy || applyingId !== null) return;
    const instruction = [...messages].reverse().find(message => message.role === "user")?.content || "이 글 전체의 흐름과 표현을 다듬어줘. 사실과 수치는 유지해줘.";
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/companion/draft-whole", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: source.resource, instruction }),
      });
      const result = await response.json() as { proposal?: WholeProposal; error?: string };
      if (!response.ok || !result.proposal) throw new Error(result.error || "글 전체 수정안을 만들지 못했습니다.");
      setMessages(current => [...current, { id: Date.now(), role: "assistant", content: `${result.proposal!.title} 글 전체의 수정안을 만들었어요. 변경 내용을 살펴본 뒤 적용해 주세요.`, wholeProposal: result.proposal }]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "글 수정안을 만들지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function queueEditorial(source: Source) {
    if (!source.resource?.startsWith("weekly:") || busy) return;
    const instruction = [...messages].reverse().find(message => message.role === "user")?.content || `${source.title} 글 전체를 이전 문체와 피드백을 참고해 다듬어줘`;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/companion/jobs", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "editorial", prompt: `${source.title}: ${instruction}`, page: "/liquidity-read" }),
      });
      const result = await response.json() as { job?: Job; error?: string };
      if (!response.ok || !result.job) throw new Error(result.error || "글 작업을 등록하지 못했습니다.");
      setMessages(current => [...current, { id: Date.now(), role: "assistant", content: "주간 글 전체를 다듬는 저장소 작업을 등록했어요. 이전 문안과 인수인계를 읽고 변경안을 준비합니다.", job: result.job }]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "작업을 등록하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function applyWhole(message: Message) {
    if (!message.wholeProposal || message.applied || applyingId !== null || busy) return;
    setApplyingId(message.id);
    try {
      const response = await fetch("/api/companion/apply-whole", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message.wholeProposal),
      });
      const result = await response.json() as { backupId?: string; error?: string };
      if (!response.ok || !result.backupId) throw new Error(result.error || "저장 결과를 확인하지 못했습니다.");
      setMessages(current => [...current.map(item => item.id === message.id ? { ...item, applied: true, applyError: "" } : item),
        { id: Date.now(), role: "assistant", content: "글 전체의 수정을 저장하고 원본을 백업했어요.", backupId: result.backupId }]);
      window.dispatchEvent(new Event("focus"));
    } catch (cause) {
      setMessages(current => current.map(item => item.id === message.id ? { ...item, applyError: cause instanceof Error ? cause.message : "수정에 실패했습니다." } : item));
    } finally { setApplyingId(null); }
  }
  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) current.moved = true;
    if (current.moved) { setDragging(true); setPosition(clamp({ x: current.left + dx, y: current.top + dy })); }
  }
  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    suppressClick.current = Boolean(drag.current?.moved);
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const panelWidth = Math.min(390, viewport.width - 24);
  const panelHeight = Math.min(620, viewport.height - 184);
  const anchor = position ?? { x: viewport.width - 168, y: viewport.height - 180 };
  const panelLeft = Math.max(12, Math.min(anchor.x + 144 - panelWidth, viewport.width - panelWidth - 12));
  const panelTop = Math.max(12, Math.min(anchor.y - panelHeight - 8, viewport.height - panelHeight - 180));
  const modeLabel = "전체 자료 검색 · 글 편집";
  const mood: FiscusMood = dragging ? "walk" : busy ? "think" : celebrating ? "success" : "idle";

  return <div className="fiscus-companion">
    {open && <section className="fiscus-chat" role="dialog" aria-modal="false" aria-label="피스와 대화" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }} style={{ left: panelLeft, top: panelTop, width: panelWidth, height: panelHeight }}>
      <header className="fiscus-chat-header">
        <FiscusModel variant="mini" mood={mood} />
        <div className="fiscus-chat-identity"><strong>피스 <span>FISCUS</span></strong><small>{modeLabel}</small></div>
        <button type="button" className="fiscus-icon-button" title="새 대화" aria-label="새 대화" onClick={fresh}><Plus size={19} /></button>
        <button type="button" className="fiscus-icon-button" title="대화창 최소화" aria-label="대화창 최소화" onClick={close}><Minus size={19} /></button>
      </header>
      <div className="fiscus-chat-body" role="log" aria-live="polite" aria-relevant="additions text">
        {messages.length === 0 ? <div className="fiscus-welcome">
          <div className="fiscus-welcome-orbit"><FiscusModel variant="hero" /></div>
          <p className="fiscus-eyebrow">YOUR LITTLE THINKING PARTNER</p>
          <h2>생각을 나눌<br />작은 공간이 생겼어요.</h2>
          <p className="fiscus-welcome-copy">앱 전체에서 자료를 찾고 글 전체를 다듬어요.<br />수정 전후를 확인한 뒤 적용해 주세요.</p>
          <div className="fiscus-prompts">{prompts.map(prompt => <button type="button" key={prompt} onClick={() => void send(prompt)}><MessageCircle size={15} />{prompt}</button>)}</div>
        </div> : <div className="fiscus-messages">{messages.map(message => <div key={message.id} className={`fiscus-message fiscus-message-${message.role}`}>
          {message.role === "assistant" && <span className="fiscus-message-name">피스</span>}
          <div className="fiscus-message-bubble">{message.content}</div>
          {message.backupId && <a className="fiscus-backup-link" href={`/api/companion/backup/${message.backupId}`} target="_blank" rel="noopener noreferrer">수정 전 백업 열기</a>}
          {message.sources?.length ? <div className="fiscus-sources" aria-label="찾은 자료">
            {message.sources.slice(0, 5).map((source, index) => <div key={`${source.resource ?? source.href}-${source.path?.join(".") ?? index}`} className="fiscus-source">
              <a href={source.href}><strong>{source.title}</strong><small>{source.section}</small><span>{source.excerpt}</span></a>
              {source.resource?.startsWith("weekly:") ? <button type="button" onClick={() => void queueEditorial(source)} disabled={busy}>주간 글 작업 맡기기</button>
                : source.resource && source.editable && <button type="button" onClick={() => void draftWhole(source)} disabled={busy}>글 전체 다듬기</button>}
            </div>)}
          </div> : null}
          {message.job && <div className="fiscus-job" aria-label="저장소 작업 상태">
            <strong>{message.job.kind === "ui" ? "UI 수정" : "주간 글 편집"} · {{ queued: "대기 중", running: "작업 중", review: "검토 준비", failed: "실패", deployed: "배포 완료" }[message.job.status]}</strong>
            <small>작업 번호 {message.job.id.slice(0, 8)}</small>
            {message.job.summary && <p>{message.job.summary}</p>}
            {message.job.pullRequestUrl && <a href={message.job.pullRequestUrl} target="_blank" rel="noopener noreferrer">변경안 검토하기</a>}
            {message.job.error && <p role="alert">{message.job.error}</p>}
            {message.job.branch && <small>브랜치 {message.job.branch}</small>}
            {message.job.commit && <small>커밋 {message.job.commit.slice(0, 8)}</small>}
            {message.job.status === "queued" && <p>이 PC의 Codex 작업기가 실행되면 시작합니다.</p>}
          </div>}
          {message.wholeProposal && <div className="fiscus-proposal fiscus-whole-proposal">
            <strong>{message.wholeProposal.section} · {message.wholeProposal.title}</strong>
            {message.wholeProposal.rationale && <p>{message.wholeProposal.rationale}</p>}
            {message.wholeProposal.changes.map(change => <details key={change.path.join(".")} open>
              <summary>{change.path.join(" / ")}</summary>
              <small>변경 전</small><del>{change.before || "(빈 글)"}</del>
              <small>변경 후</small><ins>{change.after || "(삭제)"}</ins>
            </details>)}
            <p>적용 시 글 원본을 백업하고 모든 변경을 한 번에 저장합니다.</p>
            <button type="button" disabled={message.applied || applyingId !== null || busy} onClick={() => void applyWhole(message)}>{message.applied ? "적용 완료" : applyingId === message.id ? "백업 및 저장 중…" : "글 전체 수정 적용"}</button>
            {message.applyError && <span className="fiscus-proposal-error" role="alert">{message.applyError}</span>}
          </div>}
          {message.proposal && <div className="fiscus-proposal">
            <strong>{message.proposal.section} · {message.proposal.title}</strong>
            <small>변경 전</small><del>{message.proposal.find || "(빈 문장)"}</del>
            <small>변경 후</small><ins>{message.proposal.replace || "(삭제)"}</ins>
            <p>적용 시 수정 전 자료를 백업하고, 변경 이력을 기록합니다.</p>
            <button type="button" disabled={message.applied || applyingId !== null || busy} onClick={() => void applyProposal(message)}>{message.applied ? "적용 완료" : applyingId === message.id ? "백업 및 저장 중…" : "수정 적용"}</button>
            {message.applyError && <span className="fiscus-proposal-error" role="alert">{message.applyError}</span>}
          </div>}
        </div>)}</div>}
        {busy && <div className="fiscus-thinking" role="status"><span /><span /><span /><small>답변을 준비하고 있어요</small></div>}
        {error && <div className="fiscus-chat-error" role="alert">{error}</div>}
        <div ref={bottom} />
      </div>
      <footer className="fiscus-chat-footer">
        <p className="fiscus-mode-note">질문한 내용과 검색에 필요한 앱 자료가 OpenAI로 전송됩니다.</p>
        <form className="fiscus-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
          <textarea ref={input} aria-label="피스에게 메시지" placeholder="피스에게 말 걸기…" rows={2} maxLength={4000} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
            event.stopPropagation();
            if (event.key === "Escape") { close(); return; }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); void send(); }
          }} />
          {busy ? <button type="button" className="fiscus-send" aria-label="답변 중지" onClick={cancel}><Square size={15} fill="currentColor" /></button> : <button type="submit" className="fiscus-send" aria-label="메시지 보내기" disabled={!draft.trim()}><Send size={17} /></button>}
        </form>
        <div className="fiscus-footer-caption"><span>글 수정 전 자동 백업</span><span>Shift + Enter 줄바꿈</span></div>
      </footer>
    </section>}
    <div className="fiscus-launcher-wrap" style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}>
      {!open && messages.length === 0 && <span className="fiscus-launcher-hint">생각을 나눠볼까요?</span>}
      <button type="button" ref={launcher} className={`fiscus-launcher ${open ? "fiscus-launcher-open" : ""}`} aria-label={open ? "피스 대화창 닫기" : "피스와 대화하기"} aria-expanded={open} title="클릭해서 대화 · 끌어서 이동" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return; } setOpen(value => !value);
      }}>
        <FiscusModel mood={mood} />
      </button>
      <span className="fiscus-launcher-label">{busy ? "생각 중…" : celebrating ? "딩동!" : "피스"}</span>
    </div>
  </div>;
}
