import { STORAGE_KEY, restoreState } from "./storage.js?v=fr4";

const byId = (id) => document.getElementById(id);
const login = byId("login");
const gate = byId("gate");
const planner = byId("planner");
const logout = byId("logout");
const status = byId("save-status");
const warning = byId("save-warning");
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("wager-planner-session") : null;

function request(action, fields = {}) {
  return send(JSON.stringify({ action, ...fields }));
}

async function send(body, keepalive = false) {
  const response = await fetch("api.php", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Planner": "1" },
    credentials: "same-origin",
    cache: "no-store",
    body,
    keepalive,
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 413) throw Object.assign(new Error("Save too large"), { status: 413 });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status, ...result });
  return result;
}

function message(error) {
  if (error.status === 429) return `Too many attempts. Try again in ${error.wait || 60} seconds.`;
  if (error.status === 401) return "Incorrect passcode. Try again.";
  if (error.status === 400) return "Enter exactly six digits.";
  if (error.error === "https") return "Open the site using HTTPS to log in.";
  if (error.error === "setup") return "The site owner needs to set the starter passcode.";
  if (error.error === "storage") return "The server could not open or save the planner file.";
  if (error.status === 409) return "A newer version was saved elsewhere. Download these edits before reloading.";
  if (error.status === 413) return "The planner exceeds the server save limit. Download a copy of your work.";
  return "Could not reach the planner. Check your connection and try again.";
}

function showError(element, text) {
  element.hidden = !text;
  element.textContent = text;
}

function promptLogin(note = "") {
  planner.hidden = true;
  gate.hidden = false;
  const code = byId("passcode");
  const submit = byId("login-submit");
  showError(byId("login-error"), note);
  submit.disabled = false;
  code.focus({ preventScroll: true });
  return new Promise((resolve) => {
    login.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const result = await request("login", { pin: code.value });
        login.onsubmit = null;
        resolve(result);
      } catch (error) {
        showError(byId("login-error"), message(error));
        submit.disabled = false;
        code.focus();
      } finally {
        login.reset();
      }
    };
  });
}

function installPasscodeForm() {
  const dialog = byId("code-dialog");
  const form = byId("code-form");
  const error = byId("code-error");
  byId("change-code").onclick = () => dialog.showModal();
  byId("cancel-code").onclick = () => dialog.close();
  dialog.onclose = () => {
    form.reset();
    showError(error, "");
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const next = byId("new-code").value;
    if (next !== byId("confirm-code").value) {
      showError(error, "The two new passcodes need to match.");
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await request("change", { pin: byId("current-code").value, next });
      dialog.close();
      status.textContent = "Passcode changed";
    } catch (failure) {
      showError(error, message(failure));
    } finally {
      button.disabled = false;
    }
  };
}

function reloadLocked() {
  planner.hidden = true;
  location.reload();
}

export async function openPlanner() {
  let opened;
  try {
    opened = await request("open");
  } catch (error) {
    opened = await promptLogin(error.status === 401 ? "" : message(error));
  }

  // Import only into a new account. Never replace an existing server save
  // with an old browser copy, or remove the old copy before the server confirms.
  let legacy;
  let data = opened.data;
  if (data === null) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const local = JSON.parse(raw);
      if ([1, 2, 3].includes(local?.version) && local.days && typeof local.days === "object") {
        data = local;
        legacy = raw;
      }
    } catch {
      // Blocked browser storage does not prevent using a server account.
    }
  }

  const state = restoreState(data);
  let revision = opened.revision;
  let readPosition;
  let dirty = false;
  let pending = null;
  let saving = null;
  let timer;
  let leaving = false;
  let conflict = false;
  let lastScroll = 0;
  const snapshot = () => ({ ...state, position: readPosition() });

  function invalidate() {
    leaving = true;
    clearTimeout(timer);
    reloadLocked();
  }

  function changed() {
    if (leaving || !readPosition || conflict || planner.hidden) return;
    dirty = true;
    if (status.textContent !== "Saving…") status.textContent = "Saving…";
    clearTimeout(timer);
    timer = setTimeout(flush, 350);
  }

  function failed(error) {
    status.textContent = "Not saved";
    status.classList.add("has-error");
    warning.hidden = false;
    byId("save-message").textContent = message(error);
    conflict = error.status === 409;
    byId("retry-save").hidden = conflict;
  }

  async function saveAll() {
    while (dirty || pending) {
      if (!pending) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const writeId = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
        // Preserve the exact request when retrying a lost acknowledgement.
        const data = snapshot();
        pending = { writeId, body: JSON.stringify({ action: "save", revision, writeId, data }) };
        lastScroll = data.position.scrollY;
        dirty = false;
      }
      try {
        const keepalive = document.hidden && pending.body.length < 64000 && new Blob([pending.body]).size < 64000;
        const result = await send(pending.body, keepalive);
        revision = result.revision;
        pending = null;
      } catch (error) {
        if (error.status === 413) {
          // Retry the latest (potentially smaller) state after removing data.
          pending = null;
          dirty = true;
        }
        if (error.status !== 401) throw error;
        const y = window.scrollY;
        const refreshed = await promptLogin("Please log in again to save your changes.");
        gate.hidden = true;
        planner.hidden = false;
        window.scrollTo(0, y);
        // The server checks the revision again, including an interrupted save.
        if (refreshed.revision !== revision && refreshed.writeId !== pending.writeId) {
          throw Object.assign(new Error("Conflict"), { status: 409 });
        }
        continue;
      }
      if (legacy) {
        try {
          if (localStorage.getItem(STORAGE_KEY) === legacy) localStorage.removeItem(STORAGE_KEY);
        } catch { /* The server copy has already been committed. */ }
        legacy = null;
      }
    }
    warning.hidden = true;
    status.classList.remove("has-error");
    status.textContent = "Saved";
    return true;
  }

  function flush() {
    clearTimeout(timer);
    if (conflict) return Promise.resolve(false);
    if (!saving) {
      saving = saveAll().catch((error) => {
        failed(error);
        return false;
      }).finally(() => { saving = null; });
    }
    return saving;
  }

  async function signOut() {
    if (leaving) return;
    // A click can arrive before the browser fires the last scroll event.
    if (window.scrollY !== lastScroll) changed();
    leaving = true;
    planner.inert = true;
    try {
      const saved = await flush();
      if (!saved && !window.confirm("Some edits could not be saved. Log out and discard those edits?")) return;
      await request("logout");
      channel?.postMessage("logout");
      invalidate();
    } catch {
      warning.hidden = false;
      byId("save-message").textContent = "Could not log out. Check your connection and press Log out again.";
    } finally {
      if (!planner.hidden) {
        planner.inert = false;
        leaving = false;
      }
    }
  }

  function start(getPosition) {
    readPosition = getPosition;
    gate.hidden = true;
    planner.hidden = false;
    installPasscodeForm();
    logout.onclick = signOut;
    byId("retry-save").onclick = flush;
    byId("save-copy").onclick = () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot())], { type: "application/json" }));
      link.download = `planner-${state.selectedDate}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    channel?.addEventListener("message", (event) => {
      if (event.data === "logout") invalidate();
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) invalidate();
    });
    // The template controls are re-created as selections change. Capture
    // edits before their handlers run, then read the final view on save.
    for (const type of ["click", "change", "input", "submit"]) {
      planner.addEventListener(type, (event) => {
        if (!event.target.closest(".session-bar")) changed();
      }, true);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && !leaving && (dirty || pending)) flush();
    });
    window.addEventListener("pagehide", () => {
      if (!leaving && (dirty || pending)) flush();
    });
    window.scrollTo(0, data?.position?.scrollY || 0);
    lastScroll = window.scrollY;
    window.addEventListener("scroll", () => {
      // A save warning can shift the document and fire a scroll by itself.
      if (warning.hidden && window.scrollY !== lastScroll) changed();
    }, { passive: true });
    // A visit from an empty browser must not block later legacy imports.
    if (legacy) {
      changed();
      flush();
    } else if (data === null) {
      status.textContent = "Ready";
    }
  }

  return { state, position: data?.position, start, changed };
}
