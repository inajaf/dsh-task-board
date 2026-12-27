/**
 * GitHub issue sync for the task board.
 *
 * The service shells out to the user's own `gh` CLI, never to a network API of
 * its own: authentication, repository access and rate limits stay where the
 * user already configured them. Every command is an argument array (no shell),
 * timeout-bounded and capped in bytes; every failure is a short `GithubError`,
 * so a missing `gh` or an unauthenticated machine degrades to "unavailable"
 * instead of breaking the board.
 */

import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const runFile = promisify(execFile);

const GH_TIMEOUT_MS = 20_000;
const GIT_TIMEOUT_MS = 4_000;
const MAX_BUFFER_BYTES = 64 * 1024;
const DETECT_TTL_MS = 60_000;
const AUTH_TTL_MS = 5 * 60_000;
/** PR/CI reads run on the client's 12 s poll; a little staleness is cheaper than a gh call. */
const PULL_LIST_TTL_MS = 60_000;
const ISSUE_STATE_TTL_MS = 90_000;
const PULL_STATE_TTL_MS = 90_000;
const PULL_LIST_LIMIT = 30;
const MAX_ISSUE_TITLE = 250;
const MAX_ERROR_MESSAGE = 300;

const ISSUE_URL = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/issues\/(\d+)\/?$/u;
const REPO_SEGMENT = /^[A-Za-z0-9_.-]+$/u;
// A GitHub login; used only for the --assignee argument, never for a URL.
const GH_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u;

/** A value that is a plain JSON object rather than an array or null. */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lower(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function textOrEmpty(value) {
  return typeof value === 'string' ? value : '';
}

/**
 * Reduce a `gh ... --json statusCheckRollup` array to one CI verdict.
 *
 * Check runs carry `status` + `conclusion`; status contexts carry `state`. The
 * precedence is failure > pending > success, and anything else (neutral,
 * skipped, no checks) is `null` — a mixed rollup must report the worst signal,
 * because a green summary over one cancelled job is a lie.
 *
 * @param {unknown} statusCheckRollup the raw rollup array
 * @returns {'success'|'failure'|'pending'|null}
 */
export function rollupCi(statusCheckRollup) {
  if (!Array.isArray(statusCheckRollup) || statusCheckRollup.length === 0) return null;
  let pending = false;
  let success = false;
  for (const entry of statusCheckRollup) {
    if (!isRecord(entry)) continue;
    const status = lower(entry.status);
    const conclusion = lower(entry.conclusion);
    const state = lower(entry.state);
    if (conclusion === 'failure' || conclusion === 'timed_out' || conclusion === 'cancelled'
      || conclusion === 'timedout' || conclusion === 'canceled'
      || state === 'failure' || state === 'error') {
      return 'failure';
    }
    if (status === 'pending' || status === 'in_progress' || status === 'inprogress' || status === 'queued'
      || state === 'pending') {
      pending = true;
    } else if (conclusion === 'success' || state === 'success') {
      success = true;
    }
  }
  if (pending) return 'pending';
  if (success) return 'success';
  return null;
}

/**
 * Parse `gh pr list --json …` stdout into normalized open-PR items.
 *
 * Forgiving by contract: `gh` failures surface as an empty list upstream, and a
 * malformed row is skipped instead of failing the whole overview.
 *
 * @param {string} stdout raw JSON array printed by gh
 * @returns {Array<{number:number,title:string,body:string,url:string,state:string,isDraft:boolean,headRefName:string,statusCheckRollup:unknown[]}>}
 */
export function parsePullList(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout ?? ''));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const list = [];
  for (const raw of parsed) {
    if (!isRecord(raw)) continue;
    const number = typeof raw.number === 'number' ? raw.number : Number(raw.number);
    if (!Number.isInteger(number) || number <= 0) continue;
    const state = textOrEmpty(raw.state).trim() === '' ? 'OPEN' : textOrEmpty(raw.state).trim().toUpperCase();
    list.push({
      number,
      title: textOrEmpty(raw.title),
      body: textOrEmpty(raw.body),
      url: textOrEmpty(raw.url),
      state,
      isDraft: raw.isDraft === true,
      headRefName: textOrEmpty(raw.headRefName),
      statusCheckRollup: Array.isArray(raw.statusCheckRollup) ? raw.statusCheckRollup : [],
    });
  }
  return list;
}

/**
 * Parse `gh pr view <n> --json state,mergedAt,mergeCommit,baseRefName,headRefName,title,url,author`
 * stdout into the small shape the merged-bot-card guard needs. Missing values
 * become empty; an unknown state throws so the caller skips the card instead
 * of guessing.
 *
 * @param {string} stdout raw JSON object printed by gh
 * @returns {{state:'OPEN'|'CLOSED'|'MERGED', mergedAt:string|null, mergeCommit:string, baseRefName:string, headRefName:string, title:string, url:string, authorLogin:string, authorIsBot:boolean}}
 * @throws {GithubError} `github_view_failed` for invalid JSON or an unknown state
 */
export function parsePullState(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout ?? ''));
  } catch {
    throw new GithubError('github_view_failed', 'gh pr view returned invalid JSON');
  }
  if (!isRecord(parsed)) {
    throw new GithubError('github_view_failed', 'gh pr view returned an invalid pull request');
  }
  const state = textOrEmpty(parsed.state).trim().toUpperCase();
  if (state !== 'OPEN' && state !== 'CLOSED' && state !== 'MERGED') {
    throw new GithubError('github_view_failed', 'gh pr view returned an unknown pull request state');
  }
  const author = isRecord(parsed.author) ? parsed.author : {};
  const mergeCommit = isRecord(parsed.mergeCommit) ? textOrEmpty(parsed.mergeCommit.oid).trim().toLowerCase() : '';
  return {
    state,
    mergedAt: typeof parsed.mergedAt === 'string' && parsed.mergedAt.trim() !== ''
      ? parsed.mergedAt.trim()
      : null,
    mergeCommit,
    baseRefName: textOrEmpty(parsed.baseRefName).trim(),
    headRefName: textOrEmpty(parsed.headRefName).trim(),
    title: textOrEmpty(parsed.title).trim(),
    url: textOrEmpty(parsed.url).trim(),
    authorLogin: textOrEmpty(author.login).trim(),
    authorIsBot: author.is_bot === true,
  };
}

/**
 * Parse `gh issue view <n> --json state,stateReason` stdout.
 *
 * @param {string} stdout raw JSON object printed by gh
 * @returns {{state:'OPEN'|'CLOSED', stateReason?:string}}
 * @throws {GithubError} `github_view_failed` for a malformed or unknown state
 */
export function parseIssueState(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout ?? ''));
  } catch {
    throw new GithubError('github_view_failed', 'gh issue view returned invalid JSON');
  }
  if (!isRecord(parsed)) {
    throw new GithubError('github_view_failed', 'gh issue view returned an invalid issue');
  }
  const state = textOrEmpty(parsed.state).trim().toUpperCase();
  if (state !== 'OPEN' && state !== 'CLOSED') {
    throw new GithubError('github_view_failed', 'gh issue view returned an unknown issue state');
  }
  const issue = { state };
  if (typeof parsed.stateReason === 'string' && parsed.stateReason.trim() !== '') {
    issue.stateReason = parsed.stateReason.trim();
  }
  return issue;
}

/** A GitHub operation that failed in a way the board can store and show. */
export class GithubError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'GithubError';
    this.code = code;
    this.details = details;
  }
}

function unavailable() {
  return { available: false, slug: null };
}

function shortMessage(error, fallback) {
  const raw = typeof error?.stderr === 'string' && error.stderr.trim() !== ''
    ? error.stderr
    : error?.message;
  const text = String(raw ?? '').replace(/\s+/gu, ' ').trim();
  if (text === '') return fallback;
  return text.length > MAX_ERROR_MESSAGE ? `${text.slice(0, MAX_ERROR_MESSAGE - 1)}…` : text;
}

/**
 * Parse a Git remote into a GitHub `owner/repo` slug.
 *
 * Accepts the SSH scp form (`git@github.com:o/r.git`), `ssh://` and `git://`
 * URLs, and `http(s)://` URLs. Any other host, a bare path, or a remote with
 * fewer than two path segments returns null.
 */
export function parseGithubSlug(remote) {
  const text = String(remote ?? '').trim();
  if (text === '') return null;

  let host;
  let pathPart;
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(.+)$/u.exec(text);
  if (!/^[a-z][a-z0-9+.-]*:\/\//iu.test(text) && scp !== null) {
    [, host, pathPart] = scp;
  } else {
    try {
      const url = new URL(text);
      host = url.hostname;
      pathPart = url.pathname;
    } catch {
      return null;
    }
  }
  if (typeof host !== 'string' || host.toLowerCase() !== 'github.com') return null;

  const cleaned = String(pathPart ?? '')
    .replace(/^\/+/u, '')
    .replace(/\/+$/u, '')
    .replace(/\.git$/iu, '');
  const segments = cleaned.split('/').filter(segment => segment !== '');
  if (segments.length < 2) return null;
  const [owner, repo] = segments;
  if (!REPO_SEGMENT.test(owner) || !REPO_SEGMENT.test(repo)) return null;
  return `${owner}/${repo}`;
}

/** Find the last issue URL `gh issue create` printed and turn it into `{ number, url }`. */
export function parseIssueOutput(output) {
  const lines = String(output ?? '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '');
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const match = ISSUE_URL.exec(lines[index]);
    if (match !== null) {
      return { number: Number(match[3]), url: lines[index].replace(/\/+$/u, '') };
    }
  }
  return null;
}

async function defaultRun(args, { cwd, signal } = {}) {
  const { stdout } = await runFile('gh', args, {
    cwd,
    timeout: GH_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER_BYTES,
    windowsHide: true,
    ...(signal === undefined ? {} : { signal }),
  });
  return typeof stdout === 'string' ? stdout : String(stdout ?? '');
}

async function defaultRunGit(args, { cwd, signal } = {}) {
  const { stdout } = await runFile('git', ['-C', cwd, ...args], {
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER_BYTES,
    windowsHide: true,
    ...(signal === undefined ? {} : { signal }),
  });
  return typeof stdout === 'string' ? stdout : String(stdout ?? '');
}

/**
 * Create the GitHub service.
 *
 * @param {object} [options]
 * @param {(args: string[], opts: { cwd?: string }) => Promise<string>} [options.run] `gh` runner (test seam)
 * @param {(args: string[], opts: { cwd?: string }) => Promise<string>} [options.runGit] `git` runner (test seam)
 * @param {() => number} [options.now] millisecond clock (test seam)
 * @param {(message: string) => void} [options.log]
 */
export function createGithubService({
  run = defaultRun,
  runGit = defaultRunGit,
  now = () => Date.now(),
  log = () => {},
} = {}) {
  if (typeof run !== 'function') throw new TypeError('createGithubService requires a run(args, opts) function');
  if (typeof runGit !== 'function') throw new TypeError('createGithubService requires a runGit(args, opts) function');

  const detectCache = new Map();
  const pullListCache = new Map();
  const issueStateCache = new Map();
  const pullStateCache = new Map();
  let authCache = null;
  let userCache = null;

  async function isAuthenticated(cwd, signal) {
    const timestamp = now();
    if (authCache !== null && timestamp - authCache.at < AUTH_TTL_MS) return authCache.value;
    let value = false;
    try {
      await run(['auth', 'status'], { cwd, signal });
      value = true;
    } catch (error) {
      log(`task-board: gh auth status failed: ${shortMessage(error, 'not authenticated')}`);
    }
    authCache = { at: now(), value };
    return value;
  }

  /**
   * Login of the authenticated `gh` user, cached for AUTH_TTL_MS. New issues
   * and PRs are assigned to this account so board-created work lands on the
   * user who owns the repository; a failed or malformed lookup simply omits
   * the flag instead of failing the issue.
   */
  async function authenticatedLogin(cwd, signal) {
    const timestamp = now();
    if (userCache !== null && timestamp - userCache.at < AUTH_TTL_MS) return userCache.value;
    let value = null;
    try {
      const output = await run(['api', 'user', '--jq', '.login'], { cwd, signal });
      const login = String(output ?? '').trim();
      if (GH_LOGIN.test(login)) value = login;
    } catch (error) {
      log(`task-board: gh user lookup failed: ${shortMessage(error, 'not available')}`);
    }
    userCache = { at: now(), value };
    return value;
  }

  async function detectUncached(projectPath, signal) {
    let info;
    try {
      info = await stat(projectPath);
    } catch {
      return unavailable();
    }
    if (!info.isDirectory()) return unavailable();
    let remote;
    try {
      remote = await runGit(['remote', 'get-url', 'origin'], { cwd: projectPath, signal });
    } catch {
      return unavailable();
    }
    const slug = parseGithubSlug(remote);
    if (slug === null) return unavailable();
    const authenticated = await isAuthenticated(projectPath, signal);
    return { available: authenticated, slug };
  }

  /** Detection for one project path, cached for 60 s; never throws. */
  async function detect(projectPath, { signal } = {}) {
    if (typeof projectPath !== 'string' || projectPath === '') return unavailable();
    const timestamp = now();
    const cached = detectCache.get(projectPath);
    if (cached !== undefined && timestamp - cached.at < DETECT_TTL_MS) return cached.value;
    let value;
    try {
      value = await detectUncached(projectPath, signal);
    } catch (error) {
      log(`task-board: GitHub detection failed for ${projectPath}: ${shortMessage(error, 'error')}`);
      value = unavailable();
    }
    detectCache.set(projectPath, { at: now(), value });
    return value;
  }

  /** Create one issue through `gh`; the issue URL is the returned value. */
  async function createIssue({ projectPath, title, body } = {}) {
    if (typeof projectPath !== 'string' || projectPath === '') {
      throw new GithubError('github_create_failed', 'No project path is available for the GitHub issue');
    }
    const issueTitle = String(title ?? '').replace(/\s+/gu, ' ').trim().slice(0, MAX_ISSUE_TITLE);
    if (issueTitle === '') {
      throw new GithubError('github_create_failed', 'Issue title must not be empty');
    }
    const assignee = await authenticatedLogin(projectPath);
    const args = ['issue', 'create', '--title', issueTitle, '--body', String(body ?? '')];
    if (assignee !== null) args.push('--assignee', assignee);
    let output;
    try {
      output = await run(args, { cwd: projectPath });
    } catch (error) {
      throw new GithubError('github_create_failed', shortMessage(error, 'gh issue create failed'));
    }
    const parsed = parseIssueOutput(output);
    if (parsed === null) {
      throw new GithubError('github_create_failed', 'gh issue create returned no issue URL');
    }
    return parsed;
  }

  /** Close or reopen one issue through `gh`. */
  async function setIssueState({ projectPath, number, state } = {}) {
    const issueNumber = typeof number === 'number' ? number : Number(number);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new GithubError('github_update_failed', 'Issue number is invalid');
    }
    if (state !== 'closed' && state !== 'open') {
      throw new GithubError('github_update_failed', 'Issue state must be "open" or "closed"');
    }
    if (typeof projectPath !== 'string' || projectPath === '') {
      throw new GithubError('github_update_failed', 'No project path is available for the GitHub issue');
    }
    const action = state === 'closed' ? 'close' : 'reopen';
    try {
      await run(['issue', action, String(issueNumber)], { cwd: projectPath });
    } catch (error) {
      throw new GithubError('github_update_failed', shortMessage(error, `gh issue ${action} failed`));
    }
  }

  const PULL_LIST_ARGS = [
    'pr', 'list', '--state', 'open',
    '--json', 'number,title,body,url,isDraft,headRefName,statusCheckRollup',
    '--limit', String(PULL_LIST_LIMIT),
  ];

  /**
   * Open pull requests for one project path, cached for 60 s.
   *
   * Never throws: a missing `gh`, an unauthenticated machine or a non-GitHub
   * path degrades to an empty list so the board can simply show no PR chip.
   *
   * @param {string} projectPath absolute project directory
   * @returns {Promise<ReturnType<typeof parsePullList>>}
   */
  async function listPullRequests(projectPath, { signal } = {}) {
    if (typeof projectPath !== 'string' || projectPath === '') return [];
    const timestamp = now();
    const cached = pullListCache.get(projectPath);
    if (cached !== undefined && timestamp - cached.at < PULL_LIST_TTL_MS) return cached.value;
    let value = [];
    try {
      // `listPullRequests` items expose the rollup verdict the board shows.
      value = parsePullList(await run(PULL_LIST_ARGS, { cwd: projectPath, signal }))
        .map(pr => ({ ...pr, ci: rollupCi(pr.statusCheckRollup) }));
    } catch (error) {
      log(`task-board: gh pr list failed for ${projectPath}: ${shortMessage(error, 'error')}`);
      value = [];
    }
    pullListCache.set(projectPath, { at: now(), value });
    return value;
  }

  /**
   * Current state of one GitHub issue, cached for 90 s per path#number.
   *
   * A failure is a short `GithubError('github_view_failed')`; the failure is
   * cached for the same window so a 12 s poll cannot spawn `gh` every tick.
   *
   * @param {{projectPath?: string, number?: number}} input
   * @returns {Promise<{state:'OPEN'|'CLOSED', stateReason?:string}>}
   */
  async function getIssueState({ projectPath, number } = {}, { signal } = {}) {
    const issueNumber = typeof number === 'number' ? number : Number(number);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new GithubError('github_view_failed', 'Issue number is invalid');
    }
    if (typeof projectPath !== 'string' || projectPath === '') {
      throw new GithubError('github_view_failed', 'No project path is available for the GitHub issue');
    }
    const key = `${projectPath}#${issueNumber}`;
    const timestamp = now();
    const cached = issueStateCache.get(key);
    if (cached !== undefined && timestamp - cached.at < ISSUE_STATE_TTL_MS) {
      if (cached.error !== undefined) throw cached.error;
      return cached.value;
    }
    let value;
    try {
      value = parseIssueState(await run(
        ['issue', 'view', String(issueNumber), '--json', 'state,stateReason'],
        { cwd: projectPath, signal },
      ));
    } catch (error) {
      const failure = error instanceof GithubError
        ? error
        : new GithubError('github_view_failed', shortMessage(error, 'gh issue view failed'));
      issueStateCache.set(key, { at: now(), error: failure });
      throw failure;
    }
    issueStateCache.set(key, { at: now(), value });
    return value;
  }

  /**
   * Current state and merge metadata of one GitHub pull request, cached for
   * 90 s per path#number. A failure is a cached `GithubError('github_view_failed')`
   * so the 12 s poll cannot spawn `gh` on every tick for one unreachable PR.
   *
   * @param {{projectPath?: string, number?: number}} input
   * @returns {Promise<ReturnType<typeof parsePullState>>}
   */
  async function getPullRequestState({ projectPath, number } = {}, { signal } = {}) {
    const pullNumber = typeof number === 'number' ? number : Number(number);
    if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
      throw new GithubError('github_view_failed', 'Pull request number is invalid');
    }
    if (typeof projectPath !== 'string' || projectPath === '') {
      throw new GithubError('github_view_failed', 'No project path is available for the GitHub pull request');
    }
    const key = `${projectPath}#${pullNumber}`;
    const timestamp = now();
    const cached = pullStateCache.get(key);
    if (cached !== undefined && timestamp - cached.at < PULL_STATE_TTL_MS) {
      if (cached.error !== undefined) throw cached.error;
      return cached.value;
    }
    let value;
    try {
      value = parsePullState(await run(
        ['pr', 'view', String(pullNumber), '--json', 'state,mergedAt,mergeCommit,baseRefName,headRefName,title,url,author'],
        { cwd: projectPath, signal },
      ));
    } catch (error) {
      const failure = error instanceof GithubError
        ? error
        : new GithubError('github_view_failed', shortMessage(error, 'gh pr view failed'));
      pullStateCache.set(key, { at: now(), error: failure });
      throw failure;
    }
    pullStateCache.set(key, { at: now(), value });
    return value;
  }

  return { detect, createIssue, setIssueState, listPullRequests, getIssueState, getPullRequestState };
}
