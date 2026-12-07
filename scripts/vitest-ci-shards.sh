#!/usr/bin/env bash
# Vitest as CI runs it (.github/workflows/ci.yml): six shards at two workers each.
# The shards run at once, so a many-core host such as the rr Linux box gives each
# one roughly a CI runner's share of the CPU instead of running them one by one.
# Prints each failing shard's log and exits non-zero if any shard failed.
set -u
shards=6
logs=$(mktemp -d)
trap 'kill 0 2>/dev/null' INT TERM
trap 'rm -rf "$logs"' EXIT

pids=()
for shard in $(seq 1 "$shards"); do
  bun run test --shard="$shard/$shards" --maxWorkers=2 >"$logs/$shard.log" 2>&1 &
  pids+=("$!")
done

status=0
for shard in $(seq 1 "$shards"); do
  if wait "${pids[$((shard - 1))]}"; then
    echo "shard $shard/$shards passed: $(sed 's/\x1b\[[0-9;]*m//g' "$logs/$shard.log" | grep -E '^ *Tests ' | tail -1 | tr -s ' ')"
  else
    status=1
    echo "shard $shard/$shards failed:"
    cat "$logs/$shard.log"
  fi
done
exit "$status"
