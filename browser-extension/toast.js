// Save to Hari (L-547): the small card in the page's corner after a save.
// Lives in a closed Shadow DOM so the page's styles can't reach it, and
// builds every node with textContent (nothing from the page is parsed).
(() => {
  if (globalThis.__hariToast) return;

  const STYLE = `
    :host { all: initial; }
    .card {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
      width: 300px; box-sizing: border-box; padding: 12px;
      border-radius: 14px; border: 1px solid rgb(255 255 255 / 0.12);
      background: rgb(24 24 27 / 0.72); color: rgb(250 250 250);
      backdrop-filter: blur(24px) saturate(1.6); -webkit-backdrop-filter: blur(24px) saturate(1.6);
      box-shadow: 0 12px 32px rgb(0 0 0 / 0.35), 0 1px 0 rgb(255 255 255 / 0.06) inset;
      font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
      opacity: 0; transform: translateY(8px) scale(0.97);
      transition: opacity 200ms cubic-bezier(0.23, 1, 0.32, 1), transform 200ms cubic-bezier(0.23, 1, 0.32, 1);
    }
    .card.open { opacity: 1; transform: none; }
    .row { display: flex; align-items: center; gap: 8px; }
    .title { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { margin-top: 2px; color: rgb(250 250 250 / 0.6); font-size: 12px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: rgb(96 165 250); }
    .dot.ok { background: rgb(74 222 128); }
    .dot.warn { background: rgb(250 204 21); }
    .dot.bad { background: rgb(248 113 113); }
    .dot.busy { animation: pulse 1s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.35; } }
    @media (prefers-reduced-motion: reduce) { .card { transition: opacity 120ms linear; transform: none; } .dot.busy { animation: none; } }
    .close {
      all: unset; cursor: pointer; width: 22px; height: 22px; border-radius: 6px;
      display: grid; place-items: center; color: rgb(250 250 250 / 0.6);
      transition: background-color 150ms, transform 150ms;
    }
    .close:hover { background: rgb(255 255 255 / 0.1); color: rgb(250 250 250); }
    .close:active { transform: scale(0.96); }
    .close:focus-visible, select:focus-visible, input:focus-visible { outline: 1px solid rgb(96 165 250); }
    .fields { display: grid; grid-template-columns: auto 1fr; gap: 6px 8px; align-items: center; margin-top: 10px; }
    label { color: rgb(250 250 250 / 0.6); font-size: 12px; }
    select, input {
      all: unset; box-sizing: border-box; width: 100%; height: 28px; padding: 0 8px;
      border-radius: 7px; border: 1px solid rgb(255 255 255 / 0.1); background: rgb(255 255 255 / 0.06);
      color: rgb(250 250 250); font-size: 12px;
    }
    select option { color: #111; }
    /* Chrome 135+: style the open list too, so it is the card's dark glass
       and not the system's black menu. Older Chrome keeps the native list. */
    @supports (appearance: base-select) {
      select, select::picker(select) { appearance: base-select; }
      select { display: flex; align-items: center; cursor: pointer; }
      select::picker-icon { color: rgb(250 250 250 / 0.5); font-size: 10px; transition: transform 150ms; }
      select:open::picker-icon { transform: rotate(180deg); }
      select::picker(select) {
        margin-top: 4px; padding: 4px; border-radius: 10px;
        border: 1px solid rgb(255 255 255 / 0.12); background: rgb(24 24 27 / 0.86);
        backdrop-filter: blur(24px) saturate(1.6); -webkit-backdrop-filter: blur(24px) saturate(1.6);
        box-shadow: 0 12px 32px rgb(0 0 0 / 0.35); color: rgb(250 250 250);
        opacity: 0; transform: scale(0.97); transform-origin: top;
        transition: opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 150ms cubic-bezier(0.23, 1, 0.32, 1), display 150ms allow-discrete, overlay 150ms allow-discrete;
      }
      select:open::picker(select) { opacity: 1; transform: none; }
      @starting-style { select:open::picker(select) { opacity: 0; transform: scale(0.97); } }
      select option {
        color: rgb(250 250 250 / 0.8); font-size: 12px; padding: 5px 8px; border-radius: 6px; cursor: pointer;
      }
      select option:hover, select option:focus-visible { background: rgb(255 255 255 / 0.08); color: rgb(250 250 250); outline: none; }
      select option:checked { background: rgb(255 255 255 / 0.12); color: rgb(250 250 250); }
      select option::checkmark { color: rgb(96 165 250); }
    }
    input::placeholder { color: rgb(250 250 250 / 0.35); }
    .saved-note { margin-top: 6px; min-height: 16px; color: rgb(250 250 250 / 0.5); font-size: 11px; }
  `;

  const TEXT = {
    saving: ["Saving to Hari…", "", "busy"],
    saved: ["Saved to Hari", "", "ok"],
    duplicate: ["Already in Hari", "It was saved before; the page's tags were added.", "ok"],
    queued: ["Open Hari to save", "It's queued and saves when Hari opens.", "warn"],
    unpaired: ["Pair the extension", "Click its icon in Chrome's toolbar and type the code from Hari.", "warn"],
    error: ["Couldn't save", "", "bad"],
  };

  let host = null;
  let card = null;
  let timer = 0;
  let hovered = false;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function ensure() {
    if (host?.isConnected) return;
    host = element("div");
    host.setAttribute("data-hari-toast", "");
    const root = host.attachShadow({ mode: "closed" });
    const style = element("style");
    style.textContent = STYLE;
    card = element("div", "card");
    card.setAttribute("role", "status");
    card.setAttribute("aria-live", "polite");
    card.addEventListener("pointerenter", () => {
      hovered = true;
      clearTimeout(timer);
    });
    card.addEventListener("pointerleave", () => {
      hovered = false;
      schedule();
    });
    card.addEventListener("focusin", () => clearTimeout(timer));
    card.addEventListener("focusout", () => schedule());
    root.append(style, card);
    document.documentElement.append(host);
    requestAnimationFrame(() => card.classList.add("open"));
  }

  function close() {
    clearTimeout(timer);
    if (!card) return;
    card.classList.remove("open");
    const gone = host;
    setTimeout(() => gone?.remove(), 220);
    host = null;
    card = null;
  }

  function schedule(ms = 6000) {
    clearTimeout(timer);
    if (hovered || card?.contains(card.getRootNode().activeElement)) return;
    timer = setTimeout(close, ms);
  }

  function sendUpdate(reply, type, tags, note) {
    note.textContent = "Saving…";
    chrome.runtime.sendMessage({ type: "hari-update", id: reply.id, itemType: type, tags }, (answer) => {
      if (chrome.runtime.lastError || !answer?.ok) {
        note.textContent = answer?.error || "Couldn't update; Hari may be closed.";
        return;
      }
      note.textContent = "Updated";
    });
  }

  function editor(reply) {
    const fields = element("div", "fields");
    const typeLabel = element("label", "", "Type");
    const select = element("select");
    select.id = "hari-type";
    typeLabel.htmlFor = "hari-type";
    for (const option of reply.types || []) {
      const node = element("option", "", option.label);
      node.value = option.value;
      node.selected = option.value === reply.type;
      select.append(node);
    }
    const tagLabel = element("label", "", "Tags");
    const input = element("input");
    input.id = "hari-tags";
    tagLabel.htmlFor = "hari-tags";
    input.placeholder = "comma, separated";
    input.value = (reply.tags || []).join(", ");
    const note = element("div", "saved-note");
    const tags = () => input.value.split(",").map((tag) => tag.trim()).filter(Boolean);
    select.addEventListener("change", () => sendUpdate(reply, select.value, tags(), note));
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") sendUpdate(reply, select.value, tags(), note);
      if (event.key === "Escape") close();
    });
    input.addEventListener("change", () => sendUpdate(reply, select.value, tags(), note));
    fields.append(typeLabel, select, tagLabel, input);
    return [fields, note];
  }

  globalThis.__hariToast = (value) => {
    const state = TEXT[value?.state] ? value.state : "error";
    const [title, sub, tone] = TEXT[state];
    ensure();
    card.replaceChildren();
    const row = element("div", "row");
    row.append(element("span", `dot ${tone}`));
    const heading = element("div", "title", state === "saved" && value.reply?.title ? `Saved: ${value.reply.title}` : title);
    row.append(heading);
    const button = element("button", "close", "✕");
    button.setAttribute("aria-label", "Close");
    button.addEventListener("click", close);
    row.append(button);
    card.append(row);
    const detail = value.message || value.reply?.note || sub;
    if (detail) card.append(element("div", "sub", detail));
    if ((state === "saved" || state === "duplicate") && value.reply?.id) card.append(...editor(value.reply));
    if (state === "saving") clearTimeout(timer);
    else schedule(state === "error" || state === "unpaired" ? 8000 : 6000);
  };
})();
