import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Minus, Send, Square } from "lucide-react";
import FiscusModel, { type FiscusMood } from "./FiscusModel";
import "./companion.css";

type Source = { resource: string | null; path: string[] | null; title: string; section: string; excerpt: string; href: string; editable: boolean };
type Proposal = { id: string; resource: string; path: string[]; title: string; section: string; href: string; version: number; before: string; after: string; find: string; replace: string };
type WholeProposal = { id: string; resource: string; version: number; title: string; section: string; href: string; rationale: string; changes: Array<{ path: string[]; before: string; after: string }> };
type Job = { id: string; kind: "ui" | "editorial"; prompt: string; page: string; status: "queued" | "running" | "review" | "failed" | "deployed"; createdAt: number; updatedAt: number; summary?: string; branch?: string; commit?: string; pullRequestUrl?: string; error?: string };
type SearchResult = { status: "short" | "common" | "broad" | "empty" | "results"; query: string; total: number; otherCount: number; currentCount: number; sources: Source[]; truncated: boolean; partial: boolean };
type Message = { id: number; role: "user" | "assistant"; content: string; sources?: Source[]; search?: { query: string; page: string; otherCount: number; currentCount: number; truncated: boolean }; proposal?: Proposal; wholeProposal?: WholeProposal; job?: Job; applied?: boolean; applyError?: string; backupId?: string };
type Position = { x: number; y: number };
type Reveal = { id: number; visible: number; length: number };
const pageRoute = () => window.location.hash.slice(1).split("?")[0] || "/";
const sourceRoute = (source: Source) => source.href.includes("#") ? source.href.slice(source.href.indexOf("#") + 1) : source.href;
function lookupQuery(content: string): string | null {
  if (/수정|고쳐|바꿔|바꾸|다듬|개선|추가|만들|옮겨|없애|지워|적용|변경|요약|설명|분석/.test(content)) return null;
  const explicit = /검색|찾아|찾기|어디|위치|어느 페이지|어디에 있/.test(content);
  if (!explicit) return null;
  const quoted = content.match(/[“"‘']([^”"’']{1,160})[”"’']/)?.[1]?.trim();
  if (quoted) return quoted;
  const query = content.replace(/웹앱 전체에서|앱 전체에서|전체 페이지에서|다른 페이지에서|어느 페이지에|어디에|어디|위치|검색해줘|검색해|검색|찾아줘|찾아|찾기|관련 자료|관련 글|자료|내용|좀|주세요|줘|있어|있나요|있지|있음|있나|페이지/g, " ")
    .replace(/[?？!.“”‘’"']/g, " ").trim().replace(/\s+/g, " ");
  return query.replace(/^(.*[가-힣]{2,})(이|가|은|는|을|를)$/, "$1") || content.trim();
}
function searchReply(result: SearchResult) {
  const guide = {
    short: "한 글자로는 결과가 너무 많아요. 두 글자 이상의 사건명이나 핵심어로 찾아보세요.",
    common: `‘${result.query}’: 여러 글에 자주 쓰이는 말이에요. 대신 기억나는 사건명이나 문구를 입력해 주세요. 예: “금 태환 중단”.`,
    broad: `‘${result.query}’가 ${result.total}곳에서 나왔어요. 두세 단어를 더 붙여 정확한 문구로 좁혀 주세요.`,
    empty: "일치하는 문구를 찾지 못했어요. 띄어쓰기를 바꾸거나 더 짧은 핵심어로 다시 검색해 보세요.",
    results: result.otherCount ? `다른 페이지에서 ${result.otherCount}곳을 찾았어요. 아래 결과를 누르면 해당 페이지로 이동합니다.` : `다른 페이지에는 없고, 지금 보는 페이지에서 ${result.currentCount}곳을 찾았어요. Ctrl+F로도 바로 찾을 수 있습니다.`,
  }[result.status];
  return guide + (result.partial ? " 저장된 글 연결이 지연돼 화면 자료만 검색했습니다. 잠시 후 다시 시도해 주세요." : "");
}
function revealVisibleText(query: string) {
  let attempts = 0;
  const timer = window.setInterval(() => {
    const root = document.querySelector("main");
    const walker = root && document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while (walker && (node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest(".fiscus-companion") || !parent.getClientRects().length || !node.textContent?.toLocaleLowerCase().includes(query.toLocaleLowerCase())) continue;
      parent.scrollIntoView({ block: "center", behavior: "smooth" });
      parent.classList.add("fiscus-search-highlight");
      window.setTimeout(() => parent.classList.remove("fiscus-search-highlight"), 5000);
      window.clearInterval(timer); return;
    }
    if (++attempts >= 16) window.clearInterval(timer);
  }, 250);
}

export default function Companion() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"checking" | "ready" | "issue">("checking");
  const [statusText, setStatusText] = useState("상태 확인 중");
  const [expandedSearchId, setExpandedSearchId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [panelHeight, setPanelHeight] = useState(170);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [applyingId, setApplyingId] = useState<number | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [position, setPosition] = useState<Position | null>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const chatBody = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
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
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    const element = panel.current;
    const measure = () => setPanelHeight(Math.ceil(element.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);
  useEffect(() => {
    if (!reveal) return;
    const { id, length } = reveal;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setReveal(null); return; }
    const started = performance.now();
    const pace = Math.max(0.16, length / 6000);
    let frame = 0;
    const advance = (now: number) => {
      const visible = Math.min(length, Math.max(1, Math.floor((now - started) * pace)));
      setReveal(current => current?.id === id ? visible >= length ? null : { ...current, visible } : current);
      if (visible < length) frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [reveal?.id]);
  useEffect(() => {
    let mounted = true;
    fetch("/api/companion/status", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((data: { chatConfigured?: boolean } | null) => { if (!mounted) return; setStatus(data?.chatConfigured ? "ready" : "issue"); setStatusText(data?.chatConfigured ? "대화 준비됨" : "설정 확인 필요"); })
      .catch(() => { if (mounted) { setStatus("issue"); setStatusText("연결 확인 필요"); } });
    return () => { mounted = false; };
  }, []);
  useEffect(() => { if (open && (messages.length > 0 || busy || error)) chatBody.current?.scrollTo({ top: chatBody.current.scrollHeight }); }, [messages, busy, open, error, reveal?.visible]);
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
    setReveal(null);
    if (pending.current) {
      pending.current.controller.abort();
      setMessages(pending.current.before);
      setDraft(pending.current.content);
      pending.current = null;
    }
    setBusy(false);
    clearTimeout(celebrationTimer.current); setCelebrating(false);
  }
  async function send(text = draft) {
    const content = text.trim();
    if (!content || busy || applyingId !== null) return;
    const before = messages;
    setReveal(null);
    const next: Message[] = [...before, { id: Date.now(), role: "user", content }];
    setMessages(next); setDraft(""); setError(""); setBusy(true);
    clearTimeout(celebrationTimer.current); setCelebrating(false);
    const ticket = ++sequence.current;
    const controller = new AbortController();
    pending.current = { controller, before, content };
    try {
      const query = lookupQuery(content);
      let data: { reply?: string; error?: string; sources?: Source[]; proposal?: Proposal; job?: Job; search?: Message["search"] };
      let partial = false;
      if (query) {
        const page = pageRoute();
        const response = await fetch(`/api/companion/search?${new URLSearchParams({ q: query, page })}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json() as SearchResult & { error?: string };
        if (!response.ok) throw new Error(result.error || "자료 검색에 실패했습니다.");
        partial = result.partial;
        data = { reply: searchReply(result), sources: result.status === "results" ? result.sources : [], search: result.status === "results" ? { query: result.query, page, otherCount: result.otherCount, currentCount: result.currentCount, truncated: result.truncated } : undefined };
      } else {
        const context = next.slice(-20).map(({ role, content }) => ({ role, content }));
        let chars = 0;
        const transcript: typeof context = [];
        for (let i = context.length - 1; i >= 0; i--) {
          if (chars + context[i].content.length > 12000) break;
          transcript.unshift(context[i]); chars += context[i].content.length;
        }
        const response = await fetch("/api/companion/chat", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ messages: transcript, page: pageRoute() }),
        });
        data = await response.json() as typeof data;
        if (!response.ok || !data.reply?.trim()) throw new Error(data.error || "GPT 답변을 받지 못했습니다.");
      }
      if (sequence.current !== ticket) return;
      const answerId = Date.now() + 1;
      setMessages([...next, { id: answerId, role: "assistant", content: data.reply!, sources: data.sources, search: data.search, proposal: data.proposal, job: data.job }]);
      setReveal({ id: answerId, visible: 0, length: Array.from(data.reply!).length });
      setStatus(partial ? "issue" : "ready"); setStatusText(partial ? "자료 연결 확인 필요" : query ? "검색 정상" : "대화 정상");
      setCelebrating(true); celebrationTimer.current = setTimeout(() => setCelebrating(false), 3000);
    } catch (cause) {
      if (sequence.current !== ticket) return;
      setMessages(before); setDraft(content);
      setError(cause instanceof Error ? cause.message : "GPT 연결에 실패했습니다.");
      setStatus("issue"); setStatusText("확인 필요");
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
  const anchor = position ?? { x: viewport.width - 168, y: viewport.height - 180 };
  const panelMaxHeight = Math.min(620, Math.max(180, anchor.y - 20), viewport.height - 24);
  const panelLeft = Math.max(12, Math.min(anchor.x + 144 - panelWidth, viewport.width - panelWidth - 12));
  const panelTop = Math.max(12, Math.min(anchor.y - panelHeight - 8, viewport.height - panelHeight - 12));
  const mood: FiscusMood = dragging ? "walk" : busy ? "think" : celebrating ? "success" : "idle";
  function openSearchSource(source: Source, query: string) {
    close();
    if (source.resource?.startsWith("weekly:") && source.href.includes("?week=")) {
      window.location.assign(source.href);
      return;
    }
    window.location.hash = sourceRoute(source);
    revealVisibleText(query);
  }
  function searchCards(items: Source[], query: string, limit: number) {
    return items.slice(0, limit).map((source, index) => <button type="button" key={`${source.href}-${source.resource}-${source.path?.join(".")}-${index}`} className="fiscus-search-card" onClick={() => openSearchSource(source, query)}>
      <strong>{source.title}</strong><small>{source.section}</small><span>{source.excerpt}</span>
    </button>);
  }

  return <div className="fiscus-companion">
    {open && <section ref={panel} className="fiscus-chat" role="dialog" aria-modal="false" aria-label="피스와 대화" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }} style={{ left: panelLeft, top: panelTop, width: panelWidth, maxHeight: panelMaxHeight }}>
      <header className="fiscus-chat-header">
        <FiscusModel variant="mini" mood={status === "issue" ? "think" : mood} />
        <div className="fiscus-chat-identity"><strong>피스</strong><small className="fiscus-chat-status" data-state={status}>{busy ? "응답 중" : statusText}</small></div>
        <button type="button" className="fiscus-icon-button" title="대화창 최소화" aria-label="대화창 최소화" onClick={close}><Minus size={19} /></button>
      </header>
      <div ref={chatBody} className="fiscus-chat-body" role="log" aria-live="polite" aria-busy={Boolean(reveal)} aria-relevant="additions text">
        {messages.length > 0 && <div className="fiscus-messages">{messages.map(message => <div key={message.id} className={`fiscus-message fiscus-message-${message.role}`}>
          {message.role === "assistant" && <span className="fiscus-message-name">피스</span>}
          <div className={`fiscus-message-bubble ${reveal?.id === message.id ? "fiscus-revealing" : ""}`}>{reveal?.id === message.id ? Array.from(message.content).slice(0, reveal.visible).join("") : message.content}</div>
          {reveal?.id !== message.id && <>
          {message.backupId && <a className="fiscus-backup-link" href={`/api/companion/backup/${message.backupId}`} target="_blank" rel="noopener noreferrer">수정 전 백업 열기</a>}
          {message.search && message.sources?.length ? <div className="fiscus-sources" aria-label="찾은 자료">
            {(() => {
              const other = message.sources!.filter(source => sourceRoute(source).split("?")[0] !== message.search!.page);
              const current = message.sources!.filter(source => sourceRoute(source).split("?")[0] === message.search!.page);
              const limit = expandedSearchId === message.id ? 100 : 12;
              return <>
                {other.length > 0 && <div className="fiscus-search-group"><strong>다른 페이지 · {message.search!.otherCount}곳</strong>{searchCards(other, message.search!.query, limit)}{other.length > limit && <button type="button" className="fiscus-search-more" onClick={() => setExpandedSearchId(message.id)}>결과 더 보기</button>}</div>}
                {current.length > 0 && <div className="fiscus-search-group"><details><summary>지금 보는 페이지 · {message.search!.currentCount}곳 (Ctrl+F로도 찾기)</summary>{searchCards(current, message.search!.query, limit)}</details></div>}
                {message.search!.truncated && <small className="fiscus-search-limit">앞의 100곳만 표시했어요. 검색어를 더 구체적으로 입력하면 나머지도 찾을 수 있어요.</small>}
              </>;
            })()}
          </div> : message.sources?.length ? <div className="fiscus-sources" aria-label="찾은 자료">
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
            <button type="button" disabled={message.applied || applyingId !== null || busy} onClick={() => void applyWhole(message)}>{message.applied ? "적용 완료" : applyingId === message.id ? "백업 및 저장 중…" : "글 전체 수정 적용"}</button>
            {message.applyError && <span className="fiscus-proposal-error" role="alert">{message.applyError}</span>}
          </div>}
          {message.proposal && <div className="fiscus-proposal">
            <strong>{message.proposal.section} · {message.proposal.title}</strong>
            <small>변경 전</small><del>{message.proposal.find || "(빈 문장)"}</del>
            <small>변경 후</small><ins>{message.proposal.replace || "(삭제)"}</ins>
            <button type="button" disabled={message.applied || applyingId !== null || busy} onClick={() => void applyProposal(message)}>{message.applied ? "적용 완료" : applyingId === message.id ? "백업 및 저장 중…" : "수정 적용"}</button>
            {message.applyError && <span className="fiscus-proposal-error" role="alert">{message.applyError}</span>}
          </div>}
          </>}
        </div>)}</div>}
        {busy && <div className="fiscus-thinking" role="status"><span /><span /><span /><small>답변을 준비하고 있어요</small></div>}
        {error && <div className="fiscus-chat-error" role="alert">{error}</div>}
      </div>
      <footer className="fiscus-chat-footer">
        <form className="fiscus-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
          <textarea ref={input} aria-label="피스에게 메시지" placeholder="피스에게 말해 주세요…" rows={2} maxLength={4000} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
            event.stopPropagation();
            if (event.key === "Escape") { close(); return; }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); void send(); }
          }} />
          {busy ? <button type="button" className="fiscus-send" aria-label="답변 중지" onClick={cancel}><Square size={15} fill="currentColor" /></button> : <button type="submit" className="fiscus-send" aria-label="메시지 보내기" disabled={!draft.trim()}><Send size={17} /></button>}
        </form>
      </footer>
    </section>}
    <div className="fiscus-launcher-wrap" style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}>
      <button type="button" ref={launcher} className={`fiscus-launcher ${open ? "fiscus-launcher-open" : ""}`} aria-label={open ? "피스 대화창 닫기" : "피스와 대화하기"} aria-expanded={open} title="클릭해서 대화 · 끌어서 이동" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return; } setOpen(value => !value);
      }}>
        <FiscusModel mood={mood} />
      </button>
      <span className="fiscus-launcher-label">{busy ? "생각 중…" : celebrating ? "딩동!" : "피스"}</span>
    </div>
  </div>;
}
