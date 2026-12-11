#!/usr/bin/env bash
# Vercel "Ignored Build Step" for the public Viral Radar app (this folder only).
# exit 0 = skip, exit 1 = build. Builds production only when this app's code changed.
if [ "$VERCEL_ENV" != "production" ]; then echo "Skip: not production"; exit 0; fi
if [ -n "$VERCEL_GIT_PREVIOUS_SHA" ] && [ "$VERCEL_GIT_PREVIOUS_SHA" = "$VERCEL_GIT_COMMIT_SHA" ]; then echo "Build: redeploy"; exit 1; fi
BASE="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
if ! git cat-file -e "$BASE^{commit}" 2>/dev/null; then echo "Build: no previous commit"; exit 1; fi
if git diff --quiet "$BASE" HEAD -- .; then echo "Skip: Viral Radar unchanged"; exit 0; fi
echo "Build: Viral Radar changed"; exit 1
