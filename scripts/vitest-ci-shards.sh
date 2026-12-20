#!/usr/bin/env bash
# Keep CI's duration split and two workers per shard. Three slots share one host.
# Recycle the Vitest server between the editor browser tests and the other projects.
set -u
shards=6
slots=3
logs=$(mktemp -d)
trap 'kill 0 2>/dev/null' INT TERM
trap 'rm -rf "$logs"' EXIT

# As in CI, shard 1 runs the editor's browser tests on React's development build.
pids=()
cpu_sets=()
if [[ $(uname -s) == Linux ]] && command -v taskset >/dev/null; then
  # Native compilers size their pools from the visible CPUs, independently of maxWorkers.
  # On the 18-CPU rr host, six unrestricted shards each started 37 Rolldown workers.
  # Give each shard its share (at most three CPUs), as it has on a separate CI runner.
  shard_cpu_sets=$(bun - <<'JS'
import { readFileSync } from 'node:fs';
const list = readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1];
if (!list) throw new Error('Could not read the allowed CPUs for CI shards.');
const cpus = list.split(',').flatMap((range) => {
  const [first, last = first] = range.split('-').map(Number);
  return Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
});
// Consecutive CPU IDs on the hybrid runner group the two low-power cores together.
// Deal one CPU per shard per pass, reversing the last pass to spread those cores.
const width = Math.max(1, Math.min(3, Math.floor(cpus.length / 6)));
for (let shard = 0; shard < 6; shard++) {
  const selected = Array.from({ length: width }, (_, pass) => {
    const slot = pass > 0 && pass === width - 1 ? 5 - shard : shard;
    return cpus[(pass * 6 + slot) % cpus.length];
  });
  console.log(selected.join(','));
}
JS
  ) || exit $?
  mapfile -t cpu_sets <<< "$shard_cpu_sets"
fi
export MALLOC_ARENA_MAX=2
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=512"

run_slot() {
  local slot=$1 shard pass failed=0
  export OPENSTUDIO_VITEST_SLOT="$slot"
  for ((shard=slot; shard<=shards; shard+=slots)); do
    export VITEST_REACT_DEV=''
    if [ "$shard" -eq 1 ]; then export VITEST_REACT_DEV=1; fi
    # A non-empty fallback also works under macOS's Bash 3 with `set -u`.
    runner=(env)
    if [ "${#cpu_sets[@]}" -gt 0 ]; then
      runner=(taskset --cpu-list "${cpu_sets[$((shard - 1))]}")
    fi
    for pass in editor rest; do
      log="$logs/$shard-$pass.log"
      if OPENSTUDIO_VITEST_PASS="$pass" "${runner[@]}" bun run test --shard="$shard/$shards" --maxWorkers=2 >"$log" 2>&1; then
        echo "shard $shard/$shards $pass passed: $(sed 's/\x1b\[[0-9;]*m//g' "$log" | grep -E '^ *Tests ' | tail -1 | tr -s ' ')"
      else
        failed=1
        echo "shard $shard/$shards $pass failed:"
        cat "$log"
      fi
    done
  done
  return "$failed"
}

for ((slot=1; slot<=slots; slot++)); do
  run_slot "$slot" &
  pids+=("$!")
done

status=0
for pid in "${pids[@]}"; do
  wait "$pid" || status=1
done
exit "$status"
