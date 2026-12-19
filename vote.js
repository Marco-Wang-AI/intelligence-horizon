import { setupForecasts } from "./forecast.js?v=20261219-years";

// Anonymous ballots are independent of analytics and the archived survey.
const zh = document.documentElement.lang.startsWith("zh");
const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const query = new URLSearchParams(location.search);
const test = query.has("test") || query.get("internal_test") === "1" || query.get("utm_source") === "internal_test";
const endpoint = local ? "/votes" : !test && document.querySelector("script[data-endpoint]")?.dataset.endpoint;
const key = "intelligence-horizon.definition-voter.v1";
let readVersion = 0;
const labels = zh ? {
  vote: "投一票", selected: "✓ 已投", change: "改投", saving: "提交中", loading: "读取中",
  history: n => `共 ${n} 票`, votes: n => `${n} 票`, retry: "重试",
  failed: "未能确认本次投票。", unavailable: "暂时无法读取投票。", busy: "操作频繁，请稍后重试。",
  storage: "请允许浏览器保存网站数据，再试一次。",
} : {
  vote: "Vote", selected: "✓ Voted", change: "Switch", saving: "Saving…", loading: "Loading…",
  history: n => `${n} ${n === 1 ? "vote" : "votes"} total`, votes: n => `${n} ${n === 1 ? "vote" : "votes"}`,
  retry: "Retry", failed: "Could not confirm your vote.", unavailable: "Could not load votes.",
  busy: "Too many attempts. Please try again shortly.", storage: "Allow site storage and try again.",
};

// Only allocate the random key on the first vote or forecast. Never put it in a URL.
function voter(create) {
  try {
    let token = localStorage.getItem(key);
    if (!token && create) {
      token = crypto.randomUUID();
      localStorage.setItem(key, token);
    }
    return token;
  } catch {
    throw new Error("storage");
  }
}

async function request(token, change) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal,
      body: JSON.stringify({ token, ...change }),
    });
    if (!response.ok) throw new Error(response.status === 429 ? "limit" : "request");
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function ballot(card) {
  const target = card.dataset.ballot;
  const options = [...card.querySelectorAll("button[data-choice]")];
  const ids = options.map(option => option.dataset.choice);
  const status = card.querySelector("[data-vote-status]");
  const error = card.querySelector("[data-vote-error]");
  const undo = card.querySelector("[data-retract]");
  let choice = null;
  let pending = false;
  let ready = false;

  function display(result) {
    const counts = result.counts;
    const voted = result.choice !== null;
    // Refuse stale or incomplete responses if a new ballot is rolling out.
    if (voted && (!ids.includes(result.choice) || !counts || counts[result.choice] < 1 ||
        Object.keys(counts).length !== ids.length ||
        ids.some(id => !Number.isSafeInteger(counts[id]) || counts[id] < 0))) throw new Error("invalid");
    choice = result.choice;
    const total = voted ? ids.reduce((n, id) => n + counts[id], 0) : 0;
    status.textContent = voted ? labels.history(total) : "";
    undo.hidden = !voted;
    for (const button of options) {
      const id = button.dataset.choice;
      const selected = choice === id;
      const row = button.closest("li");
      const action = button.querySelector(".vote-action");
      const count = row.querySelector(".vote-count");
      const track = row.querySelector(".vote-track");
      button.setAttribute("aria-pressed", String(selected));
      button.disabled = false;
      action.hidden = false;
      action.textContent = selected ? labels.selected : voted ? labels.change : labels.vote;
      count.hidden = track.hidden = !voted;
      const percentage = voted ? counts[id] * 100 / total : 0;
      count.textContent = voted ? `${labels.votes(counts[id])} · ${Math.round(percentage)}%` : "";
      track.firstElementChild.style.width = percentage + "%";
    }
    ready = true;
    error.hidden = true;
  }

  function fail(reason, retry, anchor) {
    const message = reason.message === "storage" ? labels.storage :
      reason.message === "limit" ? labels.busy : anchor ? labels.failed : labels.unavailable;
    const again = document.createElement("button");
    again.type = "button";
    again.textContent = labels.retry;
    again.onclick = retry;
    error.replaceChildren(message, " ", again);
    const row = anchor?.closest("li");
    if (row) row.append(error);
    else card.querySelector(".ballot-header").after(error);
    error.hidden = false;
  }

  async function save(next, button) {
    if (!ready || pending || next === choice) return;
    pending = true;
    readVersion++;
    card.setAttribute("aria-busy", "true");
    error.hidden = true;
    const action = button.querySelector(".vote-action") || button;
    const previous = action.textContent;
    action.textContent = labels.saving;
    try {
      const data = await request(voter(true), { target, choice: next });
      if (data[target]?.choice !== next) throw new Error("unconfirmed");
      const old = choice;
      display(data[target]);
      if (!next) options[ids.indexOf(old)]?.focus({ preventScroll: true });
    } catch (cause) {
      action.textContent = previous;
      fail(cause, () => save(next, button), button);
    } finally {
      if (button === undo) undo.textContent = previous;
      pending = false;
      card.removeAttribute("aria-busy");
    }
  }

  for (const button of options) button.onclick = () => save(button.dataset.choice, button);
  undo.onclick = () => save(null, undo);
  return {
    get pending() { return pending; },
    loading() { if (!ready) status.textContent = labels.loading; },
    restore(data) {
      if (!pending) display(data[target]);
    },
    failed(reason) {
      if (!ready) status.textContent = "";
      if (!pending) fail(reason, restore);
    },
  };
}

const ballots = [...document.querySelectorAll("[data-ballot]")].map(ballot);
const forecasts = endpoint && setupForecasts({
  zh,
  retry: restore,
  async submit(years) {
    readVersion++;
    const data = await request(voter(true), { forecasts: years });
    return data.forecasts;
  },
});
async function restore() {
  if (forecasts.pending || ballots.some(panel => panel.pending)) return;
  // A read that started before a new vote must not overwrite its confirmation.
  const version = ++readVersion;
  ballots.forEach(panel => panel.loading());
  try {
    const token = voter(false);
    const empty = { choice: null, counts: null };
    const blank = { year: null, count: 0, median: null };
    const data = token ? await request(token) : { agi: empty, asi: empty, forecasts: { agi: blank, asi: blank } };
    if (version === readVersion) {
      ballots.forEach(panel => panel.restore(data));
      forecasts.restore(data);
    }
  } catch (reason) {
    if (version === readVersion) {
      ballots.forEach(panel => panel.failed(reason));
      forecasts.failed();
    }
  }
}

// Keep the original swipe gesture and also make the other question discoverable.
for (const button of document.querySelectorAll("[data-switch-ballot]")) {
  button.hidden = false;
  button.onclick = () => {
    const next = document.querySelector(`[data-ballot="${button.dataset.switchBallot}"]`);
    const current = button.closest("[data-ballot]");
    const left = next.getBoundingClientRect().left - current.getBoundingClientRect().left;
    current.parentElement.scrollBy({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    next.querySelector("h3").focus({ preventScroll: true });
  };
}

if (endpoint) {
  const prompt = document.querySelector("[data-vote-prompt]");
  prompt.textContent = prompt.dataset.votePrompt;
  restore();
  window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) restore(); });
}
