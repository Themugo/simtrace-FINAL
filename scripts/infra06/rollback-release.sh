#!/usr/bin/env bash
set -euo pipefail

: "${STAGING_API_URL:?STAGING_API_URL is required}"
: "${DEPLOYMENT_PROVIDER:?DEPLOYMENT_PROVIDER is required (railway|render|other)}"
: "${PREVIOUS_RELEASE_ID:?PREVIOUS_RELEASE_ID is required}"

case "$DEPLOYMENT_PROVIDER" in
  railway)
    command -v railway >/dev/null || { echo 'railway CLI is required'; exit 2; }
    echo "Rollback target: $PREVIOUS_RELEASE_ID"
    railway redeploy "$PREVIOUS_RELEASE_ID"
    ;;
  render)
    echo 'Render rollback must be executed from the Render dashboard/API using PREVIOUS_RELEASE_ID.'
    echo 'Do not guess a deployment identifier.'
    exit 2
    ;;
  *)
    echo 'Use the deployment provider control plane to redeploy PREVIOUS_RELEASE_ID.'
    exit 2
    ;;
esac

for i in {1..30}; do
  if curl -fsS "$STAGING_API_URL/api/ready" >/tmp/simtrace-ready.json; then
    echo 'Rollback readiness check passed.'
    cat /tmp/simtrace-ready.json
    exit 0
  fi
  sleep 5
done

echo 'Rollback readiness check failed.'
exit 1
