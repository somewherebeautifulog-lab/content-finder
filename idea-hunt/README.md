# Idea Hunt (private)

Finds app and SaaS ideas: Reddit posts from the last 12 months where people describe a problem,
their comments, and 1-3 star reviews of the top apps on the App Store and Google Play.
Claude groups them into problems and counts how many different people describe each one.

Vercel project: idea-hunt (root directory `idea-hunt`).

Environment variables (Vercel → idea-hunt → Settings → Environment Variables):
- `APP_PASSWORD`: the login password
- `MONID_API_KEY`: Monid key (same one as the other apps)
- `ANTHROPIC_API_KEY`: Anthropic key for Claude
- `BLOB_READ_WRITE_TOKEN`: set by the connected Blob store
- optional `MONTHLY_CAP_USD` (default 15) and `CLAUDE_MODEL` (default claude-sonnet-5-5)
