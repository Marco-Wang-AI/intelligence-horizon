# First-party action measurement

## Status

Implemented and testable locally; **not enabled in production**. `data/analytics-config.json` deliberately has `endpoint: null`.

Cloudflare Web Analytics [does not support UTM parameters or custom events](https://developers.cloudflare.com/web-analytics/faq/). Existing promotional URLs remain useful once this separate collector is enabled; historical UTM attribution cannot be recovered from RUM reports.

## Metrics

The collector stores one row per action type per page opening. A random ID exists only in memory for that opening; no cookies, persistent visitor IDs, full URLs, query strings, referrer paths, photos, names, or submitted answers are stored. Application code does not store IPs or user-agent strings; Cloudflare may process connection metadata as the infrastructure provider. Retention: 30 days, daily purge.

| Action | Meaning | Not evidence of |
| --- | --- | --- |
| page_view | Collector received a page-open event | A unique person or social impression |
| avatar_open | Avatar preview actually opened | Image saved |
| avatar_copy_success | Clipboard API or fallback returned success | Recipient opened link |
| avatar_download_click | Download link activated | File saved successfully |
| radar_select | Visitor selected a radar signal | Automatic sweep activity |
| source_open | Source link activated | Article read |
| vote_cta | In-page voting link activated | Survey opened |
| survey_open | External survey link activated | Survey completed |

Report primary metrics: source opens / page opens; avatar opens / page opens; survey opens / page opens. It also reports the ordered path page open -> avatar preview -> survey open. Other actions are parallel engagement branches, not mandatory steps. Rates count page openings, not people. An absent collector, missing data or zero denominator means **unavailable**, never 0% conversion. Forms completion requires a separately verified export; no attribution of completed votes is currently possible.

First recognized UTM source wins: x/twitter, xhs/xiaohongshu, wechat/moments/wechat_moments. Other sources and campaigns are collapsed to fixed categories, never arbitrary strings. Without UTM, known referrer domains are mapped; missing referrers remain direct_unknown. A link shared onward retains its original campaign attribution, so it is not proof of which platform actually delivered the visitor.

Test URLs, localhost, file URLs, `analytics=off`, DNT and GPC do not send either RUM or action events. Ordinary production visits from the project owner still count. Client collection can be blocked or fail; totals need not match RUM.

## Local verification

Use Node 24+ and Python 3:

```sh
node --test tests/analytics.test.mjs
python3 -m unittest discover -s tests -p '*_test.py'
```

The tests execute the Worker with an in-memory SQLite adapter implementing the used D1 methods. Browser QA also exercises the production client path against this local adapter with external network requests blocked. This is not verification on Cloudflare's deployed runtime.

## Production approval gate

No deployment is authorized by the local implementation. Following explicit approval:

1. Create one Cloudflare D1 database and one Worker. These are new cloud resources, not capabilities of the existing read-only analytics token. Review current account quotas/billing first.
2. Copy `workers/analytics/wrangler.example.jsonc` to a local `wrangler.jsonc`, use the actual database ID and strictly allowlist the production origin. Apply `schema.sql`. Do not enable remote bindings for tests.
3. Add a strong private `REPORT_TOKEN` as a Worker secret. Never put it in public config, browser code, GitHub, logs or chat. Only `/report` requires it; `/collect` is intentionally public.
4. Configure Cloudflare rate limiting / abuse controls for `/collect` before promotion. CORS and allowlisted fields prevent accidental ingestion but are not authentication: a scripted client can forge an Origin header. Do not interpret this endpoint as verified-human measurement.
5. Deploy, verify the scheduled retention purge, HTTPS, origin rejection and authenticated report. Confirm one controlled end-to-end action path in a separate staging database, not production data.
6. Set the public HTTPS `/collect` URL in `data/analytics-config.json`. Put `RADAR_ACTIONS_REPORT_URL` (HTTPS `/report`) and `RADAR_ACTIONS_REPORT_TOKEN` in the existing private local env file. Existing RUM credentials need no changes.
7. Run the weekly report and confirm nonzero staging action rows with correctly separated metrics. Then publish the approved client configuration and verify production delivery without using the test link.

The report script reads optional action credentials and queries the same UTC start/end as RUM; redirects are refused so report credentials cannot be forwarded to a different host. Missing/failed action reporting never suppresses the existing RUM report. Reports must keep the collection-status caveat.

Official backend references: [Worker bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/), [D1 bindings](https://developers.cloudflare.com/d1/best-practices/remote-development/).
