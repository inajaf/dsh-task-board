/**
 * Bounded Git history for the AI review.
 *
 * The audit is only useful if it knows what actually happened lately, so the
 * project prompt also carries the current branch, recent commits, recent merge
 * commits, recently pushed remote branches, and a short working-tree summary.
 * Every command is argument-array based (no shell), timeout-bounded, capped in
 * bytes, and failures degrade to an empty section: a project that is not a Git
 * repository, or a machine without `git`, must not break the review.
 */

import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const runFile = promisify(execFile);

export const MAX_GIT_ACTIVITY = 3600;

const MAX_LINE = 180;
const MAX_COMMITS = 20;
const MAX_MERGES = 8;
const MAX_REMOTE_BRANCHES = 6;
const MAX_DIRTY = 8;

/** Collapse one Git output line into a bounded, control-free prompt line. */
export function clampGitLine(line) {
  const cleaned = String(line ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return cleaned.length > MAX_LINE ? `${cleaned.slice(0, MAX_LINE - 1)}…` : cleaned;
}

function toLines(stdout, limit) {
  return String(stdout ?? '')
    .split('\n')
    .map(line => clampGitLine(line))
    .filter(line => line !== '')
    .slice(0, limit);
}

/** Build the bounded prompt section from raw Git command outputs. */
export function formatGitActivity(raw = {}) {
  const branch = clampGitLine(raw.branchStatus ?? '');
  const commits = toLines(raw.commits, MAX_COMMITS);
  const merges = toLines(raw.merges, MAX_MERGES);
  const remoteBranches = toLines(raw.remoteBranches, MAX_REMOTE_BRANCHES)
    .map(line => line.replace(/\|/gu, ' · '));
  // `status: null` means the command could not be read — say nothing instead of
  // claiming a clean tree. A string (even empty) is a real answer.
  const statusKnown = typeof raw.status === 'string';
  const statusLines = statusKnown
    ? String(raw.status).split('\n').map(line => clampGitLine(line)).filter(line => line !== '' && !line.startsWith('##'))
    : [];

  if (branch === '' && commits.length === 0 && merges.length === 0 && remoteBranches.length === 0) {
    return '';
  }

  const lines = [];
  if (branch !== '') lines.push(`Branch: ${branch.replace(/^##\s*/u, '')}`);
  if (commits.length > 0) {
    lines.push(`Recent commits (${commits.length}, newest first):`);
    for (const commit of commits) lines.push(`- ${commit}`);
  }
  if (merges.length > 0) {
    lines.push(`Recent merge commits (${merges.length}, newest first):`);
    for (const merge of merges) lines.push(`- ${merge}`);
  }
  if (remoteBranches.length > 0) {
    lines.push(`Recently pushed remote branches (${remoteBranches.length}, newest first):`);
    for (const ref of remoteBranches) lines.push(`- ${ref}`);
  }
  if (!statusKnown) {
    // Unreadable status: omit the line rather than misreporting a clean tree.
  } else if (statusLines.length > 0) {
    lines.push(`Working tree: ${statusLines.length} changed entr${statusLines.length === 1 ? 'y' : 'ies'} (tracked + untracked)`);
    for (const entry of statusLines.slice(0, MAX_DIRTY)) lines.push(`- ${entry}`);
    if (statusLines.length > MAX_DIRTY) lines.push(`- … ${statusLines.length - MAX_DIRTY} more`);
  } else {
    lines.push('Working tree: clean');
  }

  const text = lines.join('\n');
  return text.length > MAX_GIT_ACTIVITY ? `${text.slice(0, MAX_GIT_ACTIVITY - 1)}…` : text;
}

/**
 * Read the bounded Git activity section for one project directory.
 *
 * @param {string} projectPath absolute project directory
 * @param {{ run?: (args: string[]) => Promise<string>, signal?: AbortSignal }} [options] test seam / cancellation
 * @returns {Promise<string>} prompt section, or '' when unavailable or cancelled
 */
export async function readGitActivity(projectPath, options = {}) {
  if (typeof projectPath !== 'string' || projectPath === '') return '';
  const signal = options.signal;
  if (signal?.aborted === true) return '';
  try {
    const info = await stat(projectPath);
    if (!info.isDirectory()) return '';
  } catch {
    return '';
  }

  const run = options.run ?? (async (args) => {
    const { stdout } = await runFile('git', ['-C', projectPath, ...args], {
      timeout: 4_000,
      maxBuffer: 256 * 1024,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
      ...(signal === undefined ? {} : { signal }),
    });
    return stdout;
  });

  // `null` distinguishes a failed read from a legitimately empty answer.
  const read = async (args) => {
    if (signal?.aborted === true) return null;
    try {
      const output = await run(args);
      return typeof output === 'string' ? output : null;
    } catch {
      return null;
    }
  };

  const inside = await read(['rev-parse', '--is-inside-work-tree']);
  if (inside === null || inside.trim() !== 'true') return '';
  if (signal?.aborted === true) return '';

  // One status call answers both questions: the first line carries the branch
  // (and ahead/behind), the rest is the tracked + untracked change list.
  const [status, commits, merges, remoteBranches] = await Promise.all([
    read(['status', '--porcelain=v1', '-b']),
    read(['log', '--max-count', String(MAX_COMMITS), '--date=short', '--pretty=format:%h %ad %s']),
    read(['log', '--max-count', String(MAX_MERGES), '--merges', '--date=short', '--pretty=format:%h %ad %s']),
    read(['for-each-ref', '--sort=-committerdate', 'refs/remotes', '--format=%(refname:short)|%(committerdate:short)|%(subject)']),
  ]);
  if (signal?.aborted === true) return '';

  const statusText = status === null ? null : status;
  const branchStatus = statusText === null ? '' : statusText.split('\n', 1)[0];
  return formatGitActivity({
    branchStatus,
    commits: commits === null ? '' : commits,
    merges: merges === null ? '' : merges,
    remoteBranches: remoteBranches === null
      ? ''
      : remoteBranches
        .split('\n')
        .filter(line => line !== '' && line.split('|', 1)[0] !== 'origin')
        .slice(0, MAX_REMOTE_BRANCHES)
        .join('\n'),
    status: statusText,
  });
}
