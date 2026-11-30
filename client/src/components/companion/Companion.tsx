import { useEffect, useRef, useState, type PointerEvent } from "react";
import { MessageCircle, Minus, Plus, Send, Square } from "lucide-react";
import FiscusModel, { type FiscusMood } from "./FiscusModel";
import "./companion.css";

type Source = { resource: string | null; path: string[] | null; title: string; section: string; excerpt: string; href: string; editable: boolean };
type Proposal = { id: string; resource: string; path: string[]; title: string; section: string; href: string; version: number; before: string; after: string; find: string; replace: string };
type Message = { id: number; role: "user" | "assistant"; content: string; sources?: Source[]; proposal?: Proposal; applied?: boolean; applyError?: string; backupId?: string };
type Position = { x: number; y: number };
const prompts = ["브레턴우즈 관련 자료 찾아줘", "국제 연표에서 1973년 오일쇼크 찾아줘", "어떤 자료를 수정할 수 있어?"];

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
        body: JSON.stringify({ messages: transcript }),
      });
      const data = await response.json() as { reply?: string; error?: string; sources?: Source[]; proposal?: Proposal };
      if (!response.ok || !data.reply?.trim()) throw new Error(data.error || "GPT 답변을 받지 못했습니다.");
      if (sequence.current !== ticket) return;
      setMessages([...next, { id: Date.now() + 1, role: "assistant", content: data.reply, sources: data.sources, proposal: data.proposal }]);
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
  const modeLabel = "자료 검색 · 수정";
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
          <p className="fiscus-welcome-copy">앱 자료를 찾고, 문장을 고칠 수 있어요.<br />수정 전후를 확인한 뒤 적용해 주세요.</p>
          <div className="fiscus-prompts">{prompts.map(prompt => <button type="button" key={prompt} onClick={() => void send(prompt)}><MessageCircle size={15} />{prompt}</button>)}</div>
        </div> : <div className="fiscus-messages">{messages.map(message => <div key={message.id} className={`fiscus-message fiscus-message-${message.role}`}>
          {message.role === "assistant" && <span className="fiscus-message-name">피스</span>}
          <div className="fiscus-message-bubble">{message.content}</div>
          {message.backupId && <a className="fiscus-backup-link" href={`/api/companion/backup/${message.backupId}`} target="_blank" rel="noopener noreferrer">수정 전 백업 열기</a>}
          {message.sources?.length ? <div className="fiscus-sources" aria-label="찾은 자료">
            {message.sources.slice(0, 5).map((source, index) => <a key={`${source.resource ?? source.href}-${source.path?.join(".") ?? index}`} href={source.href} className="fiscus-source">
              <strong>{source.title}</strong><small>{source.section}</small><span>{source.excerpt}</span>
            </a>)}
          </div> : null}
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
        <div className="fiscus-footer-caption"><span>자료 검색 · 수정 전 자동 백업</span><span>Shift + Enter 줄바꿈</span></div>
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
