import { surveyLinks } from "./content.mjs";
import { formatDate } from "./render.mjs";

export function renderHome({ pulse, current, language, t, ui }) {
  const zh = language === "zh";
  const agi = ui.clock("AGI");
  const asi = ui.clock("ASI");
  const issuePath = `issues/${current.date}/`;
  const nextIssueLabel = pulse.reviewLabels?.[pulse.nextReview]?.[language] || t.nextIssueLabel;
  const currentIssueDate = formatDate(pulse.reviewedOn, language);
  const nextIssueDate = formatDate(pulse.nextReview, language);
  const shortDate = (value) => formatDate(value, language, { month: "short", day: "numeric" });
  const mobileUpdateSummary = zh
    ? `本期 ${shortDate(pulse.reviewedOn)} · ${nextIssueLabel} ${shortDate(pulse.nextReview)}`
    : `${shortDate(pulse.reviewedOn)} issue · ${nextIssueLabel} ${shortDate(pulse.nextReview)}`;
  const ballot = pulse.definitionBallot;
  const ballotText = zh
    ? `历史问卷 · ${ballot.responses} 份答卷 · ${formatDate(ballot.asOf, language)}核验`
    : `Past survey · ${ballot.responses} responses · Verified ${formatDate(ballot.asOf, language)}`;

  function yearComparison(target) {
    const note = target === "agi" ? t.agiNote : t.asiNote(ballot.responses);
    return `<dl class="clock-compare" data-years="${target}">
            <div>
              <dt data-i18n="expertLabel">${t.expertLabel}</dt>
              <dd id="${target}-expert">${pulse.baseline[target]}</dd>
            </div>
            <div data-survey-year>
              <dt data-i18n="publicLabelShort">${t.publicLabelShort}</dt>
              <dd id="${target}-public">${ui.publicYear(target)}</dd>
            </div>
            <div data-site-year hidden>
              <dt>${zh ? "站内中位数" : "Site median"}</dt>
              <dd data-median>—</dd>
            </div>
            <div data-personal-year hidden>
              <dt>${zh ? "你的预测" : "Your year"}</dt>
              <dd><button type="button" data-forecast-open="${target}" aria-haspopup="dialog"><span data-own-year="${target}">${zh ? "填年份" : "Add year"}</span><span aria-hidden="true"> →</span></button></dd>
            </div>
          </dl>
          <a class="radar-vote-link" href="#pulse" data-i18n="radarVoteCta">${t.radarVoteCta}</a>
          <p class="panel-note" data-year-note="${target}">${note}</p>`;
  }

  function yearField(type) {
    const name = type.toUpperCase();
    return `<div class="forecast-field">
          <label for="forecast-${type}">${name} <span>${t[type + "Expansion"]}</span></label>
          <div class="year-box">
            <input id="forecast-${type}" name="${type}" type="text" inputmode="numeric" pattern="[1-9][0-9]{3}" placeholder="${zh ? "四位年份" : "YYYY"}" autocomplete="off" aria-describedby="forecast-error" />
            <button type="button" data-forecast-clear="${type}" aria-label="${zh ? "清除" + name + "预测" : "Clear " + name + " forecast"}" hidden>×</button>
          </div>
        </div>`;
  }

  return `
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-art" aria-hidden="true"></div>
        <div class="hero-overlay"></div>
        <div class="hero-content">
          <p class="eyebrow" data-i18n="eyebrow">${t.eyebrow}</p>
          <h1 id="hero-title" data-i18n="heroTitle">${t.heroTitle}</h1>
          <p class="hero-copy" data-i18n="heroCopy">${t.heroCopy}</p>
          <div class="hero-actions">
            <a class="primary-action" href="#pulse" data-forecast-open="both" data-i18n="voteCta">${t.voteCta}</a>
            <a class="secondary-action" href="#signals" data-i18n="signalsCta">${t.signalsCta}</a>
          </div>
        </div>
      </section>

      <section class="dashboard" aria-label="${zh ? "AGI 和 ASI 雷达" : "AGI and ASI radar dashboard"}">
        <div class="radar-status" aria-label="${t.updateCadence}">
          <span class="status-cadence">
            <i aria-hidden="true"></i>
            <strong data-i18n="updateCadence">${t.updateCadence}</strong>
            <small data-i18n="reviewSchedule">${t.reviewSchedule}</small>
          </span>
          <span>
            <small data-i18n="currentIssueLabel">${t.currentIssueLabel}</small>
            <time datetime="${pulse.reviewedOn}" data-i18n="currentIssueDate">${currentIssueDate}</time>
          </span>
          <span>
            <small data-i18n="nextIssueLabel">${nextIssueLabel}</small>
            <time datetime="${pulse.nextReview}" data-i18n="nextIssueDate">${nextIssueDate}</time>
          </span>
        </div>
        <div class="radar-track">
        <article class="clock-panel agi">
          <div class="clock-heading">
            <p class="panel-label">
              <span data-i18n="agiLabel">${t.agiLabel}</span>
              <em data-i18n="agiExpansion">${t.agiExpansion}</em>
            </p>
            <p data-i18n="agiRadarHint">${t.agiRadarHint}</p>
          </div>
          <p class="panel-update-mobile">
            <strong data-i18n="updateCadence">${t.updateCadence}</strong> · <span data-i18n="reviewSchedule">${t.reviewSchedule}</span><br />
            <span data-i18n="mobileUpdateSummary">${mobileUpdateSummary}</span>
          </p>
          <div class="signal-radar" style="--progress: 62%">
            <span class="radar-ring outer" aria-hidden="true"></span>
            <span class="radar-ring middle" aria-hidden="true"></span>
            <span class="radar-ring inner" aria-hidden="true"></span>
            <span class="radar-axis horizontal" aria-hidden="true"></span>
            <span class="radar-axis vertical" aria-hidden="true"></span>
            <span class="radar-sweep" aria-hidden="true"></span>
            <div class="radar-core">
              <small data-i18n="expertLabel">${t.expertLabel}</small>
              <h2 id="agi-date">${pulse.baseline.agi}</h2>
            </div>
            <div class="clock-beads" id="agi-beads" aria-label="${t.agiSignalsLabel}">${agi.beads}</div>
          </div>
          <div class="clock-key">
            <span><i class="position"></i><b data-i18n="clockPositionLabel">${t.clockPositionLabel}</b></span>
            <span><i class="closer"></i><b data-i18n="clockKeyEarlier">${t.clockKeyEarlier}</b></span>
            <span><i class="farther"></i><b data-i18n="clockKeyLater">${t.clockKeyLater}</b></span>
            <span><i class="neutral"></i><b data-i18n="filterPeople">${t.filterPeople}</b></span>
          </div>
          <div class="clock-event" id="agi-clock-event" aria-live="polite">${agi.detail}</div>
          ${yearComparison("agi")}
          <div class="movement faster">
            <span data-i18n="agiMove">${t.agiMove}</span>
          </div>
        </article>

        <article class="clock-panel asi">
          <div class="clock-heading">
            <p class="panel-label">
              <span data-i18n="asiLabel">${t.asiLabel}</span>
              <em data-i18n="asiExpansion">${t.asiExpansion}</em>
            </p>
            <p data-i18n="asiRadarHint">${t.asiRadarHint}</p>
          </div>
          <div class="signal-radar" style="--progress: 38%">
            <span class="radar-ring outer" aria-hidden="true"></span>
            <span class="radar-ring middle" aria-hidden="true"></span>
            <span class="radar-ring inner" aria-hidden="true"></span>
            <span class="radar-axis horizontal" aria-hidden="true"></span>
            <span class="radar-axis vertical" aria-hidden="true"></span>
            <span class="radar-sweep" aria-hidden="true"></span>
            <div class="radar-core">
              <small data-i18n="expertLabel">${t.expertLabel}</small>
              <h2 id="asi-date">${pulse.baseline.asi}</h2>
            </div>
            <div class="clock-beads" id="asi-beads" aria-label="${t.asiSignalsLabel}">${asi.beads}</div>
          </div>
          <div class="clock-key">
            <span><i class="position"></i><b data-i18n="clockPositionLabel">${t.clockPositionLabel}</b></span>
            <span><i class="closer"></i><b data-i18n="clockKeyEarlier">${t.clockKeyEarlier}</b></span>
            <span><i class="farther"></i><b data-i18n="clockKeyLater">${t.clockKeyLater}</b></span>
            <span><i class="neutral"></i><b data-i18n="filterPeople">${t.filterPeople}</b></span>
          </div>
          <div class="clock-event" id="asi-clock-event" aria-live="polite">${asi.detail}</div>
          ${yearComparison("asi")}
          <div class="movement slower">
            <span data-i18n="asiMove">${t.asiMove}</span>
          </div>
        </article>
        </div>
        <p class="radar-unit-note" data-i18n="radarUnitNote">${t.radarUnitNote}</p>
        <details class="method-note"><summary data-i18n="methodologyTitle">${t.methodologyTitle}</summary><p data-i18n="methodologyCopy">${t.methodologyCopy}</p></details>
      </section>

      <dialog id="forecast-dialog" aria-labelledby="forecast-heading" aria-describedby="forecast-intro">
        <form id="forecast-form" novalidate>
          <button type="button" id="forecast-close" aria-label="${zh ? "关闭" : "Close"}">×</button>
          <p class="eyebrow">${zh ? "年份预测" : "Your forecast"}</p>
          <h2 id="forecast-heading">${zh ? "AGI、ASI 何时到来？" : "When will they arrive?"}</h2>
          <p id="forecast-intro">${zh ? "可以只填一项，之后随时修改或撤回。" : "Enter either year or both. You can edit or withdraw later."}</p>
          ${yearField("agi")}
          ${yearField("asi")}
          <p id="forecast-error" role="alert" hidden></p>
          <p id="forecast-removal" role="status" hidden></p>
          <button type="submit" class="primary-action" id="forecast-save">${zh ? "保存预测" : "Save forecast"}</button>
        </form>
      </dialog>
      <div id="forecast-feedback" role="status" hidden></div>

      <section class="definitions-section" id="definitions" aria-labelledby="definitions-title">
        <div class="section-heading">
          <p class="eyebrow" data-i18n="definitionsEyebrow">${t.definitionsEyebrow}</p>
          <h2 id="definitions-title" data-i18n="definitionsTitle">${t.definitionsTitle}</h2>
          <p class="definition-update-note" data-i18n="definitionUpdateNote" data-vote-prompt="${t.quickVote}">${t.definitionUpdateNote}</p>
        </div>
        <div class="definition-grid">
          ${["agi", "asi"].map(type => `<article class="definition-card" data-ballot="${type}" aria-labelledby="${type}-ballot-title">
            <div class="ballot-header">
              <h3 class="panel-label" id="${type}-ballot-title" tabindex="-1">${type.toUpperCase()}<em>${t[type + "Expansion"]}</em></h3>
              <span data-vote-status="${type}" role="status"></span>
              <button type="button" class="vote-retract" data-retract="${type}" hidden>${zh ? "撤回" : "Withdraw"}</button>
              <button type="button" class="switch-ballot" hidden data-switch-ballot="${type === "agi" ? "asi" : "agi"}">${type === "agi" ? "ASI →" : "← AGI"}</button>
            </div>
            <p class="vote-error" role="alert" data-vote-error="${type}" hidden></p>
            <ol class="definition-list" id="${type}-definition-list">${ui.definitionList(type)}</ol>
          </article>`).join("")}
        </div>
        <details class="definition-result-note" data-i18n="definitionResultNote">
          <summary>${ballotText}</summary>
          <p>${zh ? "问卷结果单独统计，不计入站内投票。" : "These survey results are kept separate from votes on this site."}</p>
          <div class="survey-history">${ui.surveyHistory()}</div>
        </details>
        <noscript><a class="definition-source" href="#pulse">${zh ? "填写完整问卷" : "Take the full survey"}</a></noscript>
      </section>

      <section class="content-band" id="signals">
        <div class="section-heading">
          <p class="eyebrow" data-i18n="signalsEyebrow">${t.signalsEyebrow}</p>
          <h2 id="signals-title" data-i18n="signalsTitle">${t.signalsTitle}</h2>
        </div>
        <div class="signal-filters" role="group" aria-labelledby="signals-title">
          <a href="#signals" data-signal-filter="issue" aria-controls="signal-list" aria-current="true">${t.filterIssue}</a>
          <a href="archive/" data-signal-filter="history" aria-controls="signal-list">${t.filterHistory}</a>
          <a href="${issuePath}" class="log-link" data-issue-link>${t.issueLink}</a>
          <a href="archive/" class="log-link" data-archive-link hidden>${t.archiveLink}</a>
        </div>
        <div class="signal-list" id="signal-list" data-show-more="${t.showMore}" data-show-less="${t.showLess}">${ui.signals(current.events, issuePath)}</div>
      </section>

      <section class="fiction-section" id="fiction" aria-labelledby="fiction-title">
        <div class="section-heading">
          <p class="eyebrow" data-i18n="fictionEyebrow">${t.fictionEyebrow}</p>
          <h2 id="fiction-title" data-i18n="fictionTitle">${t.fictionTitle}</h2>
          <p data-i18n="fictionCopy">${t.fictionCopy}</p>
        </div>
        <div class="fiction-timeline" id="fiction-timeline" aria-label="${t.navFiction}">${ui.timeline()}</div>
      </section>

      <section class="split-band" id="pulse">
        <div class="vote-copy">
          <p class="eyebrow" data-i18n="pulseEyebrow">${t.pulseEyebrow}</p>
          <h2 data-i18n="pulseTitle">${t.pulseTitle}</h2>
          <p data-i18n="pulseCopy">${t.pulseCopy}</p>
          <p class="pulse-note" data-i18n="pulseNote">${ballotText}</p>
        </div>

        <div class="survey-panel" aria-labelledby="survey-panel-title">
          <div>
            <p class="eyebrow" data-i18n="surveyPanelEyebrow">${t.surveyPanelEyebrow}</p>
            <h3 id="survey-panel-title" data-i18n="externalSurveyTitle">${t.externalSurveyTitle}</h3>
            <p data-i18n="externalSurveyCopy">${t.externalSurveyCopy}</p>
          </div>
          <div class="survey-panel-actions">
            <a class="primary-action survey-link survey-link-primary" data-survey="primary" href="${surveyLinks[language]}" target="_blank" rel="noreferrer" data-i18n="externalSurveyPrimary">${t.externalSurveyPrimary}</a>
            <a class="secondary-action survey-link survey-link-secondary" data-survey="secondary" href="${surveyLinks[zh ? "en" : "zh"]}" target="_blank" rel="noreferrer" data-i18n="externalSurveySecondary">${t.externalSurveySecondary}</a>
          </div>
          <small data-i18n="surveyPrivacyNote">${t.surveyPrivacyNote}</small>
        </div>
      </section>

      <section class="open-band" id="open">
        <div>
          <p class="eyebrow" data-i18n="openEyebrow">${t.openEyebrow}</p>
            <h2 data-i18n="openTitle">${t.openTitle}</h2>
            <p data-i18n="openCopy">${t.openCopy}</p>
          </div>
          <div class="open-actions">
          <a class="primary-action" href="https://github.com/Marco-Wang-AI/intelligence-horizon" target="_blank" rel="noreferrer" data-i18n="conceptsCta">${t.conceptsCta}</a>
          <a class="secondary-action" href="https://github.com/Marco-Wang-AI/intelligence-horizon/issues/new?template=signal-proposal.yml" target="_blank" rel="noreferrer" data-i18n="readmeCta">${t.readmeCta}</a>
        </div>
      </section>`;
}
