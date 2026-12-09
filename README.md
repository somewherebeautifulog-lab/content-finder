# Content Finder

A phone-friendly, password-protected app that finds image post ideas for my Facebook pages every morning.

## What it does each day (per page)

1. **My page:** reads the latest ~30 public posts (no page token needed) and computes the
   **share ratio** = shares ÷ (likes + comments). A post is **VIRAL** when it has at least 2× the
   page's median shares *and* a top-quarter share ratio. See the "My posts" tab.
2. **Searches** through [Monid](https://monid.ai) (one API key, one wallet):
   | Source | Monid endpoint | Ranked by |
   |---|---|---|
   | Facebook competitor pages | `everyinfra /facebook/user_posts` | shares (×3), comments, likes |
   | Facebook keyword search | `everyinfra /facebook/search` (most popular) | same |
   | More like my viral posts | AI-made search phrases from my viral posts → Facebook + Pinterest | same |
   | Instagram | `litescrape /instagram/search-popular` | likes, comments, views |
   | Pinterest | `everyinfra /pinterest/search` | **saves** |
   | Reddit | `anyapi /reddit.search` (top, month) | upvotes, comments |
   | X | `anyapi /twitter.search` (Top, images) | reposts (×3), likes |
3. **Ranking:** each post's number is divided by the median of its platform in today's batch
   ("4.8× typical facebook"), so platforms compare fairly. Posts already used before are skipped.
4. **Writing:** the AI (Vercel AI Gateway) writes ~50 new ideas (configurable) **in the page's own voice**,
   using my best posts as style examples. Each idea has a caption, an image description, the reason, and links
   to the source posts with their numbers.
5. **Duplicate check:** every new idea is compared word-by-word with all earlier ideas (new, used, skipped)
   and my own posts; near-duplicates are dropped.

In the app: one tab per page, **Use / Skip / Copy** on every idea, Undo, "Used today 3/10".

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
| `AI_MODEL` (optional) | default `anthropic/claude-opus-5.5` (reasoning: high), both editable in Settings |

AI calls authenticate to the AI Gateway automatically on Vercel (OIDC).

## Adding the other pages

Settings → **+ Add page** → fill in name, page URL, competitors, keywords, images/day → Save. A new tab appears.
No deployment needed.

## Local development

```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev
```
