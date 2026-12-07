import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOK = join(import.meta.dir, "guard-primary-checkout.sh");

const ASK = `${JSON.stringify(
  {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason:
        "This is the primary checkout, which stays on main so parallel sessions do not commit to each other branches. Work in a linked worktree instead: git worktree add .claude/worktrees/<name> -b <branch> main, then bun install --frozen-lockfile.",
    },
  },
  null,
  2,
)}\n`;

let root: string;
let primary: string;
let worktree: string;
let sha: string;

function git(cwd: string, ...args: string[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd, stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString()}`);
  return run.stdout.toString().trim();
}

/** Runs the hook with a PreToolUse payload and returns its stdout. */
function runHook(command: string, cwd: string): string {
  const run = Bun.spawnSync(["bash", HOOK], {
    stdin: Buffer.from(JSON.stringify({ tool_input: { command }, cwd })),
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(run.exitCode).toBe(0);
  expect(run.stderr.toString()).toBe("");
  return run.stdout.toString();
}

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "guard-primary-")));
  primary = join(root, "primary");
  worktree = join(root, "linked");
  Bun.spawnSync(["git", "init", "-b", "main", primary]);
  git(primary, "config", "user.email", "test@example.com");
  git(primary, "config", "user.name", "Test");
  writeFileSync(join(primary, "package.json"), "{}\n");
  git(primary, "add", "package.json");
  git(primary, "commit", "-m", "first");
  git(primary, "branch", "feature");
  git(primary, "worktree", "add", worktree, "-b", "linked-branch");
  sha = git(primary, "rev-parse", "HEAD");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("branch switches in the primary checkout ask for a worktree", () => {
  test.each([
    ["git switch feature"],
    ["git switch -c x"],
    ["git checkout feature"],
    ["git checkout -b x"],
    ["git checkout -B x SHA"],
    ["git checkout --detach"],
    ["git checkout -"],
    ["gh pr checkout 12"],
  ])("%s", (command) => {
    expect(runHook(command.replace("SHA", sha), primary)).toBe(ASK);
  });

  test("a compound command that cds into the primary checkout first", () => {
    expect(runHook(`cd ${primary} && git switch feature`, worktree)).toBe(ASK);
  });

  test("git -C naming the primary checkout, run from a worktree", () => {
    expect(runHook(`git -C ${primary} switch feature`, worktree)).toBe(ASK);
  });
});

describe("everything else passes without output", () => {
  test.each([
    ["git checkout -- package.json"],
    ["git checkout package.json"],
    ["git checkout ."],
    ["git checkout HEAD -- package.json"],
    ["git switch main"],
    ["git checkout main"],
    ["git status && git log | head"],
  ])("%s in the primary checkout", (command) => {
    expect(runHook(command, primary)).toBe("");
  });

  test("a branch switch inside a linked worktree", () => {
    expect(runHook(`git checkout -B x ${sha}`, worktree)).toBe("");
  });

  test("git -C naming a linked worktree, run from the primary checkout", () => {
    expect(runHook(`git -C ${worktree} switch feature`, primary)).toBe("");
  });

  test("a directory that is not a repository", () => {
    expect(runHook("git switch feature", root)).toBe("");
  });
});
