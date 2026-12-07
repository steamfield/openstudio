#!/usr/bin/env bash
# PreToolUse (Bash): keep the primary checkout on main. Asks before a branch
# switch there (`git switch`, `git checkout <branch>`, `gh pr checkout`) and
# points at a linked worktree instead. Anything it can't parse is allowed.
set -uo pipefail
command -v jq >/dev/null 2>&1 || { cat >/dev/null 2>&1; exit 0; }
command -v git >/dev/null 2>&1 || { cat >/dev/null 2>&1; exit 0; }

DEFAULT_BRANCH=main

input=$(cat) || exit 0
command_line=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null) || exit 0
dir=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null) || exit 0
[ -n "$command_line" ] && [ -n "$dir" ] || exit 0

# unquote <word>: the word without one pair of surrounding quotes.
unquote() {
  local word=$1
  case $word in
    \"*\") word=${word#\"}; word=${word%\"} ;;
    \'*\') word=${word#\'}; word=${word%\'} ;;
  esac
  printf '%s' "$word"
}

# resolve_dir <base> <path>: <path> against <base> when it is relative.
resolve_dir() {
  case $2 in
    /*) printf '%s' "$2" ;;
    \~) printf '%s' "$HOME" ;;
    \~/*) printf '%s' "$HOME/${2#\~/}" ;;
    *) printf '%s' "$1/$2" ;;
  esac
}

# is_primary <dir>: success when <dir> is in a repository's primary checkout.
is_primary() {
  local git_dir common_dir
  git_dir=$(git -C "$1" rev-parse --absolute-git-dir 2>/dev/null) || return 1
  common_dir=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  [ -n "$git_dir" ] && [ "$git_dir" = "$common_dir" ]
}

# switches_branch <dir> <subcommand> <args...>: success when the git call
# changes the checked-out branch, as opposed to restoring paths.
switches_branch() {
  local dir=$1 sub=$2 arg first="" seen_dashdash=0
  shift 2
  case $sub in
    switch)
      for arg in "$@"; do
        case $arg in
          -c|-C|--create|--force-create|-d|--detach|-) return 0 ;;
          -*) ;;
          "$DEFAULT_BRANCH") ;;
          *) return 0 ;;
        esac
      done
      return 1 ;;
    checkout)
      for arg in "$@"; do
        [ "$arg" = "--" ] && { seen_dashdash=1; break; }
        case $arg in
          -b|-B|--detach|-t|--track|-) return 0 ;;
          -p|--patch) return 1 ;;
          -*) ;;
          *) [ -n "$first" ] || first=$arg ;;
        esac
      done
      [ "$seen_dashdash" = 0 ] && [ -n "$first" ] || return 1
      [ "$first" = "$DEFAULT_BRANCH" ] && return 1
      [ -e "$dir/$first" ] && return 1
      git -C "$dir" rev-parse --verify --quiet "${first}^{commit}" >/dev/null 2>&1 ;;
    *) return 1 ;;
  esac
}

# check_segment <words...>: sets asked=1 when the command switches the
# primary checkout's branch. Updates dir on a leading `cd`.
check_segment() {
  local -a words=("$@")
  local target_dir=$dir i=1
  [ "${#words[@]}" -gt 0 ] || return 0
  case ${words[0]} in
    cd)
      [ -n "${words[1]:-}" ] && dir=$(resolve_dir "$dir" "$(unquote "${words[1]}")")
      return 0 ;;
    gh)
      [ "${words[1]:-}" = pr ] && [ "${words[2]:-}" = checkout ] && is_primary "$dir" && asked=1
      return 0 ;;
    git) ;;
    *) return 0 ;;
  esac
  while [ "$i" -lt "${#words[@]}" ]; do
    case ${words[$i]} in
      -C) i=$((i + 1)); [ -n "${words[$i]:-}" ] && target_dir=$(resolve_dir "$target_dir" "$(unquote "${words[$i]}")") ;;
      -c) i=$((i + 1)) ;;
      -*) ;;
      *) break ;;
    esac
    i=$((i + 1))
  done
  [ "$i" -lt "${#words[@]}" ] || return 0
  is_primary "$target_dir" || return 0
  switches_branch "$target_dir" "${words[@]:$i}" && asked=1
  return 0
}

asked=0
segments=$(printf '%s\n' "$command_line" | sed -e 's/&&/\n/g' -e 's/||/\n/g' -e 's/[;|]/\n/g') || exit 0
while IFS= read -r segment; do
  read -ra words <<<"$segment" || true
  check_segment "${words[@]+"${words[@]}"}"
  [ "$asked" = 1 ] && break
done <<<"$segments"

[ "$asked" = 1 ] || exit 0
jq -n '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "This is the primary checkout, which stays on main so parallel sessions do not commit to each other branches. Work in a linked worktree instead: git worktree add .claude/worktrees/<name> -b <branch> main, then bun install --frozen-lockfile."}}' 2>/dev/null || exit 0
