/**
 * Per-task Git worktrees for task chats (DESIGN-V3-P4 §P4.1).
 *
 * One task gets one branch (`task/<short id>`) and one working tree, so two
 * chats started from the board cannot edit one checkout at the same time. The
 * worktree starts from the repository's committed HEAD; uncommitted changes in
 * the shared checkout stay there.
 *
 * Every Git call is an argv-only `execFile` with a 60 s timeout, and the module
 * imports nothing from the Harness so it stays testable with plain Node. The
 * optional `run` seam lets a test replace Git without a subprocess.
 */

import { execFile } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const runFile = promisify(execFile);

export const GIT_TIMEOUT_MS = 60_000;
export const WORKTREE_ERROR_CODE = 'worktree_failed';

const MAX_BUFFER = 256 * 1024;
const MAX_SHORT_ID = 8;
const MAX_PROJECT_SLUG = 40;
const MAX_ERROR = 300;
const MAX_DETAIL = 200;

/** A worktree failure the board reports as `worktree_failed`. */
export class WorktreeError extends Error {
  constructor(message) {
    super(boundedLine(message, MAX_ERROR) || 'The task worktree could not be created');
    this.name = 'WorktreeError';
    this.code = WORKTREE_ERROR_CODE;
  }
}

/** Collapse one Git line into a short, control-free message. */
function boundedLine(value, max) {
  const text = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The one-line detail of a failed Git command, without the `fatal:` prefix. */
function gitFailureDetail(error) {
  const stderr = typeof error?.stderr === 'string' ? error.stderr : '';
  const source = stderr.trim() === '' ? String(error?.message ?? error) : stderr;
  const line = source.split('\n').map(candidate => candidate.trim()).find(candidate => candidate !== '') ?? '';
  return boundedLine(line.replace(/^fatal:\s*/u, ''), MAX_DETAIL);
}

/** Resolve the worktree root from the environment (injectable for tests). */
export function resolveWorktreeRoot(env = process.env, home = homedir()) {
  const configured = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : '';
  const root = configured !== '' ? configured : join(home, '.dsh');
  return join(root, 'task-board', 'worktrees');
}

export const DEFAULT_WORKTREE_ROOT = resolveWorktreeRoot();

function defaultRunner() {
  return async (args, options = {}) => {
    const { stdout } = await runFile('git', args, {
      ...(typeof options.cwd === 'string' && options.cwd !== '' ? { cwd: options.cwd } : {}),
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
    });
    return stdout;
  };
}

function selectRunner(run) {
  return typeof run === 'function' ? run : defaultRunner();
}

/**
 * The short id shared by the branch and the directory. A UUID becomes its first
 * eight characters; characters a branch or path cannot carry become `-`.
 */
function shortTaskId(taskId) {
  const cleaned = String(taskId ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return cleaned.slice(0, MAX_SHORT_ID);
}

/** The branch one task's chat works on: `task/<short id>`. */
export function taskWorktreeBranch(taskId) {
  const short = shortTaskId(taskId);
  if (short === '') throw new WorktreeError('A task id is required for the worktree branch');
  return `task/${short}`;
}

function projectSlug(value, max = MAX_PROJECT_SLUG) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]+/gu, '')
    .replace(/[^A-Za-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .toLowerCase()
    .slice(0, max)
    .replace(/-+$/u, '');
}

/**
 * The directory one task's worktree gets:
 * `<root>/<project-slug>/<short id>`. The slug comes from the repository
 * basename, or the task title when the basename has no safe characters (a
 * repository at `/` does).
 */
export function resolveTaskWorktreePath({ repoPath, taskId, title, root } = {}) {
  const repo = typeof repoPath === 'string' && repoPath.trim() !== '' ? resolve(repoPath.trim()) : '';
  const baseRoot = typeof root === 'string' && root.trim() !== '' ? resolve(root.trim()) : DEFAULT_WORKTREE_ROOT;
  const slug = projectSlug(basename(repo)) || projectSlug(title) || 'project';
  const short = shortTaskId(taskId) || 'task';
  return join(baseRoot, slug, short);
}

async function pathIsDirectory(path) {
  try {
    const info = await stat(path);
    return info.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Compare directories through their real paths: Git reports `/private/var/...`
 * on macOS where the caller passed `/var/...`, and a string compare would make
 * a valid worktree look like a foreign directory.
 */
async function sameDirectory(left, right) {
  try {
    return (await realpath(left)) === (await realpath(right));
  } catch {
    return false;
  }
}

/** Whether one directory is a worktree whose branch and top level are the expected ones. */
async function worktreeMatches(path, branch, execute) {
  try {
    const top = await execute(['-C', path, 'rev-parse', '--show-toplevel'], { cwd: path });
    if (!(await sameDirectory(String(top).trim(), path))) return false;
    const current = await execute(['-C', path, 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd: path });
    return String(current).trim() === branch;
  } catch {
    return false;
  }
}

/**
 * Whether a directory is inside a Git working tree. A missing path, a plain
 * directory and a machine without Git are all `false`; a project that cannot be
 * checked falls back to the shared workspace instead of failing chat start.
 */
export async function isGitRepository(repoPath, { run } = {}) {
  if (typeof repoPath !== 'string' || repoPath.trim() === '') return false;
  const target = resolve(repoPath.trim());
  if (!(await pathIsDirectory(target))) return false;
  const execute = selectRunner(run);
  try {
    const output = await execute(['-C', target, 'rev-parse', '--is-inside-work-tree'], { cwd: target });
    return String(output).trim() === 'true';
  } catch {
    return false;
  }
}

async function branchExists(repoPath, branch, execute) {
  try {
    const output = await execute(['-C', repoPath, 'rev-parse', '--verify', `refs/heads/${branch}`], { cwd: repoPath });
    return String(output).trim() !== '';
  } catch {
    return false;
  }
}

/**
 * The ref the new branch starts from: HEAD when it points at a commit, else the
 * first existing `main`/`master`. An empty repository has no base at all, and
 * starting a task from an unborn branch would produce a worktree that cannot be
 * committed to, so that case fails clearly.
 */
async function resolveBaseRef(repoPath, execute) {
  const hasRef = async (ref) => {
    try {
      const output = await execute(['-C', repoPath, 'rev-parse', '--verify', ref], { cwd: repoPath });
      return String(output).trim() !== '';
    } catch {
      return false;
    }
  };
  if (await hasRef('HEAD^{commit}')) return 'HEAD';
  for (const branch of ['main', 'master']) {
    if (await hasRef(`refs/heads/${branch}^{commit}`)) return branch;
  }
  throw new WorktreeError('The repository has no commits yet; commit before starting an isolated task chat');
}

/**
 * Create (or reuse) the one worktree for a task.
 *
 * Reuse wins over creation: an existing valid directory on the expected branch
 * is returned with `created: false`, so a second Start chat never checks out a
 * second tree. A path that exists but is not that worktree, and a branch that
 * another worktree already holds, are conflicts: they throw `worktree_failed`
 * rather than silently sharing the checkout.
 *
 * @param {{ repoPath: string, taskId: string, title?: string, root?: string,
 *   run?: (args: string[], options: { cwd?: string }) => Promise<string> }} input
 * @returns {Promise<{ worktreePath: string, branch: string, created: boolean }>}
 */
export async function ensureTaskWorktree({ repoPath, taskId, title, root, run } = {}) {
  if (typeof repoPath !== 'string' || repoPath.trim() === '') {
    throw new WorktreeError('The project path is required for a worktree');
  }
  const repo = resolve(repoPath.trim());
  const branch = taskWorktreeBranch(taskId);
  const worktreePath = resolveTaskWorktreePath({ repoPath: repo, taskId, title, root });
  const execute = selectRunner(run);

  if (await pathIsDirectory(worktreePath)) {
    if (await worktreeMatches(worktreePath, branch, execute)) {
      return { worktreePath, branch, created: false };
    }
    throw new WorktreeError(`Cannot reuse ${worktreePath}: it exists but is not a worktree on ${branch}`);
  }

  const base = await resolveBaseRef(repo, execute);
  try {
    await execute(['-C', repo, 'worktree', 'add', '-b', branch, worktreePath, base], { cwd: repo });
  } catch (error) {
    // Two Start clicks can race; the loser must adopt the winner's worktree.
    if (await pathIsDirectory(worktreePath)) {
      if (await worktreeMatches(worktreePath, branch, execute)) {
        return { worktreePath, branch, created: false };
      }
      throw new WorktreeError(`Cannot create the worktree at ${worktreePath}: ${gitFailureDetail(error)}`);
    }
    // A branch left behind by a removed worktree is reusable by attaching it.
    if (await branchExists(repo, branch, execute)) {
      try {
        await execute(['-C', repo, 'worktree', 'add', worktreePath, branch], { cwd: repo });
      } catch (retryError) {
        throw new WorktreeError(`Cannot create the worktree at ${worktreePath}: ${gitFailureDetail(retryError)}`);
      }
      if (await pathIsDirectory(worktreePath)) {
        return { worktreePath, branch, created: true };
      }
    }
    throw new WorktreeError(`Cannot create the worktree at ${worktreePath}: ${gitFailureDetail(error)}`);
  }

  if (!(await pathIsDirectory(worktreePath))) {
    throw new WorktreeError(`Git reported success but ${worktreePath} is missing`);
  }
  return { worktreePath, branch, created: true };
}
