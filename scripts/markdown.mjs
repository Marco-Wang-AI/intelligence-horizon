import { copy, surveyLinks } from "./content.mjs";
import { evidenceLabel } from "./render.mjs";

// Mirrors can be read independently of the site, so all references use absolute URLs.
function link(label, href) {
  const text = label.replace(/[\\[\]]/g, "\\$&");
  const url = href.replaceAll("(", "%28").replaceAll(")", "%29").replaceAll(" ", "%20");
  return `[${text}](${url})`;
}

function signalText(item, lang, page, words) {
  const zh = lang === "zh";
  const name = (zh && item.persona?.nameZh) || item.persona?.name;
  const details = [item.target, name, evidenceLabel(item, lang)];
  if (item.kind === "forecast") {
    details.push(words.filterPeople, item.forecastLabel[lang]);
  } else if (item.deltaMeters) {
    const closer = item.deltaMeters < 0;
    const meters = Math.abs(item.deltaMeters);
    details.push(zh ? `${closer ? "靠近" : "远离"} ${meters} 米` : `${meters}m ${closer ? "closer" : "farther"}`);
  } else {
    details.push(words.observation);
  }
  details.push(zh ? `编辑置信度 ${item.confidence.zh}` : `${item.confidence.en} editorial confidence`);
  if (item.checkedOn) details.push(`${words.checkedOn} ${item.checkedOn}`);

  const references = [item.source, ...(item.sources || [])].map(source => link(source.name, source.url));
  const lines = [
    `### ${item.date} · ${link(item.title[lang], page + "#" + item.id)}`,
    details.filter(Boolean).join(" · "),
    item.body[lang],
  ];
  if (item.caveat) lines.push(`**${words.evidenceBoundary}** · ${item.caveat[lang]}`);
  lines.push(`${words.signalSourceLabel} · ${references.join(" · ")}`);
  return lines.join("\n\n");
}

function ballotText({ pulse, definitions }, lang, root) {
  const words = copy[lang];
  const zh = lang === "zh";
  const ballot = pulse.definitionBallot;
  const targets = ["agi", "asi"];
  const verified = ballot?.status === "snapshot" && targets.every(target =>
    definitions[target].reduce((total, entry) => total + entry.votes, 0) === ballot.responses);
  const sections = [`## ${words.definitionsEyebrow}`, link(zh ? "前往网页投票" : "Vote on the site",
    root + "#definitions")];
  if (verified) {
    sections.push(zh
      ? `下列票数来自 ${ballot.asOf} 核验的 ${ballot.responses} 份历史问卷。站内投票单独统计。`
      : `These counts cover ${ballot.responses} survey responses verified on ${ballot.asOf}. Website votes are tallied separately.`);
  } else {
    sections.push(words.unavailable);
  }

  for (const target of targets) {
    sections.push(`### ${target.toUpperCase()} · ${words[target + "DefinitionTitle"]}`, definitions[target].find(item => item.current).text[lang]);
    const entries = definitions[target].slice().sort((a, b) => b.votes - a.votes).slice(0, 5);
    sections.push(entries.map(entry => {
      const author = entry.author?.[lang] || entry.author?.en || words.anonymousAuthor;
      const source = entry.source?.url ? link(author, entry.source.url) : author;
      const unit = !zh && entry.votes === 1 ? "vote" : words.votesLabel;
      const votes = verified ? ` · ${entry.votes} ${unit}` : "";
      return `- ${source}${votes} — ${entry.text[lang] || entry.text.en}`;
    }).join("\n"));
  }
  sections.push(`${link(copy.zh.externalSurveyPrimary, surveyLinks.zh)} · ${link(copy.en.externalSurveyPrimary, surveyLinks.en)}`);
  return sections.join("\n\n");
}

function fictionText(fiction, lang, words) {
  const lines = fiction.map(item => {
    const work = (lang === "zh" && item.workZh) || item.work;
    return `- ${item.year} · ${link(work, item.source.url)} · ${item.ai} — ${item.title[lang]}${lang === "zh" ? "。" : ". "}${item.summary[lang]}`;
  });
  return `## ${words.fictionTitle}\n\n${lines.join("\n")}`;
}

export function markdownFiles(data) {
  const { siteUrl, pulse, current, history, issues, fiction } = data;
  const files = new Map();
  const directory = [
    "# AGI Radar / AGI 小雷达",
    `> ${copy.en.description}\n> ${copy.zh.description}`,
  ];
  const fullText = [];
  for (const lang of ["zh", "en"]) {
    const zh = lang === "zh";
    const prefix = zh ? "zh/" : "";
    const root = new URL(prefix, siteUrl).href;
    const words = copy[lang];
    const archive = root + "archive/";
    const issueLinks = [];
    const entries = [];
    const overview = baseline => [
      zh ? `编辑参考年份 · AGI ${baseline.agi} · ASI ${baseline.asi}`
        : `Editorial reference years · AGI ${baseline.agi} · ASI ${baseline.asi}`,
      words.methodologyCopy,
    ];
    const write = (path, title, sections) => {
      const file = prefix + path + "index.md";
      const body = [`# ${title}`, link(zh ? "查看网页" : "View online", root + path), ...sections].join("\n\n") + "\n";
      files.set(file, body);
      entries.push(`- ${link(title, new URL(file, siteUrl).href)}`);
      return body;
    };

    const issueTitle = date => `${words.issueHeading} · ${date}`;
    const issuePath = date => `issues/${date}/`;
    const issueBody = issue => {
      const page = root + issuePath(issue.date);
      return issue.events.map(item => signalText(item, lang, page, words));
    };
    const currentPage = root + issuePath(current.date);
    const home = write("", `${words.heroTitle} · ${pulse.reviewedOn}`, [
      ...overview(pulse.baseline),
      zh ? "可在首页分别预测 AGI 和 ASI 的到来年份。每项满 5 份后，提交该项的读者可查看站内中位数。"
        : "Enter either or both arrival years on the homepage. Participants see the median for each question they answer once it has five forecasts.",
      `${words.updateCadence} · ${words.reviewSchedule} · ${pulse.reviewLabels?.[pulse.nextReview]?.[lang] || words.nextIssueLabel} ${pulse.nextReview}`,
      `${link(issueTitle(current.date), currentPage)} · ${link(words.filterHistory, archive)}`,
      `## ${words.filterIssue}`,
      ...issueBody(current),
      ballotText(data, lang, root),
      fictionText(fiction, lang, words),
    ]);
    for (const issue of issues) {
      const title = issueTitle(issue.date);
      issueLinks.push(`- ${link(title, root + issuePath(issue.date))}`);
      write(issuePath(issue.date), title, [
        ...overview(issue.baseline),
        `## ${words.signalsEyebrow}`,
        ...issueBody(issue),
      ]);
    }
    const archiveText = write("archive/", `${words.heroTitle} · ${words.filterHistory}`, [
      `## ${words.browseIssues}`,
      issueLinks.join("\n"),
      `## ${words.filterHistory}`,
      words.methodologyCopy,
      ...history.map(item => signalText(item, lang, archive, words)),
    ]);
    directory.push(zh ? "## 中文" : "## English", entries.join("\n"));
    // The home and archive partition all records. Each issue is also available separately.
    fullText.push(home, archiveText);
  }
  directory.push("## Optional", `- ${link("Bilingual full text / 双语全文", new URL("llms-full.txt", siteUrl).href)}`);
  files.set("llms.txt", directory.join("\n\n") + "\n");
  files.set("llms-full.txt", fullText.join("\n---\n\n"));
  return files;
}
