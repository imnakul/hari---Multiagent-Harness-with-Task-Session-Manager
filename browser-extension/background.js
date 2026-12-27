// Save to Hari (fork, L-547): the right-click menu, fetching the file, and the
// local link to the Hari desktop app on this computer. No remote code; the
// pairing token stays in chrome.storage.local.

const HARI = "http://127.0.0.1:4519";
const MAX_FILE = 512 * 1024 * 1024;
const MAX_BLOB = 64 * 1024 * 1024;
const BLOB_PART = 4 * 1024 * 1024;
const MAX_ICON = 40 * 1024;
const MAX_QUEUE = 50;
const MAX_PAGE = 3 * 1024 * 1024;
// chrome.storage.local holds 10 MB; saves that wait keep their page up to here.
const MAX_WAITING = 6 * 1024 * 1024;
const X_POST = /^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\/[^/]+(\/web)?\/status\/\d+/i;
const RETRY_ALARM = "hari-retry";

const MENUS = [
  { id: "hari-image", title: "Save image to Hari", contexts: ["image"], kind: "image" },
  { id: "hari-video", title: "Save video to Hari", contexts: ["video"], kind: "video" },
  { id: "hari-selection", title: "Save selected text to Hari", contexts: ["selection"], kind: "selection" },
  { id: "hari-link", title: "Save link to Hari", contexts: ["link"], kind: "link" },
  { id: "hari-page", title: "Save page to Hari", contexts: ["page"], kind: "page" },
];

// ---- storage -------------------------------------------------------------

async function getToken() {
  const { token } = await chrome.storage.local.get("token");
  return typeof token === "string" ? token : "";
}

async function getQueue() {
  const { queue } = await chrome.storage.local.get("queue");
  return Array.isArray(queue) ? queue : [];
}

async function setQueue(queue) {
  let room = MAX_WAITING;
  // Newest first: when room runs out Hari fetches the older pages itself.
  const kept = queue
    .slice(-MAX_QUEUE)
    .reverse()
    .map((item) => {
      room -= (item.html || "").length;
      return room >= 0 ? item : { ...item, html: "" };
    })
    .reverse();
  await chrome.storage.local.set({ queue: kept });
  await showQueue(queue.length);
  if (queue.length) await chrome.alarms.create(RETRY_ALARM, { periodInMinutes: 1 });
  else await chrome.alarms.clear(RETRY_ALARM);
}

async function showQueue(count) {
  await chrome.action.setBadgeBackgroundColor({ color: "#3b82f6" });
  await chrome.action.setBadgeText({ text: count ? String(Math.min(count, 99)) : "" });
}

// ---- talking to Hari -----------------------------------------------------

class HariError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function callHari(path, { method = "GET", body, headers = {}, auth = true } = {}) {
  const token = auth ? await getToken() : "";
  if (auth && !token) throw new HariError(401, "Not paired");
  let response;
  try {
    response = await fetch(`${HARI}${path}`, {
      method,
      body,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    });
  } catch {
    throw new HariError(0, "Hari isn't running");
  }
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw new HariError(response.status, reply.error || `Hari answered ${response.status}`);
  return reply;
}

async function status() {
  const queue = await getQueue();
  try {
    const reply = await callHari("/ping", { auth: false, headers: await authHeader() });
    return { running: true, paired: Boolean(reply.paired), queued: queue.length };
  } catch {
    return { running: false, paired: Boolean(await getToken()), queued: queue.length };
  }
}

async function authHeader() {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function pair(code) {
  const reply = await callHari("/pair", {
    method: "POST",
    auth: false,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: String(code).trim(), name: browserName() }),
  });
  await chrome.storage.local.set({ token: reply.token });
  void retryQueue();
  return status();
}

function browserName() {
  const agent = navigator.userAgent;
  if (agent.includes("Edg/")) return "Edge";
  if (agent.includes("Brave")) return "Brave";
  return "Chrome";
}

/** POST /save: the details as JSON, then the file's bytes, if any. */
async function sendSave(meta, parts) {
  const head = new TextEncoder().encode(JSON.stringify(meta));
  return callHari("/save", {
    method: "POST",
    headers: { "X-Hari-Meta-Length": String(head.byteLength), "Content-Type": "application/octet-stream" },
    body: new Blob([head, ...(parts || [])]),
  });
}

// ---- the page and its files ---------------------------------------------

async function inject(tabId, frameId, files) {
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files });
}

async function run(tabId, frameId, func, args) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    func,
    args,
  });
  return result?.result;
}

async function pageDetails(tabId, frameId, srcUrl) {
  try {
    await inject(tabId, frameId, ["page.js"]);
    return (await run(tabId, frameId, (src) => globalThis.__hariDetails(src), [srcUrl || ""])) || {};
  } catch {
    return {};
  }
}

/** The open page's own HTML, for its text; empty when it can't be read. */
async function pageHtml(tabId, frameId) {
  try {
    return (await run(tabId, frameId, (max) => globalThis.__hariPage(max), [MAX_PAGE])) || "";
  } catch {
    return "";
  }
}

function isWeb(url) {
  return /^https?:\/\//i.test(url || "");
}

/** A small data URL for the site's icon; empty when it can't be had. */
async function iconData(url) {
  if (!isWeb(url) && !(url || "").startsWith("data:image/")) return "";
  try {
    const response = await fetch(url, { credentials: "omit" });
    if (!response.ok) return "";
    const blob = await response.blob();
    if (!blob.type.startsWith("image/") || blob.size > MAX_ICON * 0.7) return "";
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    const data = `data:${blob.type};base64,${btoa(binary)}`;
    return data.length <= MAX_ICON ? data : "";
  } catch {
    return "";
  }
}

const MEDIA_TYPES = /^(image|video)\/|^application\/octet-stream/;

/** Reads a web file with the page's sign-in, stopping at the size cap. */
async function fetchFile(url) {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok || !response.body) throw new Error(`The site answered ${response.status}`);
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!MEDIA_TYPES.test(mime)) throw new Error("Not a picture or video file");
  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_FILE) throw new Error("Too large");
  const reader = response.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_FILE) {
      void reader.cancel();
      throw new Error("Too large");
    }
    parts.push(value);
  }
  return { parts, mime, size: total };
}

/** A blob: picture or video exists only inside the page; read it there. */
async function fetchBlob(tabId, frameId, url) {
  const parts = [];
  let mime = "";
  for (let offset = 0; ; offset += BLOB_PART) {
    const piece = await run(tabId, frameId, (src, at, size) => globalThis.__hariBlob(src, at, size), [url, offset, BLOB_PART]);
    if (!piece) throw new Error("Couldn't read the file");
    if (piece.total > MAX_BLOB) throw new Error("Too large");
    mime = piece.type || mime;
    const binary = atob(piece.data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    parts.push(bytes);
    if (piece.done) break;
  }
  return { parts, mime, size: parts.reduce((sum, part) => sum + part.byteLength, 0) };
}

const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

function fileNameFor(url, mime, kind) {
  let base = "";
  try {
    base = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
  } catch {
    base = "";
  }
  base = base.replace(/[^\w.\- ]+/g, "").slice(0, 80);
  const extension = EXTENSIONS[mime];
  if (!base || base.length < 2) base = kind === "video" ? "video" : "image";
  if (extension && !base.toLowerCase().endsWith(`.${extension}`) && !/\.\w{2,5}$/.test(base)) base = `${base}.${extension}`;
  return base;
}

// ---- the toast -----------------------------------------------------------

async function toast(tabId, state) {
  try {
    await inject(tabId, 0, ["toast.js"]);
    await run(tabId, 0, (value) => globalThis.__hariToast(value), [state]);
    return true;
  } catch {
    return false;
  }
}

async function flagTab(tabId, text) {
  await chrome.action.setBadgeBackgroundColor({ color: "#ef4444", tabId });
  await chrome.action.setBadgeText({ text, tabId });
  setTimeout(() => void chrome.action.setBadgeText({ text: "", tabId }), 4000);
}

// ---- saving --------------------------------------------------------------

async function save(kind, info, tab) {
  if (!tab?.id) return;
  const tabId = tab.id;
  const frameId = typeof info.frameId === "number" ? info.frameId : 0;
  const shown = await toast(tabId, { state: "saving", kind });
  const srcUrl = info.srcUrl || "";
  const page = await pageDetails(tabId, frameId, srcUrl);
  const favicon = await iconData(page.icon || tab.favIconUrl || "");
  const meta = {
    kind,
    pageUrl: info.pageUrl || tab.url || "",
    pageTitle: tab.title || "",
    linkUrl: info.linkUrl || "",
    srcUrl: isWeb(srcUrl) ? srcUrl : "",
    selectionText: kind === "selection" ? info.selectionText || "" : "",
    fileName: "",
    mime: "",
    details: {
      title: page.title || "",
      siteName: page.siteName || "",
      description: page.description || "",
      image: page.image || "",
      poster: page.poster || "",
      favicon,
      keywords: page.keywords || [],
    },
  };
  // A link's page isn't open, but an X post can be read where it is shown.
  if (kind === "page" || (kind === "link" && X_POST.test(info.linkUrl || ""))) meta.html = await pageHtml(tabId, frameId);
  // Selection text from the menu is one line; the page has the real breaks.
  if (kind === "selection") {
    const full = await run(tabId, frameId, () => String(getSelection() || ""), []).catch(() => "");
    if (full && full.replace(/\s+/g, " ").trim() === meta.selectionText.replace(/\s+/g, " ").trim()) meta.selectionText = full;
  }

  let file = null;
  if (kind === "image" || kind === "video") {
    try {
      if (isWeb(srcUrl) || srcUrl.startsWith("data:")) file = await fetchFile(srcUrl);
      else if (srcUrl.startsWith("blob:")) file = await fetchBlob(tabId, frameId, srcUrl);
    } catch {
      file = null; // Hari tries the address itself, then falls back to the page
    }
    if (file) {
      meta.fileName = fileNameFor(srcUrl, file.mime, kind);
      meta.mime = file.mime;
    }
  }

  const report = async (state) => {
    if (!(await toast(tabId, state)) && !shown) await flagTab(tabId, state.state === "saved" ? "✓" : "!");
  };
  try {
    let reply;
    try {
      reply = await sendSave(meta, file?.parts);
    } catch (error) {
      if (!(error instanceof HariError) || error.status !== 413 || !file) throw error;
      meta.fileName = "";
      reply = await sendSave(meta, null);
    }
    await report({ state: reply.duplicate ? "duplicate" : "saved", reply });
  } catch (error) {
    const statusCode = error instanceof HariError ? error.status : -1;
    if (statusCode === 401) {
      await chrome.storage.local.remove("token");
      await report({ state: "unpaired" });
    } else if (statusCode === 0 || statusCode === 503 || statusCode === 429 || statusCode === 504) {
      await setQueue([...(await getQueue()), { ...meta, fileName: "", mime: "", at: Date.now() }]);
      await report({ state: "queued" });
    } else {
      await report({ state: "error", message: error.message || "Couldn't save" });
    }
  }
}

let retrying = false;

/** Sends what was saved while Hari was closed, oldest first. */
async function retryQueue() {
  if (retrying) return status();
  retrying = true;
  try {
    let queue = await getQueue();
    while (queue.length) {
      try {
        await sendSave(queue[0], null);
      } catch (error) {
        const code = error instanceof HariError ? error.status : -1;
        if (code === 0 || code === 503 || code === 429 || code === 504 || code === 401) break;
        // Anything else won't succeed later either: drop it.
      }
      queue = queue.slice(1);
      await setQueue(queue);
    }
  } finally {
    retrying = false;
  }
  return status();
}

// ---- events (registered at the top level, as MV3 requires) --------------

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const { id, title, contexts } of MENUS) chrome.contextMenus.create({ id, title, contexts });
  });
  void getQueue().then(showQueue);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const menu = MENUS.find((item) => item.id === info.menuItemId);
  if (menu) void save(menu.kind, info, tab);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "save-page" && tab) void save("page", { pageUrl: tab.url, frameId: 0 }, tab);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RETRY_ALARM) void retryQueue();
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message.type !== "string") return false;
  const work = {
    "hari-status": () => status(),
    "hari-pair": () => pair(message.code),
    "hari-retry": () => retryQueue(),
    "hari-unpair": async () => {
      await chrome.storage.local.remove("token");
      return status();
    },
    "hari-update": () =>
      callHari("/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: String(message.id || ""), type: message.itemType, tags: message.tags }),
      }),
  }[message.type];
  if (!work) return false;
  Promise.resolve()
    .then(work)
    .then((value) => reply({ ok: true, value }))
    .catch((error) => reply({ ok: false, error: error.message || "Something went wrong" }));
  return true;
});
