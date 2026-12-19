import { copy } from "./content.mjs";

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function signalDirection(meters) {
  if (meters === 0) return "neutral";
  return meters > 0 ? "farther" : "closer";
}

function eventTimeValue(event) {
  if (!event?.date || event.date === "Always") return -Infinity;
  const parts = String(event.date).split("-").map(Number);
  const year = Number.isFinite(parts[0]) ? parts[0] : 0;
  const month = Number.isFinite(parts[1]) ? parts[1] : 12;
  return year * 10000 + month * 100 + (parts[2] || 1);
}

export function sortedEvents(events) {
  return events
    .slice()
    .sort((a, b) => eventTimeValue(b) - eventTimeValue(a) || Math.abs(b.deltaMeters) - Math.abs(a.deltaMeters));
}

export function formatDate(value, language, options = { dateStyle: "medium" }) {
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en", {
    ...options, timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

const evidenceLabels = {
  independent: { zh: "独立评测 / 调查", en: "Independent evaluation / investigation" },
  official: { zh: "官方披露", en: "Company report" },
  paper: { zh: "公开论文与形式化", en: "Paper & formalization" },
  opinion: { zh: "专家观点", en: "Expert view" },
  report: { zh: "公开报道", en: "Published report" },
};

export function evidenceLabel(item, language) {
  const kind = item.evidence || (/prediction|caution|warning|agency|acceleration/.test(item.category) ? "opinion" : "report");
  return (evidenceLabels[kind] || evidenceLabels.report)[language];
}

export function components({ language, root, pulse, events, definitions, fiction }) {
  const t = copy[language];
  const asset = (path) => escapeHtml(root + path.replace(/^\.\//, ""));
  const supersededSignalIds = new Set(events.map(item => item.supersedes).filter(Boolean));

  function formatDelta(item) {
    if (item.kind === "forecast") return escapeHtml(item.forecastLabel[language]);
    const meters = item.deltaMeters;
    if (!Number.isFinite(meters) || meters === 0) return t.observation;
    if (language === "zh") {
      const distance = `${Math.abs(meters)} 米`;
      return meters > 0 ? `远离 ${distance}` : `靠近 ${distance}`;
    }
    const distance = `${Math.abs(meters)}m`;
    return meters > 0 ? `${distance} farther` : `${distance} closer`;
  }

  function personaDisplayName(persona, fallback = "") {
    if (!persona) return fallback;
    return language === "zh" ? persona.nameZh || persona.name || fallback : persona.name || fallback;
  }

  function clockEventMarkup(item) {
    const persona = item.persona || {};
    const personaName = personaDisplayName(persona, item.target);
    const content = `
      <p class="clock-event-kicker">${item.date} · ${escapeHtml(personaName)}</p>
      <strong>${escapeHtml(item.title[language])}</strong>
      <span class="pill delta ${signalDirection(item.deltaMeters)}">${formatDelta(item)}</span>
    `;
    if (!item.source?.url) return content;
    return `<a class="clock-event-link" href="${escapeHtml(item.source.url)}" target="_blank" rel="noreferrer" aria-label="${escapeHtml(item.title[language])} · ${t.signalSourceLabel}: ${escapeHtml(item.source.name)}">${content}</a>`;
  }

  function radarEventsForTarget(target) {
    // The radar is portrait-led; institution-only research remains in the log.
    const seenPortraits = new Set();
    const currentForecast = (item) => item.kind === "forecast" && pulse?.selectedSignals?.includes(item.id);
    const ranked = sortedEvents(events).sort((a, b) => Number(currentForecast(b)) - Number(currentForecast(a)));
    return ranked.filter((item) => {
      if (supersededSignalIds.has(item.id) || item.target !== target || item.date === "Always" || item.kind === "observation" || !item.persona?.image) return false;
      if (seenPortraits.has(item.persona.image)) return false;
      seenPortraits.add(item.persona.image);
      return true;
    }).slice(0, 4);
  }

  function clock(target) {
    const positions = [{ x: 74, y: 27 }, { x: 70, y: 71 }, { x: 25, y: 76 }, { x: 22, y: 38 }];
    const items = radarEventsForTarget(target);
    const beads = items.map((item, index) => {
      const {x, y} = positions[index];
      const person = escapeHtml(personaDisplayName(item.persona, item.target));
      return `
        <button type="button" class="clock-bead ${index === 0 ? "active" : ""} ${signalDirection(item.deltaMeters)}"
          data-event-id="${item.id}" aria-pressed="${index === 0}"
          style="--bead-index: ${index}; --bead-x: ${x}%; --bead-y: ${y}%; --distance-shift: ${x <= 25 ? "14px" : "0px"}"
          aria-label="${item.date} ${person}" title="${item.date} · ${person} · ${formatDelta(item)}">
          <img src="${asset(item.persona.image)}" alt="" />
          <span class="clock-bead-distance">${formatDelta(item)}</span>
        </button>
        <template>${clockEventMarkup(item)}</template>`;
    }).join("");
    return { beads, detail: items.length ? clockEventMarkup(items[0]) : t.clockEventHint };
  }

  function signalCard(item, linkPrefix) {
    const persona = item.persona || {};
    const sourceUrl = item.source?.url ? escapeHtml(item.source.url) : "";
    const sourceName = escapeHtml(item.source?.name || t.signalSourceLabel);
    const personaName = personaDisplayName(persona, item.title[language] || item.target);
    const avatarLabel = `${t.avatarPreviewLabel}: ${personaName}`;
    const avatarFullSrc = persona.imageFull || persona.image;
    const avatarMarkup = persona.image
      ? `<a
          class="signal-avatar has-image ${persona.tone || ""} avatar-${persona.avatar || "default"}"
          href="${asset(avatarFullSrc)}"
          data-avatar-preview
          data-avatar-name="${escapeHtml(personaName)}"
          data-avatar-label="${escapeHtml(persona.nickname?.[language] || item.title[language] || "")}"
          aria-label="${escapeHtml(avatarLabel)}"
        >
          <img src="${asset(persona.image)}" alt="" loading="lazy" />
          <span>${escapeHtml(persona.initials || item.target)}</span>
        </a>`
      : `<div class="signal-avatar institution-mark ${persona.tone || ""}" aria-hidden="true">
          <span>${escapeHtml(persona.initials || item.target)}</span>
        </div>`;
    const references = (item.sources || []).map(({ name, url }) =>
      `<li><a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(name)}</a></li>`
    ).join("");
    const content = `
        <a class="signal-date" href="${linkPrefix}#${item.id}" title="${t.permalink}" aria-label="${item.date} · ${t.permalink} · ${escapeHtml(item.title[language])}">
          <time datetime="${item.date}"><span class="date-year">${item.date.slice(0, 4)}</span><span class="date-separator">-</span>${item.date.slice(5)}</time>
        </a>
        ${avatarMarkup}
        <div class="signal-card-body">
          ${
            personaName
              ? `<p class="signal-person">${escapeHtml(personaName)}<span>${escapeHtml(persona.nickname?.[language] || "")}</span></p>`
              : ""
          }
          <strong>${escapeHtml(item.title[language])}</strong>
          <p>${escapeHtml(item.body[language])}</p>
          <span class="evidence-label">${escapeHtml(evidenceLabel(item, language))}</span>
          ${item.caveat ? `<details class="signal-evidence"><summary>${t.evidenceBoundary}</summary><p>${escapeHtml(item.caveat[language])}</p>${references ? `<ul class="signal-references">${references}</ul>` : ""}<small>${t.checkedOn} ${item.checkedOn}</small></details>` : ""}
          <div class="signal-meta">
            <span class="pill">${escapeHtml(item.target)}</span>
            <span class="pill">${t.editorialConfidence} ${escapeHtml(item.confidence[language])}</span>
            ${sourceUrl ? `<span class="signal-source">${t.signalSourceLabel} · ${sourceName}</span>` : ""}
          </div>
        </div>
        <span class="pill delta ${signalDirection(item.deltaMeters)}">${formatDelta(item)}</span>
    `;
    return sourceUrl
      ? `<article id="${item.id}" data-signal-id="${item.id}" class="signal-card signal-card-linked ${item.kind === "observation" ? "observation" : ""}">${content}<a class="signal-card-source" href="${sourceUrl}" target="_blank" rel="noreferrer" aria-label="${escapeHtml(item.title[language])} · ${t.signalSourceLabel}: ${sourceName}"><span class="visually-hidden">${sourceName}</span></a></article>`
      : `<article class="signal-card">${content}</article>`;
  }

  function signals(records, linkPrefix = "") {
    const columns = ["AGI", "ASI"].map((target) => {
      const items = records.filter((item) => item.target === target);
      if (!items.length) return "";
      const label = target === "AGI" ? t.agiSignalsLabel : t.asiSignalsLabel;
      return `
        <section class="signal-column" data-target="${target}" aria-label="${label}">
          <div class="signal-column-heading"><strong>${label}</strong></div>
          <div class="signal-column-list">${items.map(item => signalCard(item, linkPrefix)).join("")}</div>
        </section>`;
    }).join("");
    return columns || `<p class="empty-signals">${t.emptySignals}</p>`;
  }

  function timeline() {
    return fiction
      .map(
        (item) => `
          <article class="fiction-item" tabindex="0">
            <span class="fiction-symbol ${item.symbol || ""}" aria-hidden="true"></span>
            <span class="fiction-year">${item.year}</span>
            <strong>${escapeHtml(language === "zh" ? item.workZh || item.work : item.work)}</strong>
            <small>${escapeHtml(item.ai)}</small>
            <div class="fiction-detail">
              <p class="panel-label">${escapeHtml(item.title[language])}</p>
              <p>${escapeHtml(item.summary[language])}</p>
              <a href="${escapeHtml(item.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.source.name)}</a>
            </div>
          </article>`,
      )
      .join("");
  }

  // Keep a fixed order regardless of live results. The site's own definition
  // appears once, in the same list as the other choices.
  function definitionList(type) {
    return [...definitions[type]].sort((a, b) => Number(!!b.current) - Number(!!a.current))
      .map(definition => {
        const name = escapeHtml(definition.author?.[language] || definition.author?.en || t.anonymousAuthor);
        const source = definition.source?.url
          ? `<a class="definition-source" href="${escapeHtml(definition.source.url)}" target="_blank" rel="noreferrer" aria-label="${name} · ${t.definitionSource}">${name} <span aria-hidden="true">↗</span></a>`
          : name;
        return `<li>
              <button class="definition-entry" type="button" data-choice="${definition.id}" aria-pressed="false" disabled>
                <span class="definition-copy">${escapeHtml(definition.text[language])}</span>
                <span class="vote-action" hidden></span>
              </button>
              <div class="definition-meta">
                ${source}
                ${definition.current ? `<span class="current-definition">${t[type + "DefinitionTitle"]}</span>` : ""}
                <span class="vote-count" hidden></span>
              </div>
              <div class="vote-track" hidden aria-hidden="true"><span></span></div>
            </li>`;
      }).join("");
  }

  function surveyHistory() {
    return ["agi", "asi"].map(type => {
      const rows = [...definitions[type]].sort((a, b) => b.votes - a.votes).map(entry => {
        const name = escapeHtml(entry.author?.[language] || entry.author?.en || t.anonymousAuthor);
        const unit = language === "en" && entry.votes === 1 ? "vote" : t.votesLabel;
        const percent = pulse.definitionBallot.responses ? Math.round(100 * entry.votes / pulse.definitionBallot.responses) : 0;
        return `<li><span>${name}</span> <strong>${entry.votes} ${unit} · ${percent}%</strong></li>`;
      });
      return `<div><strong>${type.toUpperCase()}</strong><ul>${rows.join("")}</ul></div>`;
    }).join("");
  }

  function publicYear(target) {
    const forecast = pulse.publicForecast;
    const verified = forecast?.status === "verified" && forecast.responses > 0 && Number.isFinite(forecast[target]);
    return verified ? Math.round(forecast[target]) : "—";
  }

  return { clock, signals, timeline, definitionList, surveyHistory, publicYear };
}
