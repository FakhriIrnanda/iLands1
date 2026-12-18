#!/usr/bin/env bash
# Builds and saves today's daily report by calling the running app. Run once a day (07:00 Malaysia time) from cron.
#
#   crontab line (the machine's clock must be UTC+8, and the app must be running at that time):
#   0 7 * * * cd "<repo>/frontend" && REPORT_API_KEY=<key> scripts/daily-report.sh >> reports/cron.log 2>&1
#
# Needs REPORT_API_KEY (same value the app was started with). APP_URL defaults to http://localhost:3000.
# Exits non-zero if the key is missing or the app does not answer with success, so cron mail / the log shows it.
set -euo pipefail

: "${REPORT_API_KEY:?REPORT_API_KEY is not set}"
curl -fsS -X POST -H "Authorization: Bearer ${REPORT_API_KEY}" "${APP_URL:-http://localhost:3000}/api/daily-report/run"
echo
