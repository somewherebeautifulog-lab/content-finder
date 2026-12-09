# Content Finder

A phone-friendly, password-protected app that finds image post ideas for my Facebook pages every morning.

## How it works (per page, 4 steps)

1. **My page.** Add the Facebook page link and tap *Analyze my page*. The app reads the latest 50 public posts and computes the share ratio (shares ÷ (likes + comments)). A post is marked viral when it has at least 2× the page's median shares and a top-quarter ratio. The AI (Opus 5.5, high reasoning) then labels every post by content type, topic and format and looks at the top and bottom images. It reports what goes viral, what works and what flops, with real numbers per group (avg shares and lift vs. the page). The analysis runs again on its own every 7 days.
2. **Topics.** Add competitor pages (or find them by keyword) and keywords, or tap the suggested keywords from the analysis. The app lists every search it would run, with about 150 posts preselected per round (*Posts per search round* in Settings) and an estimated cost. Tick what to run, then start it.
3. **Found posts.** Results are ranked by numbers and grouped by topic: Facebook shares, Pinterest saves, X reposts, each compared with the median of its platform. Untick the posts or topics you don't want.
4. **Ideas.** *Write ideas* turns the selected posts into new ideas in the page's own voice, using the analysis, with a duplicate check. Use / Skip / Copy each one.

The morning schedule re-analyzes weekly, runs the daily search and stops at step 3 for review. Set *After the morning search → Write ideas automatically* to skip the review.

## Spending cap

Settings → *Monthly spending cap*. Every Monid run's real cost and every AI call is logged
(Settings shows the log). Before a run starts, its estimated cost is checked against what's left this month;
if it doesn't fit, the run is skipped. Each Monid call also carries a hard `maxCost`.
Typical cost per page per day: Monid searches about $0.10–0.25 (5 competitors + 5 keywords) plus AI writing with Opus 5.5 (high reasoning) roughly $0.50–1.20 for 50 ideas.

## Deployments (Vercel's 100/day limit)

* All data (settings, ideas, Use/Skip, spend) is stored in **Vercel Blob**, never in git, so using the app
  never creates a deployment.
* `scripts/ignore-build.sh` is the *Ignored Build Step*: it only builds **production** and only when app code
  (`app/`, `components/`, `lib/`, config files) changed. README/docs commits and non-production branches are skipped.

## Schedule

`vercel.json` → `schedules.daily-ideas` runs `/api/jobs/daily` at 04:00–06:30 UTC every 30 min.
The first call starts the searches; later calls collect results and write the ideas. A page that already
ran today is skipped. "Find ideas now" in the app does the same on demand.

## Environment variables (Vercel project)

| Name | What |
|---|---|
| `APP_PASSWORD` | the login password |
| `AUTH_SECRET` | random string, signs the login cookie |
| `CRON_SECRET` | random string, protects the schedule route |
| `MONID_API_KEY` | from https://app.monid.ai/access/api-keys |
| `BLOB_READ_WRITE_TOKEN` | added automatically when the Blob store is connected |
| `ANTHROPIC_API_KEY` | your Anthropic API key (console.anthropic.com → API keys). All AI calls go straight to Anthropic; no Vercel AI Gateway. |
| `AI_MODEL` (optional) | default `claude-opus-5-5` (effort: high), both editable in Settings |

AI usage is billed by Anthropic to the account that owns the key.

## Adding the other pages

Settings → **+ Add page** → fill in name, page URL, competitors, keywords, images/day → Save. A new tab appears.
No deployment needed.

## Local development

```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev
```
