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
for shard in $(seq 1 "$shards"); do
  react_dev=''
  if [ "$shard" -eq 1 ]; then react_dev=1; fi
  # A non-empty fallback also works under macOS's Bash 3 with `set -u`.
  runner=(env)
  if [ "${#cpu_sets[@]}" -gt 0 ]; then
    runner=(taskset --cpu-list "${cpu_sets[$((shard - 1))]}")
  fi
  # Six Vite module graphs share the rr host's 14 GiB memory soft limit. Collect each Node
  # heap before the host starts reclaiming memory from every shard's browser at once.
  MALLOC_ARENA_MAX=2 NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=512" VITEST_REACT_DEV="$react_dev" "${runner[@]}" bun run test --shard="$shard/$shards" --maxWorkers=2 >"$logs/$shard.log" 2>&1 &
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
