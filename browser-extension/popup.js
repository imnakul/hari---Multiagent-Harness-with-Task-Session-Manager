// Save to Hari (L-547): pairing and status. All work goes through background.js.
const $ = (id) => document.getElementById(id);

function ask(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (answer) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(answer || { ok: false, error: "No answer" });
    });
  });
}

function show(state) {
  const pill = $("status");
  pill.className = "pill";
  if (!state.paired) {
    pill.textContent = "Not paired";
    pill.classList.add("warn");
  } else if (state.running) {
    pill.textContent = "Connected";
    pill.classList.add("ok");
  } else {
    pill.textContent = "Open Hari";
    pill.classList.add("warn");
  }
  $("pair").hidden = Boolean(state.paired);
  $("ready").hidden = !state.paired;
  $("unpair").hidden = !state.paired;
  $("queue").hidden = !state.queued;
  $("queue-text").textContent = `${state.queued} waiting for Hari`;
  if (!state.paired) $("code").focus();
}

async function refresh() {
  const answer = await ask({ type: "hari-status" });
  if (answer.ok) show(answer.value);
}

$("pair-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = $("code").value.replace(/\D/g, "");
  $("message").textContent = "";
  if (code.length !== 6) {
    $("message").textContent = "The code has 6 digits.";
    return;
  }
  const button = event.submitter;
  if (button) button.disabled = true;
  const answer = await ask({ type: "hari-pair", code });
  if (button) button.disabled = false;
  if (answer.ok) show(answer.value);
  else $("message").textContent = answer.error;
});

$("retry").addEventListener("click", async () => {
  $("retry").disabled = true;
  const answer = await ask({ type: "hari-retry" });
  $("retry").disabled = false;
  if (answer.ok) show(answer.value);
});

$("unpair").addEventListener("click", async () => {
  const answer = await ask({ type: "hari-unpair" });
  if (answer.ok) show(answer.value);
});

void refresh();
