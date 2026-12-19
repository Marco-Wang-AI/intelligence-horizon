import { copy } from "./content.mjs";
import { renderHome } from "./home.mjs";
import { components, escapeHtml, formatDate } from "./render.mjs";

function pageMetadata({ siteUrl, route, language, locale, title, description, records, issue, current }) {
  const en = siteUrl + route;
  const zh = siteUrl + "zh/" + route;
  const url = language === "zh" ? zh : en;
  const signalPage = route ? url : `${url}issues/${current.date}/`;
  const image = siteUrl + "assets/social/og-card.png";
  const data = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    url, name: title, description, inLanguage: locale,
    isPartOf: { "@type": "WebSite", name: "AGI Radar / AGI 小雷达", url: siteUrl },
    datePublished: issue?.date,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: records.map((item, index) => ({
        "@type": "ListItem", position: index + 1,
        item: {
          "@type": "CreativeWork",
          name: item.title[language],
          url: signalPage + "#" + item.id,
          citation: [item.source, ...(item.sources || [])].map(source => source.url),
        },
      })),
    },
  };
  return `<title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" hreflang="en" href="${en}" />
    <link rel="alternate" hreflang="zh-CN" href="${zh}" />
    <link rel="alternate" hreflang="x-default" href="${en}" />
    <link rel="alternate" type="text/markdown" href="index.md" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${image}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${image}" />
    <script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
}

function renderLog({ issue, issues, language, t, home, ui, records }) {
  const isZh = language === "zh";
  const title = issue ? formatDate(issue.date, language) : t.archiveHeading;
  const issueLinks = issues.map(({ date }) =>
    `<a href="${home}issues/${date}/"><time datetime="${date}">${formatDate(date, language)}</time></a>`
  ).join("");
  const overview = issue
    ? `<p class="issue-years">${isZh ? "本期参考年份" : "Editorial reference years"} · AGI ${issue.baseline.agi} · ASI ${issue.baseline.asi}</p>`
    : `<nav class="issue-list" aria-label="${t.browseIssues}"><span>${t.browseIssues}</span>${issueLinks}</nav>`;
  return `
      <section class="content-band archive-page" aria-labelledby="log-title">
        <div class="section-heading">
          <p class="eyebrow">${t.heroTitle} / ${t.issueHeading}</p>
          <h1 id="log-title">${title}</h1>
          ${overview}
          <details class="method-note"><summary>${t.methodologyTitle}</summary><p>${t.methodologyCopy}</p></details>
        </div>
        <nav class="log-nav">
          <a href="${home}#signals">← ${t.returnHome}</a>
          ${issue ? `<a href="${home}archive/">${t.filterHistory}</a>` : ""}
          <a class="log-link" href="index.md" type="text/markdown">Markdown</a>
        </nav>
        <div class="signal-list" id="signal-list">${ui.signals(records)}</div>
      </section>`;
}

export function renderPage(data, language, route, issue) {
  const { siteUrl, current, history, issues } = data;
  const zh = language === "zh";
  const locale = zh ? "zh-CN" : "en";
  const t = copy[language];
  const prefix = zh ? "zh/" : "";
  const root = "../".repeat((prefix + route).split("/").length - 1) || "./";
  const enPath = root + route;
  const zhPath = root + "zh/" + route;
  const home = route ? root + prefix : "";
  const ui = components({ ...data, language, root });
  const records = issue ? issue.events : route ? history : current.events;
  let title = zh ? "AGI 小雷达 | AGI 与 ASI 时间预测和研究进展" : "AGI Radar | AGI and ASI forecasts and research";
  let description = t.description;
  if (issue) {
    title = `${t.heroTitle} · ${formatDate(issue.date, language)}`;
    description = issue.events.slice(0, 3).map(item => item.title[language]).join(" · ") || t.description;
  } else if (route) {
    title = `${t.archiveHeading} | ${t.heroTitle}`;
    description = zh ? "按日期回看 AGI 与 ASI 的研究进展、人物判断和原始出处。" :
      "Explore earlier AGI and ASI forecasts, research milestones and their original sources by date.";
  }
  const metadata = pageMetadata({ siteUrl, route, language, locale, title, description, records, issue, current });
  const body = route
    ? renderLog({ issue, issues, language, t, home, ui, records })
    : renderHome({ pulse: data.pulse, current, language, t, ui });
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${metadata}
    <link rel="describedby" type="text/plain" href="${root}llms.txt" />
    <script>
      // Route pre-existing query links before initializing the analytics beacon.
      (() => {
        const url = new URL(location.href);
        const lang = url.searchParams.get("lang");
        if (!["en", "zh"].includes(lang)) return;
        url.searchParams.delete("lang");
        if (lang !== "${language}") {
          const target = new URL(lang === "zh" ? "${zhPath}" : "${enPath}", url);
          target.search = url.search;
          target.hash = url.hash;
          location.replace(target);
        } else {
          history.replaceState(null, "", url);
        }
      })();
    </script>
    <!-- Cloudflare Web Analytics; disabled for internal test links. -->
    <script>
      (() => {
        const params = new URLSearchParams(window.location.search);
        if (params.has("lang")) return;
        const isInternalTest =
          !["https:", "http:"].includes(location.protocol) ||
          ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) ||
          params.has("test") ||
          params.get("internal_test") === "1" ||
          params.get("utm_source") === "internal_test";

        if (isInternalTest || navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true || params.get("analytics") === "off") {
          document.documentElement.dataset.analytics = "off";
          document.addEventListener("DOMContentLoaded", () => {
            const badge = document.createElement("div");
            badge.className = "test-mode-badge";
            badge.textContent = "Analytics test mode";
            document.body.appendChild(badge);
          });
          return;
        }

        const beacon = document.createElement("script");
        beacon.defer = true;
        beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
        beacon.dataset.cfBeacon = '{"token":"ea422e77b6584bcb885e4d849419b080"}';
        document.head.appendChild(beacon);
      })();
    </script>
    <link rel="stylesheet" href="${root}styles.css?v=20261219-years" />
    <script type="module" src="${root}analytics.js?v=20260907"></script>
  </head>
  <body>
    <header class="topbar" aria-label="${t.heroTitle}">
      <a class="brand" href="${home}#top" aria-label="${t.returnHome}">
        <span class="brand-mark" aria-hidden="true"></span>
        <span>
          <strong>AGI Radar</strong>
          <small>AGI 小雷达</small>
        </span>
      </a>
      <nav class="nav-links" aria-label="${zh ? "主导航" : "Primary navigation"}">
        <a href="${home}#definitions" data-i18n="navDefinitions">${t.navDefinitions}</a>
        <a href="${home}#signals" data-i18n="navSignals">${t.navSignals}</a>
        <a href="${home}#fiction" data-i18n="navFiction">${t.navFiction}</a>
        <a href="${home}#pulse" data-i18n="navPulse">${t.navPulse}</a>
        <a href="${home}#open" data-i18n="navOpen">${t.navOpen}</a>
      </nav>
      <div class="language-switch" aria-label="${zh ? "语言" : "Language"}">
        <a class="lang-button${zh ? "" : " active"}" lang="en" data-lang="en" href="${enPath}"${zh ? "" : ' aria-current="page"'}>EN</a>
        <a class="lang-button${zh ? " active" : ""}" lang="zh-CN" data-lang="zh" href="${zhPath}"${zh ? ' aria-current="page"' : ""}>中文</a>
      </div>
    </header>

    <main id="top">${body}
    </main>

    <footer>
      <span>AGI Radar / AGI 小雷达</span>
      <span data-i18n="footer">${t.footer}</span>
    </footer>

    <div class="avatar-lightbox" id="avatar-lightbox" hidden>
      <button class="avatar-lightbox-backdrop" type="button" data-avatar-close aria-label="${t.avatarClose}"></button>
      <section
        class="avatar-lightbox-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-lightbox-title"
      >
        <button class="avatar-lightbox-close" type="button" data-avatar-close aria-label="${t.avatarClose}">
          <span aria-hidden="true">×</span>
        </button>
        <img id="avatar-lightbox-image" alt="" />
        <div class="avatar-lightbox-copy">
          <p class="eyebrow" data-i18n="avatarPreviewEyebrow">${t.avatarPreviewEyebrow}</p>
          <h2 id="avatar-lightbox-title">Radar portrait</h2>
          <p id="avatar-lightbox-subtitle"></p>
          <div class="avatar-lightbox-actions">
            <button class="secondary-action" type="button" id="avatar-copy-link" data-copied="${t.avatarCopied}" data-i18n="avatarCopyLink">${t.avatarCopyLink}</button>
            <a class="primary-action" id="avatar-download" href="#" download data-i18n="avatarDownload">${t.avatarDownload}</a>
          </div>
        </div>
      </section>
    </div>

    <section class="privacy-note">
      <details><summary data-i18n="privacyTitle">${t.privacyTitle}</summary><p>${t.votePrivacy}</p><p data-i18n="privacyCopy">${t.privacyCopy}</p><p id="tracking-status" data-enabled="${t.trackingOn}">${t.trackingOff}</p></details>
    </section>
    <script src="${root}app.js?v=20261219-vote"></script>
    ${route ? "" : `<script type="module" src="${root}vote.js?v=20261219-years" data-endpoint="${escapeHtml(data.voteEndpoint || "")}"></script>`}
  </body>
</html>
`;
}
