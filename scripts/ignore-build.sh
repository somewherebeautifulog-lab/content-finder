#!/usr/bin/env bash
# Vercel "Ignored Build Step": exit 0 = skip this deployment, exit 1 = build it.
# Goal: stay far below Vercel's 100 deployments/day. Only build production when
# files that change the app itself changed. App data (ideas, settings, spend) lives
# in Vercel Blob, never in git, so it never causes a deployment.

if [ "$VERCEL_ENV" != "production" ]; then
  echo "Skip: not a production build ($VERCEL_ENV)"; exit 0
fi

# A manual "Redeploy" of the same commit (e.g. after changing an environment variable) is intentional.
if [ -n "$VERCEL_GIT_PREVIOUS_SHA" ] && [ "$VERCEL_GIT_PREVIOUS_SHA" = "$VERCEL_GIT_COMMIT_SHA" ]; then
  echo "Build: redeploy of the same commit"; exit 1
fi

BASE="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
if ! git cat-file -e "$BASE^{commit}" 2>/dev/null; then
  echo "Build: no previous commit to compare with"; exit 1
fi

if git diff --quiet "$BASE" HEAD -- app components lib proxy.ts package.json package-lock.json next.config.ts tsconfig.json vercel.json; then
  echo "Skip: no app code changed since $BASE"; exit 0
fi
echo "Build: app code changed"; exit 1
