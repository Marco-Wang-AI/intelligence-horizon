# Definition voting and surveys

## Site ballot

The homepage serves both languages from the same origin. At the first vote, `vote.js` creates a random browser key. The browser sends it in the body of a POST to `/votes`. The service stores a digest with one current choice for each question. A second submission for the same question replaces that choice. Withdrawal deletes it. Changing browsers or clearing site data loses access to previous votes. This is a low-friction opinion poll with no identity verification.

The service returns the voter's selection and aggregate counts only for questions they have answered. A request with just the key restores the choices. A write adds `target` (`agi` or `asi`) and `choice` (a stable option ID or null to withdraw). Both languages share option IDs. The server checks the allowed origin, body size and option IDs. It limits writes to 30 per minute per address using a short-lived digest, falling back to the browser key if the address is unavailable. Cleanup removes expired counters. No vote value or browser key is sent to the action collector.

`data/definitions.json` holds source links, text, the editorial choice and old survey counts. Preserve option IDs when editing translations or layout. A new meaning needs a new ID. The site build regenerates the Worker allowlist in `vote-options.mjs`. Review any change to the set of IDs before deploying both pieces. The survey snapshot is excluded from the live tally.

## Arrival years

The same endpoint accepts a token and a `forecasts` object containing `agi`, `asi` or both. Submit a four-digit integer for each prediction. Omitted keys preserve the current value and explicit nulls withdraw it. Each update validates all fields and writes the changes together. Forecasts live in their own table under a separate digest. Clearing both removes the row.

The response includes the caller's saved years. For each answered question it includes the number of submissions and, from five submissions onward, the median of the latest nonempty values. An unanswered question returns a null year and median, and a zero count. Editing or withdrawing a forecast never changes definition votes, the reference years or historical surveys.

## Preview and release

- Run `node scripts/build-site.mjs` and `node scripts/preview.mjs` with Node.js 24. The loopback preview runs the actual Worker handler using local SQLite in a private temporary directory. Use `VOTE_DB=:memory:` for a disposable session. Never import this database into production.
- Run `node --test tests/*.test.mjs`, `node tests/vote-browser.mjs`, `node tests/forecast-browser.mjs` and `node tests/browser-qa.mjs`. Browser tests require Chrome and Playwright. They use isolated data. Check the build with `node scripts/build-site.mjs --check`.
- After approval, set up a dedicated D1 database with `workers/votes/schema.sql`. Copy the example Worker configuration to the ignored `workers/votes/wrangler.jsonc`, enter the database ID and verify the origin. Deploy the vote Worker separately from analytics. Verify CORS and response status with an empty-ballot read.
- Set `data/vote-config.json` to the public HTTPS endpoint ending in `/votes`, rebuild, verify and publish the site. A null endpoint keeps remote voting disabled. Local preview always targets the local service. Test links on the public host disable real votes. Keep surveys and sources available if the vote service is offline.

## Original survey planning notes

The following notes describe the original external survey plan and early proposals. The definition and year services above handle on-site participation.

## Fast Launch Survey Bridge

For the first public launch, the fastest practical route is to use two external forms:

- Chinese form: Wenjuanxing / 问卷星
- English form: Google Forms

Do not auto-route by IP for V1. It adds complexity, can misclassify VPN / roaming users, and makes failures harder to understand. Instead, show two explicit buttons:

- 中文用户填写问卷星
- Global / English users fill Google Form

This is also easier to explain in launch posts and easier to export as CSV later.

If a single global form becomes necessary, test Wenjuanxing global acceleration first. The tradeoff is that overseas users may still trust Google Forms more, while mainland users may not reliably open Google Forms.

For the first updates, export both response sets as CSV, normalize the matching bilingual options, and publish aggregate results. The next backend can be small. Supabase is a good first choice because it gives us a hosted database, row-level security, and a simple browser SDK.

## Why Not Build a Server Yet?

This project is a static GitHub Pages site. A custom server would add deployment, uptime, and security work too early.

For the first public version, we only need:

- Anonymous vote insert.
- Read-only aggregate results.
- Basic spam protection later.

## Suggested Table

Table name: `public_votes`

Columns:

- `id`: uuid, primary key, default generated value
- `created_at`: timestamp, default now
- `agi_year`: numeric, required
- `asi_year`: numeric, required
- `field_year`: numeric, required
- `field`: text, required
- `age_range`: text, optional
- `region`: text, optional
- `confidence`: text, optional

Optional definition submissions can either live in the same table at first, or move into a separate table once ranking matters.

Table name: `definition_votes`

Columns:

- `id`: uuid, primary key, default generated value
- `created_at`: timestamp, default now
- `type`: text, required, one of `agi` or `asi`
- `definition`: text, required
- `language`: text, optional
- `upvotes`: numeric, default 1

## Import Shape

Keep the option labels aligned across the two surveys, then map both CSV exports into one normalized dataset. The first importer should:

- Preserve the source form and submission timestamp.
- Convert year ranges into stable category keys.
- Keep uncertain answers separate from numeric medians.
- Publish only aggregate demographic results.
- Show a submitted display name only when attribution consent is present.

When live results become worthwhile, replace the CSV import with a small read-only aggregate API. Definition submissions should remain moderated before appearing on the public leaderboard.

## Supabase Policy Sketch

Read:

- Anyone can read aggregate vote rows, or a database view that removes sensitive fields.

Insert:

- Anyone can insert one vote.
- The client cannot update or delete rows.

Later:

- Add a lightweight rate limit using Cloudflare Turnstile or a serverless edge function.
- Store only coarse demographic buckets, not personally identifying details.
