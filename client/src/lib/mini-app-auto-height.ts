/** Fit an existing same-origin srcdoc without persisting presentation measurements. */
export function attachMiniAppAutoHeight(frame: HTMLIFrameElement): () => void {
  let doc: Document | null;
  try { doc = frame.contentDocument; } catch { return () => {}; }
  const host = frame.ownerDocument.defaultView;
  const win = doc?.defaultView;
  if (!doc?.body || !host || !win) return () => {};
  const body = doc.body, root = doc.documentElement;
  // A saved viewport-sized body would otherwise prevent a folded/short app from shrinking.
  // This is runtime-only: the author's HTML, stored height and sandbox are unchanged.
  const sizing = doc.createElement("style");
  sizing.dataset.miniAppAutoHeight = "true";
  sizing.textContent = "html,body{height:auto!important;min-height:0!important;overflow-y:hidden!important}";
  (doc.head ?? root).append(sizing);
  let stopped = false, pending = 0;
  const number = (value: string) => Number.parseFloat(value) || 0;
  const measure = () => {
    pending = 0;
    if (stopped || !frame.isConnected || frame.getBoundingClientRect().width < 1) return;
    const bodyStyle = win.getComputedStyle(body);
    let bottom = body.getBoundingClientRect().bottom + number(bodyStyle.marginBottom);
    for (const child of body.children) {
      const style = win.getComputedStyle(child);
      if (style.display === "none" || style.position === "fixed") continue;
      const rect = child.getBoundingClientRect();
      bottom = Math.max(bottom, rect.bottom + number(style.marginBottom));
    }
    // Include overflowing/absolutely positioned content, but not scrollHeight's
    // viewport floor: that floor would retain the old height after content shrinks.
    if (root.scrollHeight > frame.clientHeight + 1) bottom = Math.max(bottom, root.scrollHeight);
    const horizontalBar = Math.max(0, win.innerHeight - root.clientHeight);
    const next = Math.max(1, Math.ceil(bottom + horizontalBar) + 1);
    if (Math.abs(frame.getBoundingClientRect().height - next) > 1) frame.style.height = `${next}px`;
  };
  const schedule = () => {
    if (!stopped && !pending) pending = host.requestAnimationFrame(measure);
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(body);
  resize.observe(root);
  const mutation = new MutationObserver(schedule);
  mutation.observe(body, { subtree: true, childList: true, characterData: true, attributes: true });
  doc.addEventListener("load", schedule, true);
  doc.addEventListener("toggle", schedule, true);
  win.addEventListener("resize", schedule);
  doc.fonts?.addEventListener("loadingdone", schedule);
  void doc.fonts?.ready.then(schedule);
  schedule();
  return () => {
    stopped = true;
    if (pending) host.cancelAnimationFrame(pending);
    resize.disconnect(); mutation.disconnect();
    doc.removeEventListener("load", schedule, true);
    doc.removeEventListener("toggle", schedule, true);
    win.removeEventListener("resize", schedule);
    doc.fonts?.removeEventListener("loadingdone", schedule);
    sizing.remove();
  };
}
