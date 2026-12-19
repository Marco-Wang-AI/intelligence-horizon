// The published HTML contains the entire issue. Scripts only enhance its controls.
const currentUrl = new URL(location.href);
const languageLinks = document.querySelectorAll(".lang-button");

function preserveTestMode(link) {
  if (link.hasAttribute("data-avatar-preview")) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || link.getAttribute("href").startsWith("#")) return;
  for (const name of ["test", "internal_test", "analytics", "utm_source"]) {
    if (name === "utm_source" && currentUrl.searchParams.get(name) !== "internal_test") continue;
    if (currentUrl.searchParams.has(name)) url.searchParams.set(name, currentUrl.searchParams.get(name));
  }
  link.href = url.href;
}

document.querySelectorAll("a[href]").forEach(preserveTestMode);
function syncLanguageLinks() {
  for (const link of languageLinks) {
    link.hash = location.hash;
  }
}
syncLanguageLinks();
window.addEventListener("hashchange", syncLanguageLinks);

function setupRadar(panel) {
  const beads = [...panel.querySelectorAll(".clock-bead")];
  const detail = panel.querySelector(".clock-event");
  let active = 0;
  let manualHoldUntil = 0;

  function choose(index) {
    active = index;
    beads.forEach((button, position) => {
      button.classList.toggle("active", position === active);
      button.setAttribute("aria-pressed", String(position === active));
    });
    const template = beads[active].nextElementSibling;
    detail.replaceChildren(template.content.cloneNode(true));
  }

  beads.forEach((bead, index) => {
    bead.addEventListener("click", () => {
      manualHoldUntil = Date.now() + 6000;
      choose(index);
      window.radarAnalytics?.track("radar_select");
    });
  });

  if (beads.length < 2) return;
  const mobile = matchMedia("(max-width: 540px) and (prefers-reduced-motion: no-preference)");
  let timer;
  let delay;
  function startSweep() {
    clearInterval(timer);
    clearTimeout(delay);
    if (!mobile.matches) return;
    timer = setInterval(() => {
      if (document.hidden || Date.now() < manualHoldUntil) return;
      delay = setTimeout(() => {
        if (Date.now() >= manualHoldUntil) choose((active + 1) % beads.length);
      }, 450);
    }, 2125);
  }
  mobile.addEventListener("change", startSweep);
  startSweep();
}
document.querySelectorAll(".clock-panel").forEach(setupRadar);

function collapseHistory(column, list) {
  const cards = [...column.querySelectorAll(".signal-card")];
  const earlier = cards.slice(4);
  if (!earlier.length) return;
  const button = document.createElement("button");
  button.className = "signal-more";
  button.type = "button";
  button.dataset.showSignals = column.dataset.target;
  function show(expanded) {
    for (const card of earlier) card.hidden = !expanded;
    button.textContent = expanded ? list.dataset.showLess : `${list.dataset.showMore} (${earlier.length})`;
    button.setAttribute("aria-expanded", String(expanded));
  }
  button.addEventListener("click", () => show(button.getAttribute("aria-expanded") !== "true"));
  column.querySelector(".signal-column-list").append(button);
  show(false);
}

// Use the public archive as the data source so the same links also work without JS.
async function loadArchive(url, list) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Archive unavailable");
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  const archive = template.content.querySelector("#signal-list");
  if (!archive) throw new Error("Missing archive list");
  for (const link of archive.querySelectorAll("a[href]")) {
    link.href = new URL(link.getAttribute("href"), response.url).href;
    preserveTestMode(link);
  }
  for (const image of archive.querySelectorAll("img")) {
    image.src = new URL(image.getAttribute("src"), response.url).href;
  }
  archive.querySelectorAll(".signal-column").forEach(column => collapseHistory(column, list));
  return [...archive.children];
}

function setupFilters(filters) {
  const issueTab = filters.querySelector("[data-signal-filter=issue]");
  const historyTab = filters.querySelector("[data-signal-filter=history]");
  const list = document.querySelector("#signal-list");
  const current = [...list.children];
  let archive;
  let requested = issueTab;

  async function select(tab) {
    requested = tab;
    const past = tab === historyTab;
    list.setAttribute("aria-busy", String(past));
    try {
      if (past) archive ??= loadArchive(historyTab.href, list);
      const columns = past ? await archive : current;
      if (requested !== tab) return;
      list.replaceChildren(...columns);
      for (const option of [issueTab, historyTab]) {
        if (option === tab) option.setAttribute("aria-current", "true");
        else option.removeAttribute("aria-current");
      }
      filters.querySelector("[data-issue-link]").hidden = past;
      filters.querySelector("[data-archive-link]").hidden = !past;
    } catch {
      if (requested === tab) location.assign(historyTab.href);
    } finally {
      if (requested === tab) list.removeAttribute("aria-busy");
    }
  }
  filters.addEventListener("click", event => {
    const tab = event.target.closest("[data-signal-filter]");
    if (!tab || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const hash = tab === historyTab ? "#history" : "#signals";
    if (location.hash !== hash) history.pushState(null, "", hash);
    syncLanguageLinks();
    select(tab);
  });
  function restoreFilter() {
    if (location.hash === "#history") {
      select(historyTab);
      document.querySelector("#signals").scrollIntoView({ behavior: "instant" });
    } else if (requested === historyTab) {
      select(issueTab);
    }
  }
  window.addEventListener("hashchange", restoreFilter);
  restoreFilter();
}
const filters = document.querySelector(".signal-filters");
if (filters) setupFilters(filters);

const copyLabel = document.querySelector("#avatar-copy-link").textContent;
function closeAvatarLightbox() {
  const lightbox = document.querySelector("#avatar-lightbox");
  if (!lightbox || lightbox.hidden) return;
  lightbox.hidden = true;
  document.body.classList.remove("modal-open");
  avatarReturnFocus?.focus();
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to a temporary text area for browsers that block clipboard writes.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

let avatarReturnFocus = null;
function openAvatarLightbox(trigger) {
  avatarReturnFocus = trigger;
  const lightbox = document.querySelector("#avatar-lightbox");
  const image = document.querySelector("#avatar-lightbox-image");
  const title = document.querySelector("#avatar-lightbox-title");
  const subtitle = document.querySelector("#avatar-lightbox-subtitle");
  const download = document.querySelector("#avatar-download");
  const copyButton = document.querySelector("#avatar-copy-link");
  const closeButton = document.querySelector(".avatar-lightbox-close");
  if (!lightbox || !image || !title || !subtitle || !download || !copyButton) return;

  const imageUrl = trigger.href;
  const name = trigger.dataset.avatarName || "Radar portrait";
  const label = trigger.dataset.avatarLabel || "";
  image.src = imageUrl;
  image.alt = name;
  title.textContent = name;
  subtitle.textContent = label;
  download.href = imageUrl;
  download.download = `${name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, "-").replace(/^-|-$/g, "") || "radar-avatar"}.png`;
  copyButton.textContent = copyLabel;
  lightbox.hidden = false;
  document.body.classList.add("modal-open");
  closeButton?.focus();
  window.radarAnalytics?.track("avatar_open");
}

function setupAvatarLightbox() {
  document.addEventListener("click", async (event) => {
    const closeTrigger = event.target.closest("[data-avatar-close]");
    if (closeTrigger) {
      closeAvatarLightbox();
      return;
    }

    const trigger = event.target.closest("[data-avatar-preview]");
    if (trigger) {
      event.preventDefault();
      event.stopPropagation();
      openAvatarLightbox(trigger);
      return;
    }

    const copyButton = event.target.closest("#avatar-copy-link");
    if (copyButton) {
      const image = document.querySelector("#avatar-lightbox-image");
      if (!image?.src) return;
      const copied = await copyTextToClipboard(image.src);
      if (copied) {
        window.radarAnalytics?.track("avatar_copy_success");
        copyButton.textContent = copyButton.dataset.copied;
        window.setTimeout(() => {
          copyButton.textContent = copyLabel;
        }, 1400);
      } else {
        copyButton.textContent = image.src;
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAvatarLightbox();
    const lightbox = document.querySelector("#avatar-lightbox");
    if (event.key === "Tab" && lightbox && !lightbox.hidden) {
      const controls = [...lightbox.querySelectorAll('button, a[href]')].filter((node) => node.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
}

setupAvatarLightbox();
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-survey]")) window.radarAnalytics?.track("survey_open");
  if (event.target.closest(".signal-card-source, .signal-references a, .clock-event-link, a.definition-source")) window.radarAnalytics?.track("source_open");
  if (event.target.closest("#avatar-download")) window.radarAnalytics?.track("avatar_download_click");
  if (event.target.closest('a[href="#pulse"]')) window.radarAnalytics?.track("vote_cta");
});
document.addEventListener("radar-analytics-ready", () => {
  const status = document.querySelector("#tracking-status");
  if (window.radarAnalytics?.enabled) status.textContent = status.dataset.enabled;
});
