# AGI Radar / AGI 小雷达

A bilingual, open AGI and ASI radar.

[中文说明](./README.zh-CN.md)

This project compares two kinds of signals:

- Expert and frontier-lab signals: interviews, product releases, model capabilities, policy statements, benchmark shifts.
- Public takes: lightweight votes from people in different fields about AGI, ASI, and domain-level automation.

The tone is intentionally friendly rather than apocalyptic. It is inspired by public clock projects, but it is not a doomsday clock.

## First MVP

- Static bilingual website.
- Light visual identity.
- Two radar panels for AGI and ASI signals.
- Signal notes with direction, confidence, relative radar distance, and public sources.
- A sci-fi timeline for fictional AI milestones.
- Chinese survey via Wenjuanxing and English survey via Google Forms.
- Optional one-sentence AGI and ASI definition submissions with opt-in attribution.
- Community definition leaderboard.
- New signals are collected on the first of each month and published after editorial review. The year-end review is planned for December 30, 2026.

## UI Concepts

Several visual directions are available at `concepts.html`:

- Signal radar.
- Melting calendar clock.
- Dashboard clock.
- Star-map clock.
- Timeline film strip.

## Data Model Draft

Signal entries now live in `data/events.json`. A signal follows this shape:

```json
{
  "date": "2026-05-26",
  "title": {
    "en": "DeepMind leadership says society has only a few years to prepare",
    "zh": "DeepMind 负责人称社会只剩几年准备时间"
  },
  "source": {
    "name": "Axios",
    "url": "https://example.com/source"
  },
  "target": "AGI",
  "deltaMeters": -90,
  "confidence": {
    "en": "medium",
    "zh": "中"
  },
  "category": "expert_prediction",
  "rationale": "Near-term expert framing from a frontier AI leader."
}
```

## Arrival forecasts, definition votes and surveys

Choose “Predict the years” or “Add year” on a radar panel. Enter either four-digit calendar year or both. Click a saved year to edit, or clear it and save to withdraw. Each browser retains one active forecast per question. Participants see the question's median from five submissions onward. For even counts, the median is the mean of the two middle years. Survey responses and editorial years remain separate.

Choose one definition each for AGI and ASI. The two languages share votes. Click an author to read the source. Results appear for each question after voting. The same browser can change or withdraw a choice while it retains its random key. The published definition and reference years stay independent of voting.

Starter questions:

- When do you think AGI arrives?
- When do you think ASI arrives?
- Optional: what field are you in?
- Optional: when can AI do 90% of your field's work?
- Optional: define AGI in one sentence.
- Optional: define ASI in one sentence.

Optional later fields:

- Country or region.
- Age range.
- AI usage frequency.
- Confidence level.
- Free-form reason.

Full survey responses stay in Wenjuanxing and Google Forms. The [voting service](./docs/vote-backend.md) keeps historical survey results separate from website votes.

## Privacy and Analytics

This site uses Cloudflare Web Analytics to understand aggregate traffic, such as page views, visits, referrers, countries, devices, and browsers. The project does not use analytics to identify individual visitors.

Web Analytics does not provide UTM attribution or custom actions. An optional first-party collector is implemented but disabled until a separately approved deployment; see [action measurement](./docs/action-analytics.md). Survey clicks are not completed responses.

The [September research update](./docs/research-pulse-2026-09-07.md) is the September 7, 2026 site update. `data/pulse.json` records editorial reference years and the dated five-response definition ballot. Demonstration votes are not displayed as public forecasts; verified forecast-year results are currently unavailable.

## GitHub Participation

This repo includes issue templates for:

- Signal proposals.
- Public Pulse survey improvements.

Pull requests also have a short checklist so contributors remember sources, bilingual copy, and local checks.

## Contribution Ideas

- Add a signal with a public source.
- Debate a timeline movement delta.
- Translate copy.
- Improve the public-vote questions.
- Test definition voting and keyboard access.
- Contribute to the monthly update.

## Launch Copy

Short launch drafts for X/Twitter and WeChat are in `docs/launch-copy.md`.

## Local Preview

Build with Node.js 24 and serve the project with an isolated local voting database.

```sh
node scripts/build-site.mjs
node scripts/build-site.mjs --check
node scripts/preview.mjs
```

Open the [English](http://127.0.0.1:4187/) or [Chinese](http://127.0.0.1:4187/zh/) homepage. Local visits are excluded from analytics.

After editorial review, update the source data and `data/pulse.json`, then rebuild. Keep earlier snapshots in `data/issues/`. The generator produces bilingual homepages, dated issues, archives, Markdown mirrors, `llms.txt`, `llms-full.txt` and the sitemap. Edit the templates in `scripts/` to change the generated pages. The `--check` option verifies them without writing files.

Publish only after preview approval. Include the generated files and `.nojekyll` to serve Markdown directly.

Version history is documented in [`CHANGELOG.md`](./CHANGELOG.md).
