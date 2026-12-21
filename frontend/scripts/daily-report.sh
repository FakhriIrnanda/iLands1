#!/usr/bin/env bash
# Builds and stores a daily report snapshot by calling the app. In production, .github/workflows/daily-report.yml already does this every 3 hours;
# use this script for a manual run, or from cron / another scheduler against a local or deployed app.
#
#   crontab line (the app must be running at that time; 00:30 UTC = 08:30 Malaysia time, after the weather service resets its daily limit):
#   30 0 * * * cd "<repo>/frontend" && CRON_SECRET=<secret> scripts/daily-report.sh >> reports/cron.log 2>&1
#
# Needs CRON_SECRET (same value the app was started with). APP_URL defaults to http://localhost:3000.
# Exits non-zero if the secret is missing or the app does not answer with success, so cron mail / the log shows it.
set -euo pipefail

: "${CRON_SECRET:?CRON_SECRET is not set}"
curl -fsS -H "Authorization: Bearer ${CRON_SECRET}" "${APP_URL:-http://localhost:3000}/api/daily-report/run"
echo
