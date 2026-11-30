#!/usr/bin/env bash
# Samples CPU, memory and restart count of the load stack's backend, frontend and livekit every
# INTERVAL seconds into load/results/<run>-stats.csv until stopped (load/README.md §1):
#   ./load/stats.sh s1 &  ...run a scenario...;  kill %1
set -euo pipefail

run=${1:?usage: load/stats.sh <run>}
project=${LOAD_PROJECT:-teacher-box-load}
interval=${INTERVAL:-15}
dir="$(dirname "$0")/results"
mkdir -p "$dir"
out="$dir/$run-stats.csv"

echo "time,service,cpu_percent,memory_used,restarts" > "$out"
while true; do
    now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    ids=$(docker ps -q --filter "label=com.docker.compose.project=$project")
    # One sample of all containers: "<id>,12.34%,456.7MiB / 1GiB"
    docker stats --no-stream --format '{{.Container}},{{.CPUPerc}},{{.MemUsage}}' $ids | while IFS= read -r line; do
        meta=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}},{{.RestartCount}}' \
            "${line%%,*}")
        case "${meta%%,*}" in
            backend | frontend | livekit) ;;
            *) continue ;;
        esac
        stats=${line#*,}
        echo "$now,${meta%%,*},${stats%% /*},${meta#*,}" >> "$out"
    done
    sleep "$interval"
done
