/**
 * Task Board host service: the RPC endpoints, the AI reviews, the agent tool
 * execution, GitHub issue sync and the system-prompt summary.
 *
 * Transport, disk format, and validation live in `index.js`,
 * `host/persistence.js`, and `host/state.js`; this module owns their ordering:
 * mutations apply to memory synchronously, persist before replying, the AI
 * review is de-duplicated per project and mode while a model call is in flight,
 * and GitHub work is queued so a slow or missing `gh` can never block a task
 * mutation or the RPC reply.
 */

import { randomUUID } from 'node:crypto';
import { open, readdir, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import {
  MAX_FOCUS,
  MAX_OUTLINE,
  MAX_PROMPT_SUGGESTIONS,
  applyReleaseCommitGate,
  buildAnalysisPrompt,
  isDuplicateSuggestion,
  parseAnalysis,
} from './analysis.js';
import { buildTaskBrief } from './brief.js';
import { buildDescriptionPrompt, cleanDescriptionText } from './description.js';
import { readCommitReachability, readGitActivity } from './git.js';
import { createGithubService } from './github.js';
import { buildSummaryPrompt, parseSummaryReply } from './summary.js';
import { DEFAULT_WORKTREE_ROOT, ensureTaskWorktree, isGitRepository } from './worktree.js';
import {
  BoardError,
  DEFAULT_LANE,
  DEFAULT_WORKFLOW,
  DONE_CLOSED_ON_GITHUB_REASON,
  DONE_PR_MERGED_REASON,
  IMAGE_MEDIA_TYPES,
  INBOX_ID,
  INBOX_TITLE,
  LANES,
  MAX_ISSUE_ERROR,
  MAX_OVERRIDE_REASON,
  MAX_SESSION_ID,
  WORKFLOWS,
  addAnalysis,
  appendWorkLog,
  applyStatusChange,
  buildBacklog,
  buildMetrics,
  buildPromptSummary,
  buildSessionContext,
  buildSnapshot,
  clampText,
  closeTaskForMergedPullRequest,
  createTask,
  deleteTask,
  isRecord,
  isSimilarSuggestion,
  linkTaskSession,
  normalizeAttachments,
  normalizeSettings,
  normalizeWorkspaces,
  publicGuard,
  publicModelSelection,
  publicSummary,
  publicVerdict,
  publicWorkLog,
  recordTaskGuard,
  recordTaskSummary,
  recordTaskTest,
  recordTaskVerdict,
  resolveProjectTitle,
  resolveSuggestion,
  setDod,
  setSettings,
  setTaskIssue,
  setTaskIsolation,
  setUi,
  updateTask,
} from './state.js';

const MODEL_MAX_TOKENS = 4096;
const MODEL_TEMPERATURE = 0.4;
const ANALYSIS_PURPOSE = 'task-board/analysis';
// P2.12: the completion summary is a short background note, not a review, so it
// gets a smaller output budget and a lower temperature than the audit call.
const SUMMARY_MAX_TOKENS = 1600;
const SUMMARY_TEMPERATURE = 0.3;
const SUMMARY_PURPOSE = 'task-board/summary';
// The description is one short paragraph in Russian, so it needs far less
// output than the JSON summary and benefits from the same low temperature.
const DESCRIPTION_MAX_TOKENS = 800;
const DESCRIPTION_TEMPERATURE = 0.3;
const DESCRIPTION_PURPOSE = 'task-board/description';
const OUTLINE_ENTRY_LIMIT = 40;
const OUTLINE_FILE_BYTES = 2048;
const OUTLINE_FILE_CHARS = 1500;
const OUTLINE_FILES = ['README.md', 'README', 'AGENTS.md'];
const PATCH_KEYS = ['title', 'notes', 'description', 'plan', 'planApproved', 'status', 'priority', 'dueAt', 'workflow', 'lane', 'mergeGroup', 'commit'];
const SETTINGS_KEYS = ['autoIssues', 'autoCiTasks', 'wipLimit', 'weeklyDigest', 'autoSummary', 'verdictGate', 'guardGate', 'worktreeChats', 'teamworkChats', 'autoComputerUse'];
const LIST_LIMIT_DEFAULT = 50;
const LIST_LIMIT_MAX = 200;
const STATUS_ORDER = { doing: 0, todo: 1, done: 2 };
const SESSION_IDS_MAX = 20;
const SESSION_CALL_CONCURRENCY = 6;
// P2.11: the Tasks page reuses a warmed chat instead of starting a cold one.
// The picker lists at most 20 recent sessions and the continuation prompt is
// new-task context only; the reused transcript stays the session's own.
const SESSION_LIST_MAX = 500;
const CONTINUE_PROMPT_PREFIX = 'This chat continues with a new task from the Task board. Previous messages are context; do not repeat work already done.\n\n';
const ISSUE_CONCURRENCY = 2;
const MAX_ISSUE_TITLE = 250;
const GITHUB_UNAVAILABLE = 'GitHub is not available for this project';
// P0: PR/CI overview and issue-state reconciliation share the client's 12 s poll,
// so both are capped at the same small batch as sessionsOverview.
const PR_IDS_MAX = 20;
const PR_TITLE_MIN_MATCH = 15;
const CI_SOURCE_REF_PREFIX = 'pr:';
const MAX_TASK_TITLE = 500;
const ISSUE_SYNC_LIMIT = 20;
const ISSUE_SYNC_CONCURRENCY = 5;
// Merged dependency-bump PR reconciliation shares the issue-sync poll bound.
const PR_SYNC_LIMIT = 20;
const MERGE_COMMIT_PATTERN = /^[0-9a-f]{40}$/u;
const PR_SOURCE_REF_PATTERN = /^pr:[^\s#]+#(\d+)$/u;
// P1: the automated weekly PM digest. Seven days between runs, checked hourly;
// the first activation only stamps the clock and never spends a model call.
const DIGEST_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;
const DIGEST_LOCALE = 'en';

const STATIC_PROMPT = [
  '## Task board',
  'Global board (left sidebar). Tool: task_board (list/create/update/delete/analyze/link_session/record_test/record_verdict/record_guard/record_summary/append_work_log/generate_description/set_dod/start_chat/continue_chat/cancel_chat).',
  'Task chats follow a per-task workflow playbook (quick, standard or deep).',
  'Use task_board when the user asks what is left, wants an overview, or asks you to remember a task. Do not dump the whole board unless asked.',
].join('\n');

function compareNewestFirst(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareDoneFirst(a, b) {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function compareListOrder(a, b) {
  return (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || compareNewestFirst(a, b);
}

function normalizeLimit(value) {
  if (value === undefined || value === null) return LIST_LIMIT_DEFAULT;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return LIST_LIMIT_DEFAULT;
  return Math.min(LIST_LIMIT_MAX, Math.max(1, Math.trunc(numeric)));
}

function normalizeLocale(value) {
  if (typeof value !== 'string') return 'en';
  const locale = value.trim().toLowerCase().slice(0, 16);
  return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/u.test(locale) ? locale : 'en';
}

/** Collect a bounded, de-duplicated list of non-empty string ids. */
function collectBoundedIds(rawIds, endpoint, max) {
  if (rawIds !== undefined && !Array.isArray(rawIds)) {
    throw new BoardError('invalid_payload', `${endpoint} ids must be an array of strings`);
  }
  const ids = [];
  for (const value of Array.isArray(rawIds) ? rawIds : []) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (id === '' || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
}

/**
 * Validate the optional done-gate override carried by updateTask / the tool.
 * `force` must be a boolean; `reason` must be a non-empty string within the
 * stated cap when it is actually used. The gate itself lives in
 * `state.applyStatusChange`, so both mutation paths share one refusal.
 */
function statusOverride(input, applicable = true) {
  const options = {};
  const hasForce = Object.hasOwn(input, 'force');
  const hasReason = Object.hasOwn(input, 'reason');
  if (!applicable) {
    // force/reason are only meaningful for a todo|doing → done transition; a
    // no-op done→done or an unrelated patch must not pretend to override.
    if (hasForce || hasReason) {
      throw new BoardError('invalid_force', 'force/reason only apply when a todo or doing task is marked done');
    }
    return options;
  }
  if (hasForce) {
    if (typeof input.force !== 'boolean') {
      throw new BoardError('invalid_force', 'force must be a boolean');
    }
    options.force = input.force;
  }
  if (hasReason) {
    if (typeof input.reason !== 'string') {
      throw new BoardError('invalid_reason', 'reason must be a string');
    }
    const reason = input.reason.trim();
    if (reason.length > MAX_OVERRIDE_REASON) {
      throw new BoardError('invalid_reason', `reason must be at most ${MAX_OVERRIDE_REASON} characters`);
    }
    options.reason = reason;
  }
  if (options.force === true && options.reason === undefined) {
    // Both callers get the same message; the helper re-checks the reason when
    // the transition actually reaches done.
    throw new BoardError('invalid_reason', 'A forced done transition requires a reason');
  }
  return options;
}

// --- P0.2: PR matching -----------------------------------------------------

function normalizeMatchText(value) {
  return String(value ?? '').replace(/\s+/gu, ' ').trim().toLowerCase();
}

function pullRequestMentionsNumber(pr, number) {
  const pattern = new RegExp(`(?:^|[^0-9])#${number}(?![0-9])`, 'u');
  return pattern.test(String(pr.title ?? '')) || pattern.test(String(pr.body ?? ''));
}

/**
 * Match one task to an open pull request. The order is deliberate: the issue
 * number is the strongest signal, the task id is machine-written into PRs
 * started from the board, and a title match only counts when the title is long
 * enough to be distinctive (a 12-character title would match half the repo).
 *
 * @param {object} task stored task
 * @param {Array<object>} prs normalized open PRs
 * @returns {object|null}
 */
function matchPullRequest(task, prs) {
  const issueNumber = isRecord(task.issue) && Number.isInteger(task.issue.number)
    ? task.issue.number
    : null;
  if (issueNumber !== null && issueNumber > 0) {
    const found = prs.find(pr => pullRequestMentionsNumber(pr, issueNumber));
    if (found !== undefined) return found;
  }
  const id = typeof task.id === 'string' ? task.id.trim() : '';
  if (id !== '') {
    const found = prs.find(pr => String(pr.title ?? '').includes(id) || String(pr.body ?? '').includes(id));
    if (found !== undefined) return found;
  }
  const title = normalizeMatchText(task.title);
  if (title.length >= PR_TITLE_MIN_MATCH) {
    const found = prs.find(pr => normalizeMatchText(pr.title).includes(title)
      || normalizeMatchText(pr.body).includes(title));
    if (found !== undefined) return found;
  }
  return null;
}

/** The compact PR view stored under each task id in the prOverview reply. */
function toPrView(pr) {
  const ci = pr.ci === 'failure' || pr.ci === 'pending' || pr.ci === 'success' ? pr.ci : null;
  return {
    number: pr.number,
    url: pr.url,
    title: pr.title,
    state: pr.state,
    isDraft: pr.isDraft === true,
    headRefName: pr.headRefName,
    ci,
  };
}

/** The trimmed merge group of one task, or null (DESIGN-V3-P4 §P4.2). */
function taskMergeGroup(task) {
  if (!isRecord(task) || typeof task.mergeGroup !== 'string') return null;
  const group = task.mergeGroup.trim();
  return group === '' ? null : group;
}

/**
 * Merge-group order: creation time ascending, id as the tie-break. The panel
 * merges the first PR, re-runs readiness, then the next, so the order has to be
 * deterministic even when two tasks were created in the same millisecond.
 */
function compareGroupOrder(left, right) {
  const leftAt = String(left?.createdAt ?? '');
  const rightAt = String(right?.createdAt ?? '');
  if (leftAt !== rightAt) return leftAt < rightAt ? -1 : 1;
  const leftId = String(left?.id ?? '');
  const rightId = String(right?.id ?? '');
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

function ciTaskTitle(pr) {
  const base = `CI failed in PR #${pr.number}`;
  const title = typeof pr.title === 'string' ? pr.title.trim() : '';
  if (title === '') return base;
  return clampText(`${base}: ${title}`, MAX_TASK_TITLE);
}

function ciTaskNotes(pr) {
  const url = typeof pr.url === 'string' ? pr.url.trim() : '';
  const branch = typeof pr.headRefName === 'string' ? pr.headRefName.trim() : '';
  return clampText(`${url}\nBranch: ${branch}`, 4000);
}

/** Pull request number of an auto-created CI card's `pr:<slug>#<n>` sourceRef. */
function parsePrSourceRef(sourceRef) {
  if (typeof sourceRef !== 'string') return null;
  const match = PR_SOURCE_REF_PATTERN.exec(sourceRef);
  if (match === null) return null;
  const number = Number(match[1]);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/**
 * Whether a pull request is an automation dependency bump worth auto-closing
 * once merged: a Dependabot/Renovate branch or author, or a bot-authored
 * conventional dependency-bump title. Deliberately narrow: a human's own
 * red-CI card stays theirs even if the PR later merges.
 */
function isDependencyBumpPullRequest(pr) {
  const head = normalizeMatchText(pr.headRefName);
  const login = normalizeMatchText(pr.authorLogin);
  const title = normalizeMatchText(pr.title);
  if (head.startsWith('dependabot/') || head.startsWith('renovate/')) return true;
  if (login.includes('dependabot') || login.includes('renovate')) return true;
  // A title alone is not enough: a human's prose PR ("Fix dependency update
  // checker") must keep its own card. Only bot-authored conventional bump
  // titles qualify.
  if (pr.authorIsBot === true && /^(?:chore|build|fix|ci|perf)\(deps(?:-dev)?\)\s*:/u.test(title)) return true;
  return false;
}

function analysisMode(value, code = 'invalid_payload') {
  if (value === undefined || value === null) return 'audit';
  if (value === 'audit' || value === 'pm' || value === 'release') return value;
  throw new BoardError(code, 'mode must be "audit", "pm" or "release"');
}

/** Scoped production-readiness signals; every field is a count the prompt can explain. */
function scopedHealth(tasks, settings, today) {
  const done = tasks.filter(task => task.status === 'done');
  const open = tasks.filter(task => task.status !== 'done');
  const doing = tasks.filter(task => task.status === 'doing');
  const staleBefore = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const stale = open.filter(task => {
    const updated = Date.parse(task.updatedAt);
    return Number.isFinite(updated) && updated < staleBefore;
  }).length;
  return {
    open: open.length,
    doing: doing.length,
    done: done.length,
    overdue: open.filter(task => typeof task.dueAt === 'string' && task.dueAt < today).length,
    stale,
    incompleteDod: open.filter(task => Array.isArray(task.dod) && task.dod.some(item => item.done !== true)).length,
    wipLimit: settings.wipLimit,
    doneWithoutVerdict: done.filter(task => !isRecord(task.verdict)).length,
    doneWithoutGuard: done.filter(task => !isRecord(task.guard)).length,
    doneOverrides: done.filter(task => isRecord(task.doneOverride)).length,
  };
}

function countTasks(tasks) {
  const counts = { open: 0, doing: 0, todo: 0, done: 0, total: tasks.length };
  for (const task of tasks) {
    if (task.status === 'done') {
      counts.done += 1;
    } else {
      counts.open += 1;
      if (task.status === 'doing') counts.doing += 1;
      else counts.todo += 1;
    }
  }
  return counts;
}

async function readBoundedText(path, bytes) {
  let handle;
  try {
    handle = await open(path, 'r');
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.toString('utf8', 0, bytesRead);
  } catch {
    return '';
  } finally {
    if (handle !== undefined) {
      try {
        await handle.close();
      } catch {
        // Reading is best effort; a close failure must not lose the outline path.
      }
    }
  }
}

async function readProjectOutline(projectPath) {
  try {
    const entries = await readdir(projectPath, { withFileTypes: true });
    const names = entries
      .slice(0, OUTLINE_ENTRY_LIMIT)
      .map(entry => entry.name + (entry.isDirectory() ? '/' : ''))
      .sort();
    const parts = [];
    if (names.length > 0) parts.push(`Top-level entries: ${names.join(', ')}`);
    for (const file of OUTLINE_FILES) {
      const text = await readBoundedText(join(projectPath, file), OUTLINE_FILE_BYTES);
      if (text.trim() === '') continue;
      parts.push(`Project notes (${file}):\n${text.slice(0, OUTLINE_FILE_CHARS).trim()}`);
      break;
    }
    return clampText(parts.join('\n\n'), MAX_OUTLINE);
  } catch {
    return '';
  }
}

function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
}

/** Turn a `now` dependency result into an ISO string; a bad clock never breaks a write. */
function toIso(value) {
  try {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? new Date().toISOString() : value.toISOString();
    }
    if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  } catch {
    // fall through to the real clock
  }
  return new Date().toISOString();
}

/** Normalize an executor argument bag while keeping the v1 `runTool(args, signal)` form working. */
function normalizeExec(execOrSignal) {
  if (execOrSignal === undefined || execOrSignal === null || typeof execOrSignal !== 'object') return {};
  if (Object.hasOwn(execOrSignal, 'signal') || Object.hasOwn(execOrSignal, 'agent')) return execOrSignal;
  if (typeof execOrSignal.aborted === 'boolean' || typeof execOrSignal.addEventListener === 'function') {
    return { signal: execOrSignal };
  }
  return execOrSignal;
}

function execAgentId(exec) {
  const id = exec?.agent?.id;
  if (typeof id !== 'string') return null;
  const value = id.trim();
  return value === '' || value.length > 200 ? null : value;
}

/**
 * Create the board service. `workspaceRegistry`, `llm`, `agentDefaultModel`,
 * and `sessionController` are Host services; a missing one degrades the related
 * feature instead of throwing at construction time so the board still works
 * without a model, without sessions, or without GitHub.
 */
export function createBoard({
  store,
  workspaceRegistry = null,
  llm = null,
  agentDefaultModel = null,
  sessionController = null,
  // Durable attachment storage and the Session-owned staged-receipt service.
  // Null in a host that does not compose them; files then refuse with a clear
  // code instead of failing plugin activation.
  attachments = null,
  fileUploads = null,
  sessions = null,
  workingDirectory = null,
  sessionQuery = null,
  github = null,
  // Optional DSH services: plan mode before code and the long-running goal.
  // A profile without them keeps the board; the related features degrade.
  planMode = null,
  goals = null,
  // The Agent Teams service (`ctx.agentTeams` in production). Null outside a
  // profile that ships it; a task chat then starts without Team tools instead
  // of failing the start.
  agentTeams = null,
  now = () => new Date().toISOString(),
  // The directory P4.1 worktrees live in. Tests point it at a temp directory;
  // index.js keeps the `$DSH_HOME/task-board/worktrees` default.
  worktreeRoot = DEFAULT_WORKTREE_ROOT,
  // Called (never awaited) when a task is linked to a session that may already
  // have a live agent: the plugin uses it to attach the per-agent prompt
  // section for tool-linked chats, whose agent predates the link.
  onSessionLinked = () => {},
  // Optional read-only release check supplied by the Host entry. Absent in a
  // profile without the plugin manager or in a board created by an older host.
  checkUpdates = null,
  log = () => {},
} = {}) {
  if (store === undefined || store === null || typeof store.load !== 'function' || typeof store.save !== 'function') {
    throw new TypeError('createBoard requires a state store with load() and save()');
  }

  // A service may be injected as a getter when it is mounted after this plugin.
  // Resolve it at call time so a late plan-mode/goals mount is still seen.
  function optionalServiceAt(value) {
    if (typeof value !== 'function') return value;
    try {
      const service = value();
      return service === undefined ? null : service;
    } catch {
      return null;
    }
  }
  const currentPlanMode = () => optionalServiceAt(planMode);
  const currentGoals = () => optionalServiceAt(goals);
  // Plan mode is mounted on the agent preset context, not always on the
  // plugin context. Read it through the agent context first; never touch an
  // uninjected ctx property (Cordis throws for that).
  async function planModeControllerFor(agent, timeoutMs = 1500) {
    // A direct read works when the service is in this context; the agent
    // context may be isolated, so an explicit inject is the reliable path.
    try {
      const service = agent?.ctx?.get?.('planMode');
      if (service !== undefined && service !== null) return service;
    } catch {
      // get() can be unavailable on a restricted agent context.
    }
    const hostService = currentPlanMode();
    if (hostService !== null && hostService !== undefined) return hostService;
    if (agent === null || agent === undefined || typeof agent.ctx?.inject !== 'function') return null;
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (service) => {
        if (settled) return;
        settled = true;
        resolve(service === undefined ? null : service);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      if (typeof timer?.unref === 'function') timer.unref();
      try {
        agent.ctx.inject(['planMode'], (childCtx) => {
          clearTimeout(timer);
          try {
            finish(childCtx.planMode);
          } catch {
            finish(currentPlanMode());
          }
        });
      } catch {
        clearTimeout(timer);
        finish(currentPlanMode());
      }
    });
  }

  // Prefer the plan-mode service; when the profile isolates it, run its
  // registered `/plan` command through the commands service instead.
  async function selectPlanMode(agent) {
    const controller = await planModeControllerFor(agent);
    if (controller !== null && controller !== undefined && typeof controller.set === 'function') {
      const outcome = controller.set(agent, true);
      if (outcome === 'cancelled') throw new Error('plan mode selection was cancelled by a pending opposite state');
      return;
    }
    throw new Error('plan mode is not available to this task chat; the brief plan gate is used');
  }
  const githubService = github ?? createGithubService({ log });
  const clock = typeof now === 'function' ? now : () => now;
  const nowIso = () => toIso(clock());
  const notifySessionLinked = typeof onSessionLinked === 'function'
    ? sessionId => {
      try {
        onSessionLinked(sessionId);
      } catch (error) {
        log(`task-board: onSessionLinked hook failed: ${error?.message ?? String(error)}`);
      }
    }
    : () => {};

  // --- Agent teamwork for task chats --------------------------------------
  // A chat started or continued from a task should carry the Team tools from
  // its first model step. Every failure here is an extra reported flag, never a
  // failed start: the task chat is useful even without the Team service.

  /** Whether this board enables Agent teamwork for task chats. */
  function teamworkChatsEnabled(state) {
    return normalizeSettings(state?.settings).teamworkChats === true;
  }

  /** The live agent for one session id, when the session is live right now. */
  function taskChatAgent(sessionId) {
    if (sessions === null || typeof sessions.get !== 'function') return null;
    try {
      const agent = sessions.get(sessionId);
      return agent === undefined || agent === null ? null : agent;
    } catch (error) {
      log(`task-board: cannot read the live agent for session ${sessionId}: ${error?.message ?? String(error)}`);
      return null;
    }
  }

  /**
   * Enable Agent teamwork on one task chat. Best-effort by design: a missing
   * service, a cold session, or a refused selection is logged and reported as
   * `false`, so the caller can still link and prompt the chat.
   */
  async function applyTaskTeamwork(state, sessionId) {
    if (!teamworkChatsEnabled(state)) return false;
    if (agentTeams === null || typeof agentTeams.setEnabled !== 'function') {
      log(`task-board: Agent teamwork is unavailable; session ${sessionId} runs without Team tools`);
      return false;
    }
    const agent = taskChatAgent(sessionId);
    if (agent === null) {
      log(`task-board: no live agent for session ${sessionId}; cannot enable Agent teamwork`);
      return false;
    }
    try {
      await agentTeams.setEnabled(agent, true);
      return true;
    } catch (error) {
      log(`task-board: enabling Agent teamwork for session ${sessionId} failed: ${error?.message ?? String(error)}`);
      return false;
    }
  }

  const inFlightAnalyses = new Map();
  const inFlightIssueCreates = new Map();
  // P2.12: at most one auto summary per task id. A done transition schedules it
  // in the background; `drainSummaries()` is the selftest seam.
  const inFlightSummaries = new Map();
  let digestInFlight = null;
  let loaded = null;
  let loading = null;

  // --- background GitHub queue -------------------------------------------
  // Issue work never blocks a reply. A tiny FIFO keeps at most ISSUE_CONCURRENCY
  // commands running, and `drainIssues()` lets the selftest await the queue.
  const issueQueue = [];
  const drainWaiters = [];
  let issueRunning = 0;

  function issueQueueIdle() {
    return issueRunning === 0 && issueQueue.length === 0;
  }

  function flushDrainWaiters() {
    if (!issueQueueIdle()) return;
    const waiters = drainWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  function pumpIssueQueue() {
    while (issueRunning < ISSUE_CONCURRENCY && issueQueue.length > 0) {
      const job = issueQueue.shift();
      issueRunning += 1;
      Promise.resolve()
        .then(job)
        .catch(error => {
          log(`task-board: issue operation failed: ${error?.message ?? String(error)}`);
        })
        .finally(() => {
          issueRunning -= 1;
          pumpIssueQueue();
          flushDrainWaiters();
        });
    }
    flushDrainWaiters();
  }

  function enqueueIssueJob(job) {
    issueQueue.push(job);
    pumpIssueQueue();
  }

  /** Await every queued/running GitHub operation; a test seam only. */
  function drainIssues() {
    if (issueQueueIdle()) return Promise.resolve();
    return new Promise(resolve => {
      drainWaiters.push(resolve);
      flushDrainWaiters();
    });
  }

  function workspaces() {
    let listed;
    try {
      listed = workspaceRegistry?.list?.();
    } catch (error) {
      log(`task-board: cannot read the workspace registry: ${error?.message ?? String(error)}`);
      return [];
    }
    return normalizeWorkspaces(listed);
  }

  async function ensureState() {
    if (loaded !== null) return loaded;
    if (loading === null) {
      loading = store.load().then(state => {
        loaded = state;
        return state;
      });
    }
    return loading;
  }

  async function persist(state) {
    try {
      await store.save(state);
    } catch (error) {
      if (error instanceof BoardError) throw error;
      throw new BoardError('persist_failed', `Cannot save the task board: ${error?.message ?? String(error)}`, {});
    }
  }

  function findTaskById(state, id) {
    const task = state.tasks.find(candidate => candidate.id === id);
    if (task === undefined) {
      throw new BoardError('task_not_found', `Task not found: ${String(id)}`);
    }
    return task;
  }

  function findTaskOrNull(state, id) {
    return state.tasks.find(candidate => candidate.id === id) ?? null;
  }

  function currentSelection() {
    if (llm === null || typeof llm.stream !== 'function') return null;
    try {
      const selection = agentDefaultModel?.currentSelection?.();
      if (selection !== null && typeof selection === 'object'
        && typeof selection.provider === 'string' && selection.provider !== ''
        && typeof selection.model === 'string' && selection.model !== '') {
        return selection;
      }
    } catch (error) {
      log(`task-board: cannot read the default model: ${error?.message ?? String(error)}`);
    }
    return null;
  }

  function currentModel() {
    const selection = currentSelection();
    return selection === null ? null : { provider: selection.provider, model: selection.model };
  }

  // --- background completion summary (DESIGN-V3-P2 §P2.12) -----------------
  // A done transition schedules one generation per task. Nothing is awaited by
  // the mutation reply; a failure is logged and leaves `summary` as it was.

  function timestampMs(value) {
    if (typeof value !== 'string' || value.trim() === '') return 0;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }

  async function collectSummaryText(chunks) {
    let text = '';
    for await (const chunk of chunks) {
      if (chunk?.type === 'text-delta') {
        if (typeof chunk.text === 'string') text += chunk.text;
        continue;
      }
      if (chunk?.type !== 'finish') continue;
      const reason = chunk.reason ?? {};
      if (reason.kind === 'error') {
        throw new BoardError('summary_failed', `The completion summary failed: ${reason.failure?.message ?? 'model error'}`);
      }
      if (reason.kind === 'aborted') {
        throw new BoardError('summary_aborted', 'The completion summary was cancelled');
      }
    }
    return text;
  }

  /** The same stream/collect shape as the summary, with its own error codes. */
  async function collectDescriptionText(chunks) {
    let text = '';
    for await (const chunk of chunks) {
      if (chunk?.type === 'text-delta') {
        if (typeof chunk.text === 'string') text += chunk.text;
        continue;
      }
      if (chunk?.type !== 'finish') continue;
      const reason = chunk.reason ?? {};
      if (reason.kind === 'error') {
        throw new BoardError('description_failed', `The description failed: ${reason.failure?.message ?? 'model error'}`);
      }
      if (reason.kind === 'aborted') {
        throw new BoardError('description_aborted', 'The description was cancelled');
      }
    }
    return text;
  }

  /** A task has a description only when a non-empty string is stored. */
  function hasDescription(task) {
    return typeof task?.description === 'string' && task.description.trim() !== '';
  }

  async function runSummary(taskId, signal, options = {}) {
    const force = options.force === true;
    const state = await ensureState();
    if (!force && (!isRecord(state.settings) || state.settings.autoSummary !== true)) return null;
    if (llm === null || typeof llm.stream !== 'function') return null;
    const selection = currentSelection();
    if (selection === null) return null;
    const task = findTaskOrNull(state, taskId);
    if (task === null || task.status !== 'done') return null;
    const startedDoneAt = task.doneAt;
    const startedMs = timestampMs(nowIso());
    const project = projectForTask(state, task);
    const projectPath = typeof project?.path === 'string' && project.path !== '' ? project.path : null;
    // Bounded prompt evidence: the activity reader degrades to '' and the
    // optional signal is the only cancellation path for this background job.
    const gitActivity = projectPath === null ? '' : await readGitActivity(projectPath, { signal });
    const prompt = buildSummaryPrompt({ task, project, gitActivity, locale: 'en' });
    let text;
    try {
      text = await collectSummaryText(llm.stream({
        provider: selection.provider,
        model: selection.model,
        system: prompt.system,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
        maxTokens: SUMMARY_MAX_TOKENS,
        temperature: SUMMARY_TEMPERATURE,
        purpose: SUMMARY_PURPOSE,
        ...(signal === undefined ? {} : { signal }),
      }));
    } catch (error) {
      log(`task-board: auto summary failed for task ${taskId}: ${error?.message ?? String(error)}`);
      return null;
    }
    const parsed = parseSummaryReply(text);
    if (parsed.what.trim() === '') {
      log(`task-board: auto summary for task ${taskId} returned no usable text`);
      return null;
    }
    // The board may have changed while the model was running: a reopened or
    // re-completed task must not receive a note about the earlier completion.
    const current = findTaskOrNull(state, taskId);
    if (current === null || current.status !== 'done' || current.doneAt !== startedDoneAt) return null;
    // A manual note recorded after this generation started is more informed
    // than the model's; never overwrite it.
    if (isRecord(current.summary) && current.summary.source === 'agent'
      && timestampMs(current.summary.at) >= startedMs) {
      return current.summary;
    }
    try {
      recordTaskSummary(state, taskId, parsed, {
        source: 'auto',
        model: `${selection.provider}/${selection.model}`,
        now: nowIso(),
      });
      await persist(state);
      return findTaskOrNull(state, taskId)?.summary ?? null;
    } catch (error) {
      log(`task-board: cannot store the auto summary for task ${taskId}: ${error?.message ?? String(error)}`);
      return null;
    }
  }

  /** Schedule one auto summary; never throws and never blocks the caller. */
  function queueSummary(taskId, signal) {
    const id = typeof taskId === 'string' ? taskId.trim() : '';
    if (id === '' || inFlightSummaries.has(id)) return;
    const run = runSummary(id, signal)
      .catch(error => {
        log(`task-board: auto summary failed for task ${id}: ${error?.message ?? String(error)}`);
      })
      .finally(() => {
        if (inFlightSummaries.get(id) === run) inFlightSummaries.delete(id);
      });
    inFlightSummaries.set(id, run);
  }

  /** Await every queued/running auto summary; a test seam only. */
  async function drainSummaries() {
    while (inFlightSummaries.size > 0) {
      await Promise.all([...inFlightSummaries.values()]);
    }
  }

  /** The linked session's goal phase, when the goals service is present. */
  function publicGoal(task) {
    try {
      const sessionId = typeof task?.sessionId === 'string' ? task.sessionId.trim() : '';
      const service = currentGoals();
      if (sessionId === '' || sessions === null || typeof sessions.get !== 'function'
        || service === null || typeof service.get !== 'function') return null;
      const agent = sessions.get(sessionId);
      if (agent === undefined || agent === null) return null;
      const goal = service.get(agent);
      if (goal === undefined || goal === null || typeof goal.phase !== 'string') return null;
      return { phase: goal.phase, activation: goal.activation === 'armed' ? 'armed' : 'disarmed' };
    } catch {
      return null;
    }
  }

  function publicTask(state, task, workspaceList) {
    return {
      id: task.id,
      projectId: task.projectId,
      projectTitle: resolveProjectTitle(state, workspaceList, task.projectId),
      title: task.title,
      notes: task.notes,
      description: typeof task.description === 'string' && task.description !== '' ? task.description : null,
      plan: typeof task.plan === 'string' && task.plan !== '' ? task.plan : null,
      planApproved: task.planApproved === true,
      goal: publicGoal(task),
      workLog: publicWorkLog(task.workLog),
      status: task.status,
      priority: task.priority,
      workflow: WORKFLOWS.includes(task.workflow) ? task.workflow : DEFAULT_WORKFLOW,
      lane: LANES.includes(task.lane) ? task.lane : DEFAULT_LANE,
      laneSource: task.laneSource === 'user' ? 'user' : 'auto',
      source: task.source,
      sourceRef: typeof task.sourceRef === 'string' && task.sourceRef !== '' ? task.sourceRef : null,
      sessionId: typeof task.sessionId === 'string' && task.sessionId !== '' ? task.sessionId : null,
      worktree: typeof task.worktree === 'string' && task.worktree !== '' ? task.worktree : null,
      branch: typeof task.branch === 'string' && task.branch !== '' ? task.branch : null,
      isolation: task.isolation === 'worktree' || task.isolation === 'workspace' ? task.isolation : null,
      mergeGroup: taskMergeGroup(task),
      modelSelection: publicModelSelection(task.modelSelection),
      attachments: normalizeAttachments(task.attachments),
      lastTest: isRecord(task.lastTest) ? { ...task.lastTest } : null,
      verdict: publicVerdict(task.verdict),
      commit: typeof task.commit === 'string' && task.commit !== '' ? task.commit : null,
      guard: publicGuard(task.guard),
      issue: isRecord(task.issue) ? { ...task.issue } : null,
      doneOverride: isRecord(task.doneOverride) ? { ...task.doneOverride } : null,
      dueAt: typeof task.dueAt === 'string' && task.dueAt !== '' ? task.dueAt : null,
      dod: Array.isArray(task.dod) ? task.dod.map(item => ({ id: item.id, text: item.text, done: item.done === true })) : [],
      summary: publicSummary(task.summary),
      doneAt: typeof task.doneAt === 'string' && task.doneAt !== '' ? task.doneAt : null,
      reopenedCount: Number.isInteger(task.reopenedCount) && task.reopenedCount >= 0 ? task.reopenedCount : 0,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }

  function requireId(value, endpoint) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new BoardError('invalid_payload', `${endpoint} requires an id`);
    }
    return value.trim();
  }

  /** Resolve the project a task belongs to, live workspace first, stored title second. */
  function projectForTask(state, task) {
    if (task.projectId === INBOX_ID) return { id: INBOX_ID, title: INBOX_TITLE, path: null };
    const list = workspaces();
    const live = list.find(workspace => workspace.id === task.projectId);
    if (live !== undefined) return live;
    return {
      id: task.projectId,
      title: resolveProjectTitle(state, list, task.projectId),
      path: null,
    };
  }

  /** The project directory GitHub commands run in, or null when there is none. */
  function projectWithPath(state, task) {
    const project = projectForTask(state, task);
    return typeof project.path === 'string' && project.path !== '' ? project : null;
  }

  function issueBodyText(task, project) {
    const notes = typeof task.notes === 'string' && task.notes.trim() !== '' ? task.notes.trim() : '—';
    return [
      'Created from the DeepSeek Harness Task board.',
      '',
      `Task: ${task.title}`,
      `Project: ${project.title}`,
      `Priority: ${task.priority}`,
      `Notes: ${notes}`,
      '',
      `Task id: ${task.id}`,
    ].join('\n');
  }

  function issueErrorMessage(error) {
    const raw = String(error?.message ?? error ?? '').replace(/\s+/gu, ' ').trim();
    return clampText(raw === '' ? 'GitHub issue operation failed' : raw, MAX_ISSUE_ERROR);
  }

  async function runIssueCreate(state, taskId, project) {
    const task = findTaskOrNull(state, taskId);
    if (task === null) return;
    const body = issueBodyText(task, project);
    try {
      const created = await githubService.createIssue({
        projectPath: project.path,
        title: clampText(task.title.trim(), MAX_ISSUE_TITLE),
        body,
      });
      if (!isRecord(created) || !Number.isInteger(created.number) || typeof created.url !== 'string') {
        throw new BoardError('github_create_failed', 'GitHub returned an invalid issue');
      }
      const current = findTaskOrNull(state, taskId);
      if (current === null) return;
      setTaskIssue(state, taskId, {
        status: 'open',
        number: created.number,
        url: created.url,
        checkedAt: nowIso(),
      });
      await persist(state);
      // A task created directly as done (backfilled work) would otherwise keep
      // its new issue open forever; close it in the same queued job.
      if (current.status === 'done') {
        await runIssueStateChange(state, taskId, 'closed', project);
      }
    } catch (error) {
      const current = findTaskOrNull(state, taskId);
      if (current === null) return;
      setTaskIssue(state, taskId, { status: 'error', error: issueErrorMessage(error) });
      await persist(state);
    }
  }

  async function runIssueStateChange(state, taskId, next, project) {
    const task = findTaskOrNull(state, taskId);
    if (task === null || task.issue === null || !Number.isInteger(task.issue.number)) return;
    try {
      await githubService.setIssueState({
        projectPath: project.path,
        number: task.issue.number,
        state: next,
      });
      const current = findTaskOrNull(state, taskId);
      if (current === null || current.issue === null) return;
      setTaskIssue(state, taskId, {
        status: next === 'closed' ? 'closed' : 'open',
        number: current.issue.number,
        ...(typeof current.issue.url === 'string' ? { url: current.issue.url } : {}),
        checkedAt: nowIso(),
      });
      await persist(state);
    } catch (error) {
      const current = findTaskOrNull(state, taskId);
      if (current === null || current.issue === null) return;
      setTaskIssue(state, taskId, { ...current.issue, error: issueErrorMessage(error) });
      await persist(state);
    }
  }

  /** Queue the background auto-issue path for a freshly created task. */
  function queueAutoIssue(taskId) {
    enqueueIssueJob(async () => {
      const state = await ensureState();
      if (!isRecord(state.settings) || state.settings.autoIssues !== true) return;
      const task = findTaskOrNull(state, taskId);
      if (task === null || task.issue !== null) return;
      const project = projectWithPath(state, task);
      if (project === null) return;
      let detection;
      try {
        detection = await githubService.detect(project.path);
      } catch {
        return;
      }
      if (detection?.available !== true) return;
      const current = findTaskOrNull(state, taskId);
      if (current === null || current.issue !== null) return;
      if (!isRecord(state.settings) || state.settings.autoIssues !== true) return;
      setTaskIssue(state, taskId, { status: 'creating' });
      await persist(state);
      await runIssueCreate(state, taskId, project);
    });
  }

  /** Queue the issue close/reopen that follows a done/reopen task transition. */
  function queueIssueTransition(taskId, previousStatus, nextStatus) {
    if (previousStatus === nextStatus) return;
    const close = nextStatus === 'done';
    const reopen = previousStatus === 'done' && nextStatus !== 'done';
    if (!close && !reopen) return;
    enqueueIssueJob(async () => {
      const state = await ensureState();
      const task = findTaskOrNull(state, taskId);
      if (task === null || task.issue === null) return;
      const project = projectWithPath(state, task);
      if (project === null) return;
      if (close && task.issue.status === 'open') {
        await runIssueStateChange(state, taskId, 'closed', project);
      } else if (reopen && task.issue.status === 'closed') {
        await runIssueStateChange(state, taskId, 'open', project);
      }
    });
  }

  async function detectGithubByProject(list) {
    const map = new Map();
    await Promise.all(list.map(async workspace => {
      if (workspace.path === null) {
        map.set(workspace.id, { available: false, slug: null });
        return;
      }
      try {
        const detected = await githubService.detect(workspace.path);
        map.set(workspace.id, {
          available: detected?.available === true,
          slug: typeof detected?.slug === 'string' && detected.slug !== '' ? detected.slug : null,
        });
      } catch {
        map.set(workspace.id, { available: false, slug: null });
      }
    }));
    return map;
  }

  function resolveRpcProject(state, projectId) {
    if (projectId === undefined || projectId === null) return { id: INBOX_ID, title: INBOX_TITLE };
    if (typeof projectId !== 'string') {
      throw new BoardError('invalid_payload', 'projectId must be a string when provided');
    }
    const target = projectId.trim();
    if (target === '' || target.toLowerCase() === INBOX_ID) return { id: INBOX_ID, title: INBOX_TITLE };
    const list = workspaces();
    const live = list.find(workspace => workspace.id === target)
      ?? list.find(workspace => workspace.title.toLowerCase() === target.toLowerCase());
    if (live !== undefined) return { id: live.id, title: live.title, path: live.path };
    const stored = state.projectTitles?.[target];
    if (typeof stored === 'string' && stored !== '') return { id: target, title: stored, path: null };
    throw new BoardError('project_not_found', `Unknown project: ${target}`);
  }

  function resolveAnalyzeProject(state, projectId) {
    if (projectId === undefined || projectId === null) return null;
    if (typeof projectId !== 'string') {
      throw new BoardError('invalid_payload', 'projectId must be a string or null');
    }
    const target = projectId.trim();
    if (target === '') return null;
    if (target.toLowerCase() === INBOX_ID) return { id: INBOX_ID, title: INBOX_TITLE, path: null };
    const list = workspaces();
    const live = list.find(workspace => workspace.id === target)
      ?? list.find(workspace => workspace.title.toLowerCase() === target.toLowerCase());
    if (live !== undefined) return live;
    const stored = state.projectTitles?.[target];
    if (typeof stored === 'string' && stored !== '') return { id: target, title: stored, path: null };
    throw new BoardError('project_not_found', `Unknown project: ${target}`);
  }

  function resolveToolProject(state, project, { defaultToInbox = false } = {}) {
    const fallback = defaultToInbox ? { id: INBOX_ID, title: INBOX_TITLE, path: null } : null;
    if (project === undefined || project === null) return fallback;
    if (typeof project !== 'string') {
      throw new BoardError('invalid_arguments', 'project must be a string');
    }
    const target = project.trim();
    if (target === '') return fallback;
    if (target.toLowerCase() === INBOX_ID) return { id: INBOX_ID, title: INBOX_TITLE, path: null };
    const list = workspaces();
    const live = list.find(workspace => workspace.id === target)
      ?? list.find(workspace => workspace.title.toLowerCase() === target.toLowerCase());
    if (live !== undefined) return live;
    const normalized = target.replace(/\\/gu, '/').replace(/\/+$/u, '');
    if (normalized !== '') {
      const byPath = list.find(workspace => {
        const path = (workspace.path ?? '').replace(/\\/gu, '/').replace(/\/+$/u, '');
        return path !== '' && (path === normalized || path.endsWith(`/${normalized}`));
      });
      if (byPath !== undefined) return byPath;
    }
    const stored = state.projectTitles?.[target];
    if (typeof stored === 'string' && stored !== '') return { id: target, title: stored, path: null };
    if (defaultToInbox) return fallback;
    throw new BoardError('project_not_found', `Unknown project: ${target}`);
  }

  async function snapshot() {
    const state = await ensureState();
    const list = workspaces();
    const githubByProject = await detectGithubByProject(list);
    const snapshot = buildSnapshot(state, list, {
      model: currentModel(),
      statePath: store.statePath ?? '',
      githubByProject,
    });
    // The goal is per linked session, not state; attach it for the UI chip.
    snapshot.tasks = snapshot.tasks.map(task => ({ ...task, goal: publicGoal(task) }));
    return snapshot;
  }

  async function createTaskRpc(body) {
    const state = await ensureState();
    const project = resolveRpcProject(state, body.projectId);
    const task = createTask(state, {
      title: body.title,
      notes: body.notes,
      description: body.description,
      plan: body.plan,
      priority: body.priority,
      status: body.status,
      dueAt: body.dueAt,
      workflow: body.workflow,
      lane: body.lane,
      mergeGroup: body.mergeGroup,
      modelSelection: body.modelSelection,
      attachments: body.attachments,
      source: 'user',
      projectId: project.id,
      projectTitle: project.title,
      projectPath: project.path ?? null,
    }, { now: nowIso() });
    await persist(state);
    queueAutoIssue(task.id);
    if (task.status === 'done') queueSummary(task.id);
    return { task: publicTask(state, task, workspaces()) };
  }

  /** Validate the shape of one attachment-service reference before it is stored. */
  function publicAttachmentRef(ref) {
    const normalized = normalizeAttachments([ref]);
    if (normalized.length !== 1) {
      throw new BoardError('attachment_rejected', 'The attachment service returned an unusable reference');
    }
    return normalized[0];
  }

  /**
   * Store one image chosen in the Add form. The returned reference is the only
   * thing the task keeps; the bytes live in the Host attachment store.
   */
  async function saveImageAttachment(input = {}) {
    if (attachments === null || typeof attachments.saveImage !== 'function') {
      throw new BoardError('attachments_unavailable', 'File attachments are unavailable in this profile');
    }
    const mediaType = typeof input.mediaType === 'string' ? input.mediaType.trim() : '';
    if (!IMAGE_MEDIA_TYPES.includes(mediaType)) {
      throw new BoardError('invalid_media_type', 'Only PNG, JPEG, WebP or GIF images are accepted');
    }
    if (!(input.data instanceof Uint8Array) || input.data.length === 0) {
      throw new BoardError('invalid_attachment', 'The image upload is empty');
    }
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    try {
      const ref = await attachments.saveImage({
        data: input.data,
        mediaType,
        ...(name === '' ? {} : { name }),
      });
      return publicAttachmentRef({ kind: 'image', ...ref });
    } catch (error) {
      if (error instanceof BoardError) throw error;
      throw new BoardError('attachment_rejected', `The image was refused: ${String(error?.message ?? error)}`);
    }
  }

  /**
   * Store one generic file from the Add form. The bytes are streamed into the
   * Host attachment store, so the plugin never buffers a large file in memory.
   */
  async function saveFileAttachment(input = {}) {
    if (attachments === null || typeof attachments.saveFileStream !== 'function') {
      throw new BoardError('attachments_unavailable', 'File attachments are unavailable in this profile');
    }
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name === '') {
      throw new BoardError('invalid_attachment_name', 'A file attachment needs a name');
    }
    try {
      const ref = await attachments.saveFileStream({
        data: input.data,
        name,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      });
      return publicAttachmentRef({ kind: 'file', ...ref });
    } catch (error) {
      if (error instanceof BoardError) throw error;
      throw new BoardError('attachment_rejected', `The file was refused: ${String(error?.message ?? error)}`);
    }
  }

  /** Apply one task patch, persist only real changes, then queue issue transitions. */
  async function applyTaskUpdate(state, id, patch, options = {}) {
    const task = findTaskById(state, id);
    const previousStatus = task.status;
    const previousPlanApproved = task.planApproved === true;
    const before = state.revision;
    const updated = updateTask(state, id, patch, {
      now: nowIso(),
      ...(options.force === undefined ? {} : { force: options.force }),
      ...(options.reason === undefined ? {} : { reason: options.reason }),
    });
    if (state.revision !== before) {
      await persist(state);
      queueIssueTransition(id, previousStatus, updated.status);
      if (previousPlanApproved !== true && updated.planApproved === true && typeof updated.sessionId === 'string') {
        // The loop starts only after the plan is explicitly approved; before
        // that the brief gate, not the goal driver, owns the turn.
        const goalFailed = await ensureGoalForTask(updated, updated.sessionId);
        if (goalFailed) log(`task-board: task ${id} plan approved but the goal could not be created`);
      }
      if (previousStatus !== 'done' && updated.status === 'done') {
        queueSummary(id);
        // The goal is the continuation contract; a completed task implies the
        // goal is achieved. Failure is logged and never blocks the done gate.
        await completeGoalForTask(updated);
      }
    }
    return updated;
  }

  async function updateTaskRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'updateTask');
    if (!isRecord(body.patch)) {
      throw new BoardError('invalid_patch', 'updateTask requires a patch object');
    }
    const keys = Object.keys(body.patch);
    const unknown = keys.filter(key => !PATCH_KEYS.includes(key));
    if (unknown.length > 0) {
      throw new BoardError('invalid_patch', `Unsupported patch field(s): ${unknown.join(', ')}`);
    }
    if (keys.length === 0) {
      throw new BoardError('invalid_patch', 'patch must include at least one of title, notes, description, plan, status, priority, dueAt, workflow, lane, mergeGroup, commit');
    }
    const current = findTaskById(state, id);
    const doneTransition = body.patch.status === 'done' && current.status !== 'done';
    const task = await applyTaskUpdate(state, id, body.patch, statusOverride(body, doneTransition));
    return { task: publicTask(state, task, workspaces()) };
  }

  async function deleteTaskRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'deleteTask');
    const removed = findTaskById(state, id);
    const project = projectWithPath(state, removed);
    const issueNumber = removed.issue !== null && removed.issue.status === 'open' && Number.isInteger(removed.issue.number)
      ? removed.issue.number
      : null;
    deleteTask(state, id);
    await persist(state);
    // Deleting a tracked task cancels its GitHub issue; the task row is gone, so
    // this is best effort and never blocks or reports back.
    if (issueNumber !== null && project !== null) {
      enqueueIssueJob(async () => {
        try {
          await githubService.setIssueState({ projectPath: project.path, number: issueNumber, state: 'closed' });
        } catch (error) {
          log(`task-board: closing the issue of a deleted task failed: ${issueErrorMessage(error)}`);
        }
      });
    }
    return { deleted: true, id };
  }

  async function taskBriefRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'taskBrief');
    const task = findTaskById(state, id);
    return { prompt: buildTaskBrief({ task, project: projectForTask(state, task), state }) };
  }

  async function linkSessionRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'linkSession');
    const before = state.revision;
    const task = linkTaskSession(state, id, body.sessionId, { now: nowIso() });
    if (state.revision !== before) {
      await persist(state);
      notifySessionLinked(task.sessionId);
    }
    return { task: publicTask(state, task, workspaces()) };
  }

  /** The task's stored worktree, but only while its directory still exists. */
  async function storedTaskWorktree(task) {
    if (task.isolation !== 'worktree') return null;
    if (typeof task.worktree !== 'string' || !isAbsolute(task.worktree)) return null;
    if (typeof task.branch !== 'string' || task.branch === '') return null;
    try {
      const info = await stat(task.worktree);
      if (!info.isDirectory()) return null;
    } catch {
      return null;
    }
    return { worktreePath: task.worktree, branch: task.branch };
  }

  /**
   * Persist the isolation before a session depends on it. A session create that
   * fails afterwards leaves the worktree on disk and the task fields on disk,
   * which is the consistent state the next Start reuses.
   */
  async function persistTaskIsolation(state, id, fields) {
    const before = state.revision;
    setTaskIsolation(state, id, fields, { now: nowIso() });
    if (state.revision !== before) await persist(state);
  }

  /**
   * Decide where one task chat starts (DESIGN-V3-P4 §P4.1): a per-task Git
   * worktree, the shared workspace, or no project context (Inbox). A Git
   * project whose worktree cannot be created fails the start instead of
   * quietly sharing the checkout two chats could edit at once.
   */
  async function resolveChatIsolation(state, task, project, id) {
    const workspaceRequest = project !== null && project.id !== INBOX_ID && typeof project.id === 'string'
      ? { workspaceId: project.id }
      : {};
    const projectPath = typeof project?.path === 'string' ? project.path.trim() : '';
    if (projectPath === '' || project?.id === INBOX_ID) {
      return { createRequest: workspaceRequest, briefProject: project, worktree: null };
    }
    let repository = false;
    if (normalizeSettings(state.settings).worktreeChats !== false) {
      try {
        repository = await isGitRepository(projectPath);
      } catch {
        repository = false;
      }
    }
    if (!repository) {
      await persistTaskIsolation(state, id, { worktree: null, branch: null, isolation: 'workspace' });
      return { createRequest: workspaceRequest, briefProject: project, worktree: null };
    }
    let worktree = await storedTaskWorktree(task);
    if (worktree === null) {
      try {
        worktree = await ensureTaskWorktree({
          repoPath: projectPath,
          taskId: id,
          title: task.title,
          root: worktreeRoot,
        });
      } catch (error) {
        throw new BoardError(
          'worktree_failed',
          clampText(`Cannot create the task worktree: ${error?.message ?? String(error)}`, 300),
          {},
        );
      }
    }
    await persistTaskIsolation(state, id, {
      worktree: worktree.worktreePath,
      branch: worktree.branch,
      isolation: 'worktree',
    });
    return {
      // Create the chat as a member of the project workspace, so the sidebar
      // lists it under that project. The worktree becomes the agent's working
      // directory after creation (WorkingDirectory.set); the stored session
      // cwd stays the project path, which workspace membership validates.
      createRequest: workspaceRequest,
      briefProject: { ...project, path: worktree.worktreePath },
      worktree: { path: worktree.worktreePath, branch: worktree.branch },
    };
  }

  /**
   * Apply a task's chosen model to its new chat before the first prompt.
   * Best-effort: a missing model service or an unavailable route is reported as
   * a flag, because the task chat is still useful on the default model.
   */
  async function applyTaskModelSelection(task, sessionId) {
    const selection = publicModelSelection(task.modelSelection);
    if (selection === null) return false;
    if (sessionController === null || typeof sessionController.selectModel !== 'function') {
      log(`task-board: no model selection service; session ${sessionId} keeps the default model`);
      return true;
    }
    try {
      await sessionController.selectModel({
        sessionId,
        provider: selection.provider,
        model: selection.model,
        ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
      });
      return false;
    } catch (error) {
      log(`task-board: applying model ${selection.provider}/${selection.model} to session ${sessionId} failed: ${error?.message ?? String(error)}`);
      return true;
    }
  }

  /**
   * Turn stored task attachments into first-prompt content for one new chat.
   * Images travel as base64 image parts (the prompt endpoint admits them);
   * other files are re-staged as Session-owned receipts. A refused attachment
   * is logged and reported, never allowed to block the brief itself.
   */
  async function taskAttachmentParts(task, sessionId) {
    const refs = normalizeAttachments(task.attachments);
    if (refs.length === 0) return { parts: [], failed: false };
    if (attachments === null || fileUploads === null) {
      log(`task-board: attachments are unavailable; session ${sessionId} starts without them`);
      return { parts: [], failed: true };
    }
    const parts = [];
    let failed = false;
    // A text-only route would reject the whole prompt at admission; skip the
    // images instead and report them so the brief itself still arrives.
    let imagesAllowed = true;
    let selection = publicModelSelection(task.modelSelection);
    if (selection === null && agentDefaultModel !== null && typeof agentDefaultModel.currentSelection === 'function') {
      try {
        selection = publicModelSelection(agentDefaultModel.currentSelection());
      } catch (error) {
        selection = null;
      }
    }
    if (selection !== null && llm !== null && typeof llm.resolveModelInfo === 'function') {
      try {
        const info = await llm.resolveModelInfo(selection.provider, selection.model);
        imagesAllowed = info === undefined || info === null
          || info.inputModalities === undefined
          || info.inputModalities.includes('image');
      } catch (error) {
        imagesAllowed = true;
      }
    }
    for (const ref of refs) {
      try {
        if (ref.kind === 'image') {
          if (!imagesAllowed) throw new Error('the selected model does not accept image input');
          if (typeof attachments.readImage !== 'function') throw new Error('image reads are unavailable');
          const stored = await attachments.readImage(ref);
          const data = stored !== null && typeof stored === 'object' ? stored.data : null;
          if (!(data instanceof Uint8Array) || data.length === 0) throw new Error('the stored image is empty');
          parts.push({
            type: 'image',
            mediaType: ref.mediaType,
            data: Buffer.from(data).toString('base64'),
            ...(ref.name === undefined ? {} : { name: ref.name }),
          });
        } else {
          if (typeof attachments.readFileStream !== 'function') throw new Error('file reads are unavailable');
          if (typeof fileUploads.uploadStream !== 'function') throw new Error('file staging is unavailable');
          const staged = await fileUploads.uploadStream({
            sessionId,
            data: attachments.readFileStream(ref),
            name: ref.name,
          });
          const receiptId = staged !== null && typeof staged === 'object' ? staged.receiptId : undefined;
          if (typeof receiptId !== 'string' || receiptId === '') throw new Error('no upload receipt was minted');
          parts.push({ type: 'file', receiptId });
        }
      } catch (error) {
        failed = true;
        log(`task-board: cannot attach ${ref.name ?? ref.attachmentId} to session ${sessionId}: ${error?.message ?? String(error)}`);
      }
    }
    return { parts, failed };
  }

  /**
   * Host-owned chat start for a task (the Tasks page calls this instead of the
   * browser Remote namespaces so the whole create → link → prompt sequence has
   * one implementation and one failure model). The Host service calls are the
   * same ones the Remote namespace wraps; the task is linked before the prompt
   * so the per-agent task-context section exists for the first model step.
   *
   * P4.1: a Git project's chat is created in the task's own worktree (cwd), and
   * the brief names that worktree, so the chat cannot accidentally edit the
   * checkout another task chat is using.
   */
  const MAX_GOAL_OBJECTIVE = 1200;

  /** The long-running goal objective for one task chat. */
  function goalObjective(task) {
    const id = typeof task?.id === 'string' ? task.id : '';
    const title = typeof task?.title === 'string' ? task.title : '';
    return clampText(
      `Complete task board task ${id} "${title}". Read the approved plan and DoD from the task board (task_board action "get_task"). The plan is approved; do not open a new plan gate. Run the full test command in the plan's Tests. IMPORTANT: do not call update_goal complete; the task board completes this goal when the task is done with a passing test, complete DoD and verdict/guard. If work is complete, call task_board action "update" status done instead.`,
      MAX_GOAL_OBJECTIVE,
    );
  }

  /**
   * Create or adopt the task's DSH goal. Called after the first brief prompt so
   * the brief wins the first turn; a missing service/agent is reported, never
   * fatal. Existing active/paused/blocked goals are left alone.
   */
  async function ensureGoalForTask(task, sessionId) {
    if (task === null || task === undefined || task.status === 'done' || task.workflow === 'quick') return false;
    // The plan is the approval contract: no automatic loop until it is approved.
    if (task.planApproved !== true) return false;
    const service = currentGoals();
    if (service === null || typeof service.create !== 'function' || typeof service.get !== 'function') return false;
    try {
      const agent = sessions !== null && typeof sessions.get === 'function' ? sessions.get(sessionId) : null;
      if (agent === null || agent === undefined) return true;
      const current = service.get(agent);
      if (current !== undefined && current !== null && current.phase !== 'complete') return false;
      service.create(agent, { objective: goalObjective(task) });
      return false;
    } catch (error) {
      log(`task-board: cannot create a goal for task ${task.id}: ${error?.message ?? String(error)}`);
      return true;
    }
  }

  /** Complete the linked session's active goal after the task reaches done. */
  async function completeGoalForTask(task) {
    if (task === null || task === undefined || typeof task.sessionId !== 'string') return false;
    const service = currentGoals();
    if (service === null || typeof service.complete !== 'function' || typeof service.get !== 'function') return false;
    if (sessions === null || typeof sessions.get !== 'function') return false;
    try {
      const agent = sessions.get(task.sessionId);
      if (agent === null || agent === undefined) return false;
      const current = service.get(agent);
      if (current === undefined || current === null || current.phase !== 'active') return false;
      service.complete(agent, { id: current.id, revision: current.revision });
      return false;
    } catch (error) {
      log(`task-board: cannot complete the goal for task ${task.id}: ${error?.message ?? String(error)}`);
      return true;
    }
  }

  async function startSessionRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'startSession');
    const task = findTaskById(state, id);
    const project = projectForTask(state, task);
    if (sessionController === null
      || typeof sessionController.create !== 'function'
      || typeof sessionController.prompt !== 'function') {
      throw new BoardError('chat_unavailable', 'Chat sessions are not available in this profile');
    }
    if (body.timeZone !== undefined && (typeof body.timeZone !== 'string' || body.timeZone.length > 100)) {
      throw new BoardError('invalid_payload', 'timeZone must be a short string');
    }
    const isolation = await resolveChatIsolation(state, task, project, id);
    const brief = buildTaskBrief({ task, project: isolation.briefProject, worktree: isolation.worktree, state });
    let created;
    try {
      created = await sessionController.create(isolation.createRequest);
    } catch (error) {
      throw new BoardError('chat_start_failed', `Could not create the chat session: ${error?.message ?? String(error)}`);
    }
    const sessionId = created !== null && typeof created === 'object' && typeof created.sessionId === 'string'
      ? created.sessionId
      : '';
    if (sessionId === '') {
      throw new BoardError('chat_start_failed', 'The chat session could not be created');
    }
    // Apply the task's chosen model before anything reaches the session, so the
    // very first turn runs on the selection the person made when creating it.
    const modelFailed = await applyTaskModelSelection(task, sessionId);
    // The session was created at the workspace path so it remains visible under
    // the project. Point the live agent at the task worktree, the same
    // WorkingDirectory operation the experimental worktree tool uses; files are
    // isolated while the sidebar still shows the chat under its project.
    let worktreeEnterFailed = false;
    if (isolation.worktree !== null
      && (workingDirectory === null || typeof workingDirectory.set !== 'function'
        || sessions === null || typeof sessions.get !== 'function')) {
      worktreeEnterFailed = true;
      log(`task-board: session ${sessionId} cannot enter ${isolation.worktree.path}: workingDirectory/sessions unavailable`);
    } else if (isolation.worktree !== null) {
      try {
        const agent = sessions.get(sessionId);
        if (agent === undefined || agent === null) {
          worktreeEnterFailed = true;
          log(`task-board: no live agent for session ${sessionId}; cannot enter its worktree`);
        } else {
          await workingDirectory.set(agent, isolation.worktree.path);
        }
      } catch (error) {
        worktreeEnterFailed = true;
        log(`task-board: session ${sessionId} could not enter ${isolation.worktree.path}: ${error?.message ?? String(error)}`);
      }
    }
    // Enable Team tools before the link and the prompt, so the first model step
    // sees them. A failure is reported in the result, never thrown: the chat is
    // still created, linked and prompted.
    const teamworkOn = teamworkChatsEnabled(state);
    const teamworkFailed = teamworkOn ? !(await applyTaskTeamwork(state, sessionId)) : false;
    let linkFailed = false;
    try {
      linkTaskSession(state, id, sessionId, { now: nowIso() });
      await persist(state);
      notifySessionLinked(sessionId);
    } catch (error) {
      linkFailed = true;
      log(`task-board: linking the new session to task ${id} failed: ${error?.message ?? String(error)}`);
    }
    // Plan mode must be selected before the prompt: the pending selection is
    // appended at the first accepted pre-step, so the very first model step runs
    // under plan guidance. Standard/deep tasks without a plan get the gate;
    // quick is the explicit opt-out and a recorded plan needs no re-plan.
    let planModeFailed = false;
    let planModeError = null;
    const needsPlanGate = task.workflow !== 'quick' && task.planApproved !== true;
    if (needsPlanGate) {
      try {
        const agent = sessions !== null && typeof sessions.get === 'function' ? sessions.get(sessionId) : null;
        await selectPlanMode(agent);
      } catch (error) {
        planModeFailed = true;
        planModeError = clampText(String(error?.message ?? error), 300);
        log(`task-board: cannot enter plan mode for session ${sessionId}: ${planModeError}`);
      }
      if (planModeFailed) log(`task-board: session ${sessionId} starts without plan mode; the brief asks for a manual plan stop`);
    }
    // Staged after the Agent exists (a receipt is Session-owned) and before the
    // prompt, so the brief and its files arrive in the same user message.
    const stagedAttachments = await taskAttachmentParts(task, sessionId);
    let promptFailed = false;
    let promptError;
    try {
      // The prompt method takes a caller-lifetime signal; a missing one makes
      // the admission path throw before the message reaches the session.
      const promptSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30_000)
        : undefined;
      await sessionController.prompt({
        requestId: `task-board-${randomUUID()}`,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: brief }, ...stagedAttachments.parts],
        ...(typeof body.timeZone === 'string' && body.timeZone !== '' ? { clientTimeZone: body.timeZone } : {}),
      }, promptSignal);
    } catch (error) {
      promptFailed = true;
      promptError = clampText(String(error?.message ?? error), 300);
      log(`task-board: prompting the new session failed: ${promptError}`);
    }
    const goalFailed = promptFailed ? false : await ensureGoalForTask(task, sessionId);
    return {
      sessionId,
      linkFailed,
      promptFailed,
      ...(worktreeEnterFailed ? { worktreeEnterFailed: true } : {}),
      ...(teamworkFailed ? { teamworkFailed: true } : {}),
      ...(modelFailed ? { modelFailed: true } : {}),
      ...(planModeFailed ? { planModeFailed: true } : {}),
      ...(planModeError === null ? {} : { planModeError }),
      ...(goalFailed ? { goalFailed: true } : {}),
      ...(stagedAttachments.failed ? { attachmentsFailed: true } : {}),
      ...(promptError === undefined ? {} : { promptError }),
    };
  }

  /**
   * The recent chat sessions the Tasks page can reuse (DESIGN-V3-P2 §P2.11).
   * Best-effort by design: no session service, or a list read that throws, is an
   * empty picker rather than a broken Tasks page. Subagent and child sessions
   * are left out because continuing them would branch an agent's private work.
   */
  async function sessionsListRpc(body, signal) {
    if (sessionController === null || typeof sessionController.list !== 'function') {
      return { sessions: [] };
    }
    const requestedProjectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
    const requestedProject = requestedProjectId === '' ? null : (workspaces().find(item => item.id === requestedProjectId) ?? null);
    const projectPath = typeof requestedProject?.path === 'string' ? requestedProject.path.trim() : '';
    let raw;
    try {
      raw = await sessionController.list({}, signal);
    } catch (error) {
      log(`task-board: cannot list chat sessions: ${error?.message ?? String(error)}`);
      return { sessions: [] };
    }
    const items = Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.sessions) ? raw.sessions : [];
    const state = await ensureState();
    const taskBySession = new Map();
    for (const task of state.tasks) {
      if (typeof task.sessionId !== 'string' || task.sessionId === '') continue;
      if (!taskBySession.has(task.sessionId)) taskBySession.set(task.sessionId, task);
    }
    const sessions = [];
    for (const item of items) {
      if (!isRecord(item)) continue;
      const id = typeof item.sessionId === 'string' ? item.sessionId.trim() : '';
      if (id === '') continue;
      if (item.origin === 'subagent') continue;
      if (item.parentSessionId) continue;
      const rawTitle = item.projections?.values?.title ?? item.projections?.title ?? null;
      const linked = taskBySession.get(id) ?? null;
      sessions.push({
        id,
        title: typeof rawTitle === 'string' ? rawTitle : null,
        // A missing or malformed timestamp sorts last instead of producing NaN.
        updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
        running: item.running === true,
        ...(typeof item.cwd === 'string' && item.cwd !== '' ? { cwd: item.cwd } : {}),
        linkedTaskId: linked === null ? null : linked.id,
        linkedTaskTitle: linked === null ? null : linked.title,
      });
    }
    // `sessionController.list` normally returns the whole corpus, but a pinned
    // workspace session can be missing from that cheap listing (the sidebar
    // reads workspace membership instead). Fill any workspace member the list
    // did not return from its title projection, so the picker really shows all
    // project chats, not just the recent slice.
    if (requestedProject !== null && sessionQuery !== null
      && typeof sessionQuery.readTitleSnapshot === 'function') {
      let workspaceSessions = [];
      try {
        workspaceSessions = workspaceRegistry?.get?.(requestedProjectId)?.sessionIds ?? [];
      } catch (error) {
        log(`task-board: cannot read workspace sessions: ${error?.message ?? String(error)}`);
      }
      const known = new Set(sessions.map(session => session.id));
      const missing = workspaceSessions.filter(id => typeof id === 'string' && !known.has(id));
      await Promise.all(missing.map(async (id) => {
        try {
          const observation = await sessionQuery.readTitleSnapshot(id);
          const header = observation?.session;
          if (!isRecord(header)) return;
          const linked = taskBySession.get(id) ?? null;
          sessions.push({
            id,
            title: typeof observation.title?.title === 'string' ? observation.title.title : null,
            updatedAt: Number.isFinite(observation.title?.updatedAt) ? observation.title.updatedAt
              : Number.isFinite(header.createdAt) ? header.createdAt : 0,
            running: false,
            ...(typeof header.cwd === 'string' && header.cwd !== '' ? { cwd: header.cwd } : {}),
            linkedTaskId: linked === null ? null : linked.id,
            linkedTaskTitle: linked === null ? null : linked.title,
          });
        } catch (error) {
          log(`task-board: cannot read title for workspace session ${id}: ${error?.message ?? String(error)}`);
        }
      }));
    }
    // The picker previously showed only the 20 newest chats, so an older
    // project chat (still visible in the project sidebar) could not be chosen.
    // Put chats from the task's project first, then keep recency; the client
    // also gets a search field over the larger list.
    const inProject = (session) => projectPath !== ''
      && typeof session.cwd === 'string'
      && (session.cwd === projectPath || session.cwd.startsWith(`${projectPath}/`));
    sessions.sort((a, b) => (inProject(a) ? 0 : 1) - (inProject(b) ? 0 : 1)
      || b.updatedAt - a.updatedAt
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { sessions: sessions.slice(0, SESSION_LIST_MAX) };
  }

  /**
   * Reuse one existing chat session for another task (DESIGN-V3-P2 §P2.11): the
   * session moves off any other task, links to this one and is prompted with the
   * brief. The link is persisted before the prompt, so a prompt failure is
   * reported but never silently undoes a link the user asked for.
   */
  /**
   * Turn a stored AI review into a planning chat. The reviewer's summary and
   * items are the only context the new session needs; it is not linked to a
   * task, so the board's task list stays clean.
   */
  async function startAnalysisSessionRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'startAnalysisSession');
    const analysis = state.analyses.find(item => item.id === id);
    if (analysis === undefined) {
      throw new BoardError('analysis_not_found', `Analysis not found: ${id}`);
    }
    if (sessionController === null
      || typeof sessionController.create !== 'function'
      || typeof sessionController.prompt !== 'function') {
      throw new BoardError('chat_unavailable', 'Chat sessions are not available in this profile');
    }
    const mode = analysis.mode === 'pm' ? 'PM' : analysis.mode === 'release' ? 'release-readiness' : 'scope';
    const lines = [
      `This chat continues from an AI ${mode} review on the Task Board${analysis.projectTitle ? ` for "${analysis.projectTitle}"` : ''}.`,
      'Help me turn it into a concrete production plan and start with the highest-risk blocker. Do not repeat the review; ask only when a product decision is genuinely missing.',
    ];
    if (analysis.verdict) lines.push('', `Verdict: ${analysis.verdict}.`);
    if (analysis.summary) lines.push('', `Review summary: ${analysis.summary}`);
    if (analysis.items.length > 0) {
      lines.push('', 'Suggested work:');
      for (const item of analysis.items) {
        lines.push(`- [${item.priority}/${item.kind}] ${item.title} — ${item.reason}`);
      }
    }
    const workspaceId = typeof analysis.projectId === 'string'
      && analysis.projectId !== ''
      && analysis.projectId !== INBOX_ID
      ? analysis.projectId
      : '';
    let created;
    try {
      created = await sessionController.create(workspaceId === '' ? {} : { workspaceId });
    } catch (error) {
      throw new BoardError('chat_start_failed', `Could not create the chat session: ${error?.message ?? String(error)}`);
    }
    const sessionId = created !== null && typeof created === 'object' && typeof created.sessionId === 'string'
      ? created.sessionId
      : '';
    if (sessionId === '') {
      throw new BoardError('chat_start_failed', 'The chat session could not be created');
    }
    let promptFailed = false;
    let promptError;
    try {
      const promptSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30_000)
        : undefined;
      await sessionController.prompt({
        requestId: `task-board-analysis-${randomUUID()}`,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: lines.join('\n') }],
        ...(typeof body.timeZone === 'string' && body.timeZone !== '' ? { clientTimeZone: body.timeZone } : {}),
      }, promptSignal);
    } catch (error) {
      promptFailed = true;
      promptError = clampText(String(error?.message ?? error), 300);
      log(`task-board: prompting the analysis session failed: ${promptError}`);
    }
    return { sessionId, promptFailed, ...(promptError === undefined ? {} : { promptError }) };
  }

  /** The gate message for an existing chat that must be planned now. */
  function planTaskPrompt(task, planModeFailed) {
    const id = typeof task?.id === 'string' ? task.id : '';
    const title = typeof task?.title === 'string' ? task.title : '';
    const gate = planModeFailed
      ? 'Plan mode could not be activated. Call task_board action "record_plan" with the plan and STOP; ask the user to approve; do not edit until they reply.'
      : 'Plan mode is active. Review the task context, work log and worktree; call exit_plan_mode with the plan; do not edit until approved.';
    return `Plan this task before code. Task ${id}: ${title}. ${gate} The plan must include: Goal; Done predicate; Units (one verify command each); Files/write scope; Tests (full test command + lane guard + visual check if UI); Review/verdict/land gate; Risks; Next step. After approval: call task_board action "record_plan" with the approved plan and continue.${typeof task?.plan === 'string' && task.plan.trim() !== '' ? ' Re-plan: review the recorded plan and propose an updated one.' : ''}`;
  }

  /**
   * Plan an existing task chat (the old-task upgrade path). It activates plan
   * mode on the live linked agent and queues one gate message; the user still
   * approves through exit_plan_mode. Never creates a second chat.
   */
  async function planTaskRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'planTask');
    const task = findTaskById(state, id);
    const sessionId = typeof task.sessionId === 'string' ? task.sessionId.trim() : '';
    if (sessionId === '') {
      throw new BoardError('no_session', 'Plan this task needs a linked chat session; start a chat first');
    }
    if (sessionController === null || typeof sessionController.prompt !== 'function') {
      throw new BoardError('chat_unavailable', 'Chat sessions are not available in this profile');
    }
    const agent = sessions !== null && typeof sessions.get === 'function' ? sessions.get(sessionId) : null;
    if (agent === null || agent === undefined) {
      throw new BoardError('chat_not_live', 'Open the task chat first; its agent is not live');
    }
    let planModeFailed = false;
    let planModeError = null;
    try {
      await selectPlanMode(agent);
    } catch (error) {
      planModeFailed = true;
      planModeError = clampText(String(error?.message ?? error), 300);
      log(`task-board: planTask cannot enter plan mode for ${sessionId}: ${planModeError}`);
    }
    // Re-attach the task context: an old chat may predate the current plugin.
    notifySessionLinked(sessionId);
    let promptFailed = false;
    try {
      const promptSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30_000)
        : undefined;
      await sessionController.prompt({
        requestId: `task-board-plan-${randomUUID()}`,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: planTaskPrompt(task, planModeFailed) }],
      }, promptSignal);
    } catch (error) {
      promptFailed = true;
      log(`task-board: planTask prompt failed for ${sessionId}: ${error?.message ?? String(error)}`);
    }
    const goalFailed = promptFailed ? false : await ensureGoalForTask(task, sessionId);
    return { sessionId, promptFailed, planModeFailed, ...(planModeError === null ? {} : { planModeError }), goalFailed };
  }

  async function continueSessionRpc(body, signal) {
    const id = requireId(body.id, 'continueSession');
    if (typeof body.sessionId !== 'string' || body.sessionId.trim() === '') {
      throw new BoardError('invalid_session_id', 'sessionId must be a non-empty string');
    }
    const sessionId = body.sessionId.trim();
    if (sessionId.length > MAX_SESSION_ID) {
      throw new BoardError('invalid_session_id', `sessionId must be at most ${MAX_SESSION_ID} characters`);
    }
    if (body.timeZone !== undefined && (typeof body.timeZone !== 'string' || body.timeZone.length > 100)) {
      throw new BoardError('invalid_payload', 'timeZone must be a short string');
    }
    const state = await ensureState();
    const task = findTaskById(state, id);
    const teamworkOn = teamworkChatsEnabled(state);
    if (task.sessionId === sessionId) {
      // Re-clicking Continue on an already-linked chat still applies the
      // setting: the toggle may have been off when that chat was started.
      const teamworkApplied = teamworkOn ? await applyTaskTeamwork(state, sessionId) : false;
      const goalFailed = await ensureGoalForTask(task, sessionId);
      return {
        sessionId,
        alreadyLinked: true,
        ...(teamworkOn && !teamworkApplied ? { teamworkFailed: true } : {}),
        ...(goalFailed ? { goalFailed: true } : {}),
      };
    }
    const listed = await sessionsListRpc({}, signal);
    if (!listed.sessions.some(session => session.id === sessionId)) {
      throw new BoardError('session_not_found', `Chat session not found: ${sessionId}`);
    }
    const movedFrom = state.tasks
      .filter(other => other.id !== id && other.sessionId === sessionId)
      .map(other => ({ id: other.id, title: other.title }));
    const now = nowIso();
    // Link first, detach second: a WIP refusal throws before either mutation, so
    // a refused continuation cannot leave the other task unlinked in memory.
    linkTaskSession(state, id, sessionId, { now });
    if (movedFrom.length > 0) {
      for (const other of state.tasks) {
        if (other.id === id || other.sessionId !== sessionId) continue;
        other.sessionId = null;
        other.updatedAt = now;
      }
      // One detach group is one revision, however many tasks it moved.
      state.revision += 1;
    }
    await persist(state);
    notifySessionLinked(sessionId);
    // The live agent can trail the session record. Try before the prompt so the
    // queued brief sees Team tools; a still-cold session is prompted anyway and
    // retried once after the prompt, never blocking on the agent.
    const hadLiveAgent = teamworkOn && taskChatAgent(sessionId) !== null;
    let teamworkApplied = teamworkOn ? await applyTaskTeamwork(state, sessionId) : false;
    let promptFailed = false;
    let promptError;
    try {
      // Same caller-lifetime budget as startSessionRpc; the prompt method needs
      // a signal, and a timed-out one must not leave the RPC hanging.
      const promptSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(30_000)
        : undefined;
      const brief = buildTaskBrief({ task, project: projectForTask(state, task), state });
      await sessionController.prompt({
        requestId: `task-board-${randomUUID()}`,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: `${CONTINUE_PROMPT_PREFIX}${brief}` }],
        ...(typeof body.timeZone === 'string' && body.timeZone !== '' ? { clientTimeZone: body.timeZone } : {}),
      }, promptSignal);
    } catch (error) {
      promptFailed = true;
      promptError = clampText(String(error?.message ?? error), 300);
      log(`task-board: prompting the continued session failed: ${promptError}`);
    }
    if (teamworkOn && !teamworkApplied && !hadLiveAgent) {
      teamworkApplied = await applyTaskTeamwork(state, sessionId);
    }
    const teamworkFailed = teamworkOn && !teamworkApplied;
    const goalFailed = promptFailed ? false : await ensureGoalForTask(task, sessionId);
    return {
      sessionId,
      promptFailed,
      ...(promptError === undefined ? {} : { promptError }),
      ...(teamworkFailed ? { teamworkFailed: true } : {}),
      ...(goalFailed ? { goalFailed: true } : {}),
      movedFrom,
    };
  }

  async function recordTestRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'recordTest');
    const before = state.revision;
    const task = recordTaskTest(state, id, {
      result: body.result,
      kind: body.kind,
      note: body.note,
    }, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  /**
   * Store the independent verifier's verdict (DESIGN-V3-P3 §P3.1). The board
   * cannot identify the caller, so "not the author" is a protocol rule stated
   * in the brief and the tool description; the host enforces only the bounds.
   */
  async function recordVerdictRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'recordVerdict');
    const before = state.revision;
    const task = recordTaskVerdict(state, id, {
      result: body.result,
      note: body.note,
      sha: body.sha,
      by: body.by,
    }, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  /**
   * Store the guard the lane's checks ran (DESIGN-V3-P3 §P3.2). The host never
   * runs the repository's commands; it only records the outcome the done and
   * merge gates read. `force` on a done transition remains the explicit
   * override with a reason.
   */
  async function recordGuardRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'recordGuard');
    const before = state.revision;
    const task = recordTaskGuard(state, id, {
      result: body.result,
      checks: body.checks,
      note: body.note,
      by: body.by,
    }, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  /**
   * Store the agent-authored completion summary (DESIGN-V3-P2 §P2.12). A manual
   * note is allowed on any task state and always overrides an auto summary, so
   * a task chat can attach concrete facts and a screenshot after finishing.
   */
  async function recordSummaryRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'recordSummary');
    const selection = currentSelection();
    const before = state.revision;
    const task = recordTaskSummary(state, id, {
      what: body.what,
      why: body.why,
      touched: body.touched,
      verify: body.verify,
      risks: body.risks,
      screenshot: body.screenshot,
    }, {
      source: 'agent',
      model: selection === null ? null : `${selection.provider}/${selection.model}`,
      now: nowIso(),
    });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  /**
   * Append one compact work-log entry (HOST-WORK-LOG). The log is append-only
   * and newest last, so a compacted or continued chat can recover the decisions
   * and next actions without replaying its transcript.
   */
  async function appendWorkLogRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'appendWorkLog');
    const before = state.revision;
    const task = appendWorkLog(state, id, { text: body.text, by: body.by }, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  /**
   * Explicitly generate the PM completion note for a finished task. Tasks that
   * were completed before auto-summary existed have none, so the Tasks page
   * offers one button per such row; this path bypasses the autoSummary toggle
   * because the click itself is the request.
   */
  async function generateSummaryRpc(body, signal) {
    const state = await ensureState();
    const id = requireId(body.id, 'generateSummary');
    const pending = inFlightSummaries.get(id);
    if (pending !== undefined) await pending.catch(() => {});
    const before = await ensureState();
    const task = findTaskById(before, id);
    if (task.status !== 'done') {
      throw new BoardError('task_not_done', 'A completion summary is available only after the task is done');
    }
    if (llm === null || typeof llm.stream !== 'function' || currentSelection() === null) {
      throw new BoardError('model_unavailable', 'No default model is available for the summary');
    }
    const summary = await runSummary(id, signal, { force: true });
    if (signal?.aborted === true) {
      throw new BoardError('summary_aborted', 'The summary was cancelled');
    }
    const latest = await ensureState();
    const current = findTaskById(latest, id);
    if (summary === null && !isRecord(current.summary)) {
      throw new BoardError('summary_failed', 'The summary could not be generated');
    }
    return { task: publicTask(latest, current, workspaces()) };
  }

  /**
   * Generate the task's short Russian description on demand. Unlike the
   * summary this is not tied to a status transition: the user asks for context
   * while the task is still open, so any task can be described. `force` is the
   * explicit "replace the existing text" signal; without it a task that already
   * has a description is returned untouched and no model call is spent.
   */
  async function generateDescriptionRpc(body, signal) {
    const state = await ensureState();
    const id = requireId(body.id, 'generateDescription');
    if (body.force !== undefined && typeof body.force !== 'boolean') {
      throw new BoardError('invalid_force', 'force must be a boolean');
    }
    const force = body.force === true;
    const task = findTaskById(state, id);
    if (signal?.aborted === true) {
      throw new BoardError('description_aborted', 'The description was cancelled');
    }
    const selection = currentSelection();
    if (selection === null) {
      throw new BoardError('model_unavailable', 'No default model is available for the description');
    }
    if (!force && hasDescription(task)) {
      return { task: publicTask(state, task, workspaces()) };
    }
    const project = projectForTask(state, task);
    const projectPath = typeof project.path === 'string' && project.path !== '' ? project.path : null;
    // PR/CI is optional context. The reader never throws, reads no files and is
    // cached, so a missing `gh` degrades to "no PR evidence" instead of failing
    // the description.
    const openPullRequests = projectPath === null
      ? []
      : await githubService.listPullRequests(projectPath, { signal }).catch(() => []);
    const matched = matchPullRequest(task, openPullRequests);
    const prompt = buildDescriptionPrompt({
      task,
      project,
      pullRequests: matched === null ? [] : [matched],
      language: body.language === 'en' ? 'en' : 'ru',
    });
    let text;
    try {
      text = await collectDescriptionText(llm.stream({
        provider: selection.provider,
        model: selection.model,
        system: prompt.system,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
        maxTokens: DESCRIPTION_MAX_TOKENS,
        temperature: DESCRIPTION_TEMPERATURE,
        purpose: DESCRIPTION_PURPOSE,
        ...(signal === undefined ? {} : { signal }),
      }));
    } catch (error) {
      if (error instanceof BoardError) throw error;
      if (isAbortError(error) || signal?.aborted === true) {
        throw new BoardError('description_aborted', 'The description was cancelled');
      }
      throw new BoardError('description_failed', `The description failed: ${error?.message ?? String(error)}`);
    }
    if (signal?.aborted === true) {
      throw new BoardError('description_aborted', 'The description was cancelled');
    }
    const description = cleanDescriptionText(text);
    if (description === '') {
      throw new BoardError('description_empty', 'The model returned no usable description');
    }
    // The board may have changed while the model ran: a description the user
    // typed (or another generation that landed first) wins unless force asked
    // for a replacement.
    const latest = await ensureState();
    const current = findTaskById(latest, id);
    if (!force && hasDescription(current)) {
      return { task: publicTask(latest, current, workspaces()) };
    }
    const before = latest.revision;
    const saved = updateTask(latest, id, { description }, { now: nowIso() });
    if (latest.revision !== before) await persist(latest);
    return { task: publicTask(latest, saved, workspaces()) };
  }

  /** Replace one task's Definition-of-Done checklist (DESIGN-V3-P1 §P1.1). */
  async function setDodRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'setDod');
    const before = state.revision;
    const task = setDod(state, id, body.items, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { task: publicTask(state, task, workspaces()) };
  }

  function mapSessionState(raw) {
    const queue = raw?.queue;
    const pendingInput = Array.isArray(raw?.pendingInput)
      ? raw.pendingInput.filter(item => typeof item === 'string').slice(0, SESSION_IDS_MAX)
      : [];
    const queueLength = Array.isArray(queue)
      ? queue.length
      : Number.isFinite(queue?.length)
        ? queue.length
        : Number.isFinite(queue) ? queue : 0;
    return {
      running: raw?.running === true,
      pendingInput,
      queue: queueLength,
      blank: false,
    };
  }

  async function sessionsOverviewRpc(body, signal) {
    const rawIds = body.ids;
    if (rawIds !== undefined && !Array.isArray(rawIds)) {
      throw new BoardError('invalid_payload', 'sessionsOverview ids must be an array of strings');
    }
    const ids = [];
    for (const value of Array.isArray(rawIds) ? rawIds : []) {
      if (typeof value !== 'string') continue;
      const id = value.trim();
      if (id === '' || ids.includes(id)) continue;
      ids.push(id);
      if (ids.length >= SESSION_IDS_MAX) break;
    }
    const sessions = {};
    for (const id of ids) sessions[id] = null;
    if (ids.length === 0) return { sessions };
    if (sessionController === null || typeof sessionController.state !== 'function') return { sessions };
    for (let start = 0; start < ids.length; start += SESSION_CALL_CONCURRENCY) {
      const chunk = ids.slice(start, start + SESSION_CALL_CONCURRENCY);
      await Promise.all(chunk.map(async id => {
        try {
          sessions[id] = mapSessionState(await sessionController.state({ sessionId: id }, signal));
        } catch {
          // A cold, closed or unknown session is a per-row null, not a failure.
          sessions[id] = null;
        }
      }));
    }
    return { sessions };
  }

  /** Persist the Tasks page's project/filter selection so a return restores it. */
  async function setUiRpc(body) {
    const state = await ensureState();
    const before = state.revision;
    const ui = setUi(state, body);
    if (state.revision !== before) await persist(state);
    return { ui };
  }

  async function setSettingsRpc(body) {
    const state = await ensureState();
    const unknown = Object.keys(body).filter(key => !SETTINGS_KEYS.includes(key));
    if (unknown.length > 0) {
      throw new BoardError('invalid_settings', `Unsupported settings field(s): ${unknown.join(', ')}`);
    }
    const before = state.revision;
    // `setSettings` owns value validation (booleans, wipLimit range), so the
    // RPC and the tool paths cannot disagree about what a valid setting is.
    const settings = setSettings(state, body);
    if (state.revision !== before) await persist(state);
    return { settings };
  }

  /** Pure board metrics (DESIGN-V3-P1 §P1.4); never persisted. */
  async function metricsRpc() {
    const state = await ensureState();
    return {
      metrics: buildMetrics(state, {
        now: new Date(nowIso()),
        projects: workspaces(),
      }),
    };
  }

  async function syncIssueRpc(body) {
    const state = await ensureState();
    const id = requireId(body.id, 'syncIssue');
    if (body.action !== 'create' && body.action !== 'close' && body.action !== 'reopen') {
      throw new BoardError('invalid_action', 'syncIssue action must be "create", "close" or "reopen"');
    }
    const task = findTaskById(state, id);
    if (body.action === 'create') {
      // A second create request joins the one already running for this task, so
      // a retry click can never race a live create into two issues.
      const running = inFlightIssueCreates.get(id);
      if (running !== undefined) {
        await running.catch(() => {});
        return { task: publicTask(state, findTaskById(state, id), workspaces()) };
      }
      const operation = (async () => {
        // Create only when there is no issue, when an earlier create failed
        // before a number existed, or when a create was interrupted mid-flight
        // (a crash can leave 'creating' behind; a manual retry is the only
        // recovery). A close/reopen failure keeps the number, and a second
        // issue for the same task would be a duplicate.
        const current = findTaskById(state, id);
        if (current.issue !== null) {
          const retryable = current.issue.status === 'creating'
            || (current.issue.status === 'error' && !Number.isInteger(current.issue.number));
          if (!retryable) return;
        }
        const project = projectWithPath(state, current);
        if (project === null) {
          throw new BoardError('project_not_found', `Task project has no GitHub repository path: ${current.projectId}`);
        }
        setTaskIssue(state, id, { status: 'creating' });
        await persist(state);
        let detection;
        try {
          detection = await githubService.detect(project.path);
        } catch {
          detection = null;
        }
        if (detection?.available !== true) {
          setTaskIssue(state, id, { status: 'error', error: GITHUB_UNAVAILABLE });
          await persist(state);
        } else {
          await runIssueCreate(state, id, project);
        }
      })();
      inFlightIssueCreates.set(id, operation);
      try {
        await operation;
      } finally {
        inFlightIssueCreates.delete(id);
      }
      return { task: publicTask(state, findTaskById(state, id), workspaces()) };
    }
    const current = findTaskById(state, id);
    if (current.issue === null || !Number.isInteger(current.issue.number)) {
      throw new BoardError('issue_not_found', `Task ${id} has no GitHub issue`);
    }
    const project = projectWithPath(state, current);
    if (project === null) {
      throw new BoardError('project_not_found', `Task project has no GitHub repository path: ${current.projectId}`);
    }
    if (body.action === 'close' && current.issue.status === 'closed') {
      return { task: publicTask(state, current, workspaces()) };
    }
    if (body.action === 'reopen' && current.issue.status === 'open') {
      return { task: publicTask(state, current, workspaces()) };
    }
    await runIssueStateChange(state, id, body.action === 'close' ? 'closed' : 'open', project);
    return { task: publicTask(state, findTaskById(state, id), workspaces()) };
  }

  /**
   * PR/CI overview for up to 20 tasks (DESIGN-V3-P0 §P0.2). Reads are cached in
   * the GitHub service; a failure is silent (no chip). A failed CI rollup on a
   * matched PR creates one high-priority task, de-duplicated by `sourceRef`
   * across every task including done ones, and never creates a GitHub issue.
   */
  async function prOverviewRpc(body, signal) {
    const state = await ensureState();
    const ids = collectBoundedIds(body.ids, 'prOverview', PR_IDS_MAX);
    const prs = {};
    for (const id of ids) prs[id] = null;
    if (ids.length === 0) return { prs, created: [] };

    const groups = new Map();
    for (const id of ids) {
      const task = findTaskOrNull(state, id);
      if (task === null) continue;
      const project = projectWithPath(state, task);
      if (project === null) continue;
      const group = groups.get(project.id) ?? { project, tasks: [] };
      group.tasks.push(task);
      groups.set(project.id, group);
    }
    if (groups.size === 0) return { prs, created: [] };

    const settings = normalizeSettings(state.settings);
    const created = [];
    const before = state.revision;
    const groupEntries = [...groups.values()];
    // One cached gh call per project; independent projects are fetched together
    // and every read honours the request signal.
    const projectLists = await Promise.all(groupEntries.map(async ({ project }) => {
      try {
        return await githubService.listPullRequests(project.path, { signal });
      } catch {
        return [];
      }
    }));
    for (let groupIndex = 0; groupIndex < groupEntries.length; groupIndex += 1) {
      const { project, tasks } = groupEntries[groupIndex];
      const list = projectLists[groupIndex];
      const open = (Array.isArray(list) ? list : [])
        .filter(pr => isRecord(pr)
          && Number.isInteger(pr.number)
          && String(pr.state ?? 'OPEN').toUpperCase() === 'OPEN');
      // Detection (git remote + cached gh auth) is only needed to name the
      // sourceRef of an auto-created task, so it is deferred until a failure
      // match actually exists.
      let slug = null;
      let slugKnown = false;
      for (const task of tasks) {
        const match = matchPullRequest(task, open);
        if (match === null) continue;
        prs[task.id] = toPrView(match);
        if (match.ci !== 'failure' || settings.autoCiTasks === false) continue;
        if (!slugKnown) {
          slugKnown = true;
          try {
            const detected = await githubService.detect(project.path, { signal });
            slug = detected?.available === true && typeof detected.slug === 'string' && detected.slug !== ''
              ? detected.slug
              : null;
          } catch {
            slug = null;
          }
        }
        if (slug === null) continue;
        const sourceRef = `${CI_SOURCE_REF_PREFIX}${slug}#${match.number}`;
        if (state.tasks.some(candidate => candidate.sourceRef === sourceRef)) continue;
        const ciTask = createTask(state, {
          title: ciTaskTitle(match),
          notes: ciTaskNotes(match),
          priority: 'high',
          source: 'ci',
          sourceRef,
          projectId: project.id,
          projectTitle: project.title,
        }, { now: nowIso() });
        created.push(ciTask.id);
      }
    }
    if (state.revision !== before) await persist(state);
    return { prs, created };
  }

  // Stable readiness codes in the order the panel explains them: what the task
  // still owes, then why the PR side cannot be checked, then a red rollup.
  const MERGE_REASON_ORDER = [
    'not_done',
    'test_required',
    'dod_incomplete',
    'verdict_required',
    'guard_required',
    // P4.2: the group's joint state is explained before the task's own PR side,
    // because the person must fix the peer (or the merge order) first.
    'group_not_ready',
    'no_project_path',
    'no_github',
    'no_pr',
    'ci_not_green',
  ];

  /** Bounded PR view for the readiness reply; no state and no extra fields. */
  function toReadinessPr(pr) {
    const view = toPrView(pr);
    return {
      number: view.number,
      title: clampText(String(view.title ?? ''), 300),
      url: clampText(String(view.url ?? ''), 500),
      ci: view.ci,
    };
  }

  /**
   * The base merge readiness of one task (DESIGN-V3-P3 §P3.3): every done gate
   * plus the matched open PR and its CI rollup. Read-only; a missing project,
   * GitHub, or PR becomes an ordered reason instead of an error.
   */
  async function computeReadiness(state, task, settings, signal) {
    const lane = LANES.includes(task.lane) ? task.lane : DEFAULT_LANE;
    const workflow = WORKFLOWS.includes(task.workflow) ? task.workflow : DEFAULT_WORKFLOW;
    const routine = (lane === 'general' || lane === 'docs')
      && (workflow === 'quick' || workflow === 'standard');
    const reasons = [];
    if (task.status !== 'done') reasons.push('not_done');
    if (!(isRecord(task.lastTest) && task.lastTest.result === 'pass')) reasons.push('test_required');
    const dod = Array.isArray(task.dod) ? task.dod : [];
    if (dod.some(item => !isRecord(item) || item.done !== true)) reasons.push('dod_incomplete');
    if (settings.verdictGate && !(isRecord(task.verdict) && task.verdict.result === 'pass')) {
      reasons.push('verdict_required');
    }
    if (settings.guardGate && !(isRecord(task.guard) && task.guard.result === 'pass')) {
      reasons.push('guard_required');
    }
    let pr = null;
    const project = projectWithPath(state, task);
    if (project === null) {
      reasons.push('no_project_path');
    } else {
      let available = false;
      try {
        const detected = await githubService.detect(project.path, { signal });
        available = detected?.available === true;
      } catch {
        available = false;
      }
      if (!available) {
        reasons.push('no_github');
      } else {
        let list = [];
        try {
          list = await githubService.listPullRequests(project.path, { signal });
        } catch {
          // A read failure reads as "no open PR"; the panel shows the code
          // instead of a GitHub error the user cannot act on.
          list = [];
        }
        const open = (Array.isArray(list) ? list : [])
          .filter(candidate => isRecord(candidate)
            && Number.isInteger(candidate.number)
            && String(candidate.state ?? 'OPEN').toUpperCase() === 'OPEN');
        const match = matchPullRequest(task, open);
        if (match === null) {
          reasons.push('no_pr');
        } else {
          pr = toReadinessPr(match);
          if (pr.ci !== 'success') reasons.push('ci_not_green');
        }
      }
    }
    reasons.sort((left, right) => MERGE_REASON_ORDER.indexOf(left) - MERGE_REASON_ORDER.indexOf(right));
    return { ready: reasons.length === 0, routine, lane, workflow, reasons, pr };
  }

  /**
   * Read-only merge readiness (DESIGN-V3-P3 §P3.3, DESIGN-V3-P4 §P4.2). Computes
   * the task's own readiness, then for a grouped task the same base readiness of
   * every task in the same project and group, in creation order. The group's
   * first unready member blocks the merge with `group_not_ready`; the answer is
   * advisory and never writes, merges, or recurses into another group.
   */
  async function mergeReadinessRpc(body, signal) {
    const state = await ensureState();
    const id = requireId(body.id, 'mergeReadiness');
    const task = findTaskById(state, id);
    const settings = normalizeSettings(state.settings);
    const base = await computeReadiness(state, task, settings, signal);
    const groupName = taskMergeGroup(task);
    // A task without a group keeps the pre-P4.2 reply plus an explicit null: the
    // Tasks page reads `group` directly and treats null as "no group".
    if (groupName === null) return { ...base, group: null };
    const members = state.tasks
      .filter(candidate => candidate.projectId === task.projectId
        && taskMergeGroup(candidate) === groupName)
      .sort(compareGroupOrder);
    const groupTasks = [];
    for (const member of members) {
      // Sequential on purpose: the request signal must be able to cancel the
      // next GitHub read, and an explicit group is small by construction.
      const memberReadiness = member.id === task.id
        ? base
        : await computeReadiness(state, member, settings, signal);
      groupTasks.push({
        id: member.id,
        title: clampText(String(member.title ?? ''), MAX_TASK_TITLE),
        status: member.status,
        ready: memberReadiness.ready,
        reasons: memberReadiness.reasons,
      });
    }
    const groupReady = groupTasks.every(member => member.ready);
    const reasons = groupReady ? [...base.reasons] : [...base.reasons, 'group_not_ready'];
    reasons.sort((left, right) => MERGE_REASON_ORDER.indexOf(left) - MERGE_REASON_ORDER.indexOf(right));
    return {
      ...base,
      ready: base.ready && groupReady,
      reasons,
      group: { name: groupName, ready: groupReady, tasks: groupTasks },
    };
  }

  /**
   * Two-way GitHub reconciliation on the same 12 s poll:
   *
   * - Issue state (DESIGN-V3-P0 §P0.3): GitHub is authoritative for the issue
   *   state, so a closed issue forces the task done (with the documented
   *   override reason); with a record gate on, the force is still refused while
   *   the card has no recorded review, and the batch logs it. A reopened issue
   *   moves a done task back to doing. The stored `issue.status` is left alone,
   *   and failures skip a task silently. Never creates or closes an issue here.
   * - Merged dependency-bump PR cards: an auto-created `source: 'ci'` card
   *   whose PR is MERGED into `main` and is a bot/dependency bump closes once
   *   its merge commit is an ancestor of origin/main, linking that commit. A
   *   human's red-CI card is left alone; failures skip silently.
   */
  async function syncIssuesRpc(signal) {
    const state = await ensureState();
    const eligible = [];
    const prCandidates = [];
    for (const task of state.tasks) {
      if (isRecord(task.issue)
        && (task.issue.status === 'open' || task.issue.status === 'closed')
        && Number.isInteger(task.issue.number) && task.issue.number > 0
        && eligible.length < ISSUE_SYNC_LIMIT) {
        const project = projectWithPath(state, task);
        if (project !== null) {
          eligible.push({ id: task.id, projectPath: project.path, number: task.issue.number });
        }
      }
      if (task.status === 'done' || task.source !== 'ci') continue;
      const pullNumber = parsePrSourceRef(task.sourceRef);
      if (pullNumber === null || prCandidates.length >= PR_SYNC_LIMIT) continue;
      const project = projectWithPath(state, task);
      if (project === null) continue;
      prCandidates.push({ id: task.id, projectPath: project.path, number: pullNumber });
    }
    if (eligible.length === 0 && prCandidates.length === 0) return { changed: false };

    const before = state.revision;
    const summarized = [];
    for (let start = 0; start < eligible.length; start += ISSUE_SYNC_CONCURRENCY) {
      const chunk = eligible.slice(start, start + ISSUE_SYNC_CONCURRENCY);
      const observed = await Promise.all(chunk.map(async entry => {
        try {
          const info = await githubService.getIssueState({
            projectPath: entry.projectPath,
            number: entry.number,
          }, { signal });
          const issueState = info?.state === 'CLOSED' ? 'CLOSED' : info?.state === 'OPEN' ? 'OPEN' : null;
          return issueState === null ? null : { id: entry.id, state: issueState };
        } catch {
          // An unreadable issue (no gh, no auth, closed repo) skips this task.
          return null;
        }
      }));
      for (const result of observed) {
        if (result === null) continue;
        // The task may have been edited or deleted while gh was running.
        const current = findTaskOrNull(state, result.id);
        if (current === null) continue;
        // A reconciliation that cannot be applied (a done task whose reopen is
        // refused by the WIP limit) skips this task instead of failing the batch.
        try {
          if (result.state === 'CLOSED' && current.status !== 'done') {
            applyStatusChange(state, current, 'done', {
              force: true,
              reason: DONE_CLOSED_ON_GITHUB_REASON,
              now: nowIso(),
            });
            summarized.push(result.id);
          } else if (result.state === 'OPEN' && current.status === 'done') {
            applyStatusChange(state, current, 'doing', { now: nowIso() });
          }
        } catch (error) {
          log(`task-board: cannot reconcile task ${result.id} with GitHub: ${error?.message ?? String(error)}`);
        }
      }
    }
    for (let start = 0; start < prCandidates.length; start += ISSUE_SYNC_CONCURRENCY) {
      const chunk = prCandidates.slice(start, start + ISSUE_SYNC_CONCURRENCY);
      const observed = await Promise.all(chunk.map(async entry => {
        try {
          const info = await githubService.getPullRequestState({
            projectPath: entry.projectPath,
            number: entry.number,
          }, { signal });
          return { id: entry.id, projectPath: entry.projectPath, number: entry.number, info };
        } catch {
          // An unreadable PR (no gh, no auth, gone repo) skips this task.
          return null;
        }
      }));
      for (const result of observed) {
        if (result === null) continue;
        const current = findTaskOrNull(state, result.id);
        if (current === null || current.status === 'done') continue;
        const info = result.info;
        if (!isDependencyBumpPullRequest(info)) continue;
        if (info.state !== 'MERGED' || info.mergedAt === null || info.baseRefName !== 'main') continue;
        if (!MERGE_COMMIT_PATTERN.test(info.mergeCommit)) continue;
        let reachability;
        try {
          reachability = await readCommitReachability(result.projectPath, [info.mergeCommit], { signal });
        } catch {
          continue;
        }
        if (!reachability.reachable.includes(info.mergeCommit)) continue;
        try {
          closeTaskForMergedPullRequest(state, current, {
            commit: info.mergeCommit,
            reason: `${DONE_PR_MERGED_REASON}: PR #${result.number}`,
            now: nowIso(),
          });
        } catch (error) {
          log(`task-board: cannot close merged PR task ${result.id}: ${error?.message ?? String(error)}`);
        }
      }
    }
    const changed = state.revision !== before;
    if (changed) await persist(state);
    // Queue after the batch write: the background job reads the same state
    // object, and the reply must not wait for a model call.
    for (const id of summarized) queueSummary(id);
    return { changed };
  }

  /**
   * The automated weekly PM digest (DESIGN-V3-P1 §P1.5). One code path serves
   * the hourly timer, the manual `runDigest` RPC and the tests:
   *
   * - the stored `weeklyDigest` toggle turns the automatic path off; a manual
   *   run still works because the user asked for it explicitly;
   * - the first activation only stamps `lastDigestAt` and never spends a model
   *   call, so installing the plugin does not fire a review immediately;
   * - a run becomes due after seven days; a failure leaves the stamp untouched
   *   so the next hourly check retries;
   * - one in-flight guard: a concurrent request joins the running digest
   *   instead of spending a second model call.
   */
  function digestNowDate() {
    const date = new Date(nowIso());
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }

  function digestStampMs(value) {
    if (typeof value !== 'string' || value.trim() === '') return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }

  function stampDigest(state) {
    state.lastDigestAt = toIso(clock());
    state.revision += 1;
  }

  async function digestJob(manual) {
    const state = await ensureState();
    const settings = normalizeSettings(state.settings);
    if (!manual && settings.weeklyDigest === false) return { ran: false, reason: 'disabled' };
    const last = digestStampMs(state.lastDigestAt);
    if (!manual && last === null) {
      stampDigest(state);
      await persist(state);
      return { ran: false, reason: 'first_activation' };
    }
    if (!manual && digestNowDate().getTime() - last < DIGEST_PERIOD_MS) {
      return { ran: false, reason: 'not_due' };
    }
    if (digestInFlight !== null) {
      return { ran: true, analysis: await digestInFlight, joined: true };
    }
    const run = (async () => {
      // `save: false` lets the analysis and the digest stamp land in ONE write,
      // so a crash cannot persist a digest whose clock was never advanced.
      const result = await runAnalysis({
        project: null,
        locale: DIGEST_LOCALE,
        focus: '',
        mode: 'pm',
        digest: true,
        save: false,
      });
      stampDigest(state);
      await persist(state);
      return result.analysis;
    })().finally(() => {
      if (digestInFlight === run) digestInFlight = null;
    });
    digestInFlight = run;
    return { ran: true, analysis: await run };
  }

  /** Timer seam: never rejects; a failed digest is logged and retried later. */
  async function maybeRunDigest() {
    try {
      return await digestJob(false);
    } catch (error) {
      log(`task-board: weekly digest failed: ${error?.message ?? String(error)}`);
      return { ran: false, reason: 'failed' };
    }
  }

  /** Manual "run it now": ignores the seven-day window and the toggle. */
  async function runDigestRpc() {
    const result = await digestJob(true);
    return { analysis: result.analysis };
  }

  function requestAnalysis({ project, locale, focus, mode, signal }) {
    const key = `${mode}:${project === null ? 'all' : project.id}`;
    const running = inFlightAnalyses.get(key);
    if (running !== undefined) return running;
    const run = runAnalysis({ project, locale, focus, mode, signal }).finally(() => {
      if (inFlightAnalyses.get(key) === run) inFlightAnalyses.delete(key);
    });
    inFlightAnalyses.set(key, run);
    return run;
  }

  async function streamAnalysis(prompt, selection, signal) {
    if (signal?.aborted === true) {
      throw new BoardError('analysis_aborted', 'The AI review was cancelled');
    }
    let text = '';
    try {
      const chunks = llm.stream({
        provider: selection.provider,
        model: selection.model,
        // The user's chat effort may be `max`; a background audit should not spend the whole
        // output budget on reasoning, so leave the adapter default (DESIGN.md §3.5).
        system: prompt.system,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
        maxTokens: MODEL_MAX_TOKENS,
        temperature: MODEL_TEMPERATURE,
        purpose: ANALYSIS_PURPOSE,
        ...(signal === undefined ? {} : { signal }),
      });
      for await (const chunk of chunks) {
        if (chunk?.type === 'text-delta') {
          if (typeof chunk.text === 'string') text += chunk.text;
          continue;
        }
        if (chunk?.type !== 'finish') continue;
        const reason = chunk.reason ?? {};
        if (reason.kind === 'error') {
          throw new BoardError('analysis_failed', `The AI review failed: ${reason.failure?.message ?? 'model error'}`);
        }
        if (reason.kind === 'aborted') {
          throw new BoardError('analysis_aborted', 'The AI review was cancelled');
        }
      }
    } catch (error) {
      if (error instanceof BoardError) throw error;
      if (isAbortError(error) || signal?.aborted === true) {
        throw new BoardError('analysis_aborted', 'The AI review was cancelled');
      }
      throw new BoardError('analysis_failed', `The AI review failed: ${error?.message ?? String(error)}`);
    }
    if (signal?.aborted === true) {
      throw new BoardError('analysis_aborted', 'The AI review was cancelled');
    }
    return text;
  }

  /**
   * Deterministic release gate: every done card in scope must name the commit
   * that landed on origin/main. A missing commit, an unmerged one, or a
   * repository that cannot be read blocks the release review; the model gets the
   * facts but never owns this check.
   */
  async function computeReleaseCommitGate(state, scoped, signal) {
    const done = scoped.filter(task => task.status === 'done');
    const blocked = [];
    let checked = 0;
    const byPath = new Map();
    for (const task of done) {
      const commit = typeof task.commit === 'string' && task.commit !== '' ? task.commit : null;
      if (commit === null) {
        blocked.push({ id: task.id, title: task.title, commit: null, code: 'commit_missing' });
        continue;
      }
      const project = projectWithPath(state, task);
      if (project === null) {
        checked += 1;
        blocked.push({ id: task.id, title: task.title, commit, code: 'commit_unverified' });
        continue;
      }
      if (!byPath.has(project.path)) byPath.set(project.path, []);
      byPath.get(project.path).push(task);
    }
    for (const [path, tasks] of byPath) {
      let result;
      if (signal?.aborted === true) {
        result = { originMain: false, reachable: [], notOnMain: [], unknown: tasks.map(task => task.commit) };
      } else {
        try {
          result = await readCommitReachability(path, tasks.map(task => task.commit), { signal });
        } catch {
          result = { originMain: false, reachable: [], notOnMain: [], unknown: tasks.map(task => task.commit) };
        }
      }
      const reachable = new Set(result.reachable);
      const notOnMain = new Set(result.notOnMain);
      for (const task of tasks) {
        checked += 1;
        if (reachable.has(task.commit)) continue;
        blocked.push({
          id: task.id,
          title: task.title,
          commit: task.commit,
          code: notOnMain.has(task.commit) ? 'commit_not_on_main' : 'commit_unverified',
        });
      }
    }
    return { blocked, checked, total: done.length };
  }

  async function runAnalysis({ project, locale, focus, mode, signal, digest = false, save = true }) {
    const selection = currentSelection();
    if (selection === null) {
      throw new BoardError('model_unavailable', 'No default model is available for the AI review');
    }
    const state = await ensureState();
    const list = workspaces();
    const projectId = project === null ? null : project.id;
    const projectTitle = project === null
      ? null
      : project.id === INBOX_ID ? INBOX_TITLE : resolveProjectTitle(state, list, project.id);
    const projectPath = project?.path ?? null;
    if (signal?.aborted === true) {
      throw new BoardError('analysis_aborted', 'The AI review was cancelled');
    }
    const scoped = projectId === null ? state.tasks : state.tasks.filter(task => task.projectId === projectId);
    // Prompt caps are presentation, not the board: the post-filter compares
    // against every scoped task and every retained suggestion item. Suggestions
    // from another project must not hide this project's work; a global
    // (projectId null) analysis is relevant everywhere.
    const relevantAnalyses = state.analyses.filter(analysis => (
      projectId === null || analysis.projectId === null || analysis.projectId === projectId
    ));
    const doneTasks = scoped.filter(task => task.status === 'done');
    const commitGate = mode === 'release' ? await computeReleaseCommitGate(state, scoped, signal) : null;
    if (signal?.aborted === true) {
      throw new BoardError('analysis_aborted', 'The AI review was cancelled');
    }
    // A completed task is the strongest duplicate signal: match its title and
    // the recorded completion note, then report those separately from ordinary
    // open-task/backlog duplicates so the card can say "already done".
    const doneCandidates = doneTasks.flatMap(task => (
      task.summary !== null
        && typeof task.summary === 'object'
        && typeof task.summary.what === 'string'
        && task.summary.what !== ''
        ? [task.title, task.summary.what]
        : [task.title]
    ));
    const otherCandidates = [
      ...scoped.filter(task => task.status !== 'done').map(task => task.title),
      ...relevantAnalyses.flatMap(analysis => analysis.items.map(item => item.title)),
    ];
    // The prompt gets the newest suggestions first, from analyses of any status.
    const previousSuggestions = [];
    for (const analysis of relevantAnalyses) {
      if (previousSuggestions.length >= MAX_PROMPT_SUGGESTIONS) break;
      for (const item of analysis.items) {
        if (previousSuggestions.length >= MAX_PROMPT_SUGGESTIONS) break;
        previousSuggestions.push(item.title);
      }
    }
    // Outline, Git history and GitHub PRs are independent bounded reads; run
    // them together so one slow repository command does not add a round trip.
    const [outline, gitActivity, pullRequests] = await Promise.all([
      projectPath === null ? '' : readProjectOutline(projectPath),
      projectPath === null ? '' : readGitActivity(projectPath, { signal }),
      projectPath === null ? [] : githubService.listPullRequests(projectPath, { signal }).catch(() => []),
    ]);
    const health = scopedHealth(scoped, normalizeSettings(state.settings), nowIso().slice(0, 10));
    const prompt = buildAnalysisPrompt({
      projectTitle,
      projectPath,
      locale,
      focus,
      mode,
      // Pass the complete lists: buildAnalysisPrompt owns the prompt caps and
      // reports "showing N of TOTAL" from them, so pre-slicing here would make
      // the model believe a truncated list is complete.
      tasks: scoped.filter(task => task.status !== 'done').sort(compareListOrder),
      doneTasks: scoped.filter(task => task.status === 'done').sort(compareDoneFirst),
      commitGate,
      previousSuggestions,
      outline,
      gitActivity,
      health,
      pullRequests,
    });
    let text = await streamAnalysis(prompt, selection, signal);
    if (signal?.aborted === true) {
      throw new BoardError('analysis_aborted', 'The AI review was cancelled');
    }
    // A hard review can spend the whole output budget on reasoning and return
    // an empty text stream; one fresh attempt recovers that case without
    // turning a transient provider hiccup into a visible analysis failure.
    if (text.trim() === '') {
      text = await streamAnalysis(prompt, selection, signal);
      if (signal?.aborted === true) {
        throw new BoardError('analysis_aborted', 'The AI review was cancelled');
      }
    }
    if (text.trim() === '') {
      throw new BoardError('analysis_empty', 'The AI review returned no usable text');
    }
    const parsed = parseAnalysis(text);
    const items = [];
    const keptTitles = [];
    let filtered = 0;
    let filteredDone = 0;
    for (const item of parsed.items) {
      const matchesDone = doneCandidates.some(candidate => candidate === item.title
        || isSimilarSuggestion(candidate, item.title));
      const matchesOther = otherCandidates.some(candidate => candidate === item.title
          || isSimilarSuggestion(candidate, item.title))
        || keptTitles.some(candidate => candidate === item.title
          || isSimilarSuggestion(candidate, item.title));
      if (matchesDone || matchesOther) {
        filtered += 1;
        if (matchesDone) filteredDone += 1;
        continue;
      }
      items.push(item);
      keptTitles.push(item.title);
    }
    // The review may still run (its verdict and summary are useful), but new
    // suggestions stop at the active backlog limit so unfinished work is not
    // buried under a fresh review every time.
    const activeBacklog = buildBacklog(state).filter(row => (
      (projectId === null || row.projectId === projectId)
      && (row.status === 'idea' || row.status === 'on_board')
    ));
    const backlogLimit = normalizeSettings(state.settings).aiBacklogLimit;
    const remaining = Math.max(0, backlogLimit - activeBacklog.length);
    const capacityBlocked = Math.max(0, items.length - remaining);
    const acceptedItems = items.slice(0, remaining);
    // The commit gate is applied after de-duplication/capacity so a blocker can
    // never be filtered as a duplicate or squeezed out by a full backlog.
    const reviewed = mode === 'release'
      ? applyReleaseCommitGate({ summary: parsed.summary, verdict: parsed.verdict, items: acceptedItems }, commitGate)
      : { summary: parsed.summary, verdict: parsed.verdict, items: acceptedItems };
    const analysis = addAnalysis(state, {
      projectId,
      projectTitle,
      model: `${selection.provider}/${selection.model}`,
      summary: reviewed.summary,
      parsed: parsed.parsed,
      mode,
      verdict: reviewed.verdict,
      digest,
      filtered,
      filteredDone,
      capacityBlocked,
      backlogLimit,
      items: reviewed.items,
      releaseBlockers: reviewed.releaseBlockers ?? [],
    }, { now: nowIso() });
    if (save) await persist(state);
    return { analysis };
  }

  async function analyzeRpc(body, signal) {
    const state = await ensureState();
    const project = resolveAnalyzeProject(state, body.projectId);
    if (body.locale !== undefined && typeof body.locale !== 'string') {
      throw new BoardError('invalid_payload', 'locale must be a string when provided');
    }
    if (body.focus !== undefined && typeof body.focus !== 'string') {
      throw new BoardError('invalid_payload', 'focus must be a string when provided');
    }
    const mode = analysisMode(body.mode);
    return requestAnalysis({
      project,
      locale: normalizeLocale(body.locale),
      focus: typeof body.focus === 'string' ? clampText(body.focus.trim(), MAX_FOCUS) : '',
      mode,
      signal,
    });
  }

  async function resolveSuggestionRpc(body) {
    const state = await ensureState();
    const analysisId = requireId(body.analysisId, 'resolveSuggestion');
    const itemId = requireId(body.itemId, 'resolveSuggestion');
    if (typeof body.action !== 'string') {
      throw new BoardError('invalid_action', 'action must be "accept" or "dismiss"');
    }
    const before = state.revision;
    const result = resolveSuggestion(state, analysisId, itemId, body.action, { now: nowIso() });
    if (state.revision !== before) {
      await persist(state);
      if (result.task !== undefined) queueAutoIssue(result.task.id);
    }
    const value = { analysis: result.analysis };
    if (result.task !== undefined) value.task = publicTask(state, result.task, workspaces());
    return value;
  }

  async function listTool(args) {
    const state = await ensureState();
    const project = resolveToolProject(state, args.project);
    const limit = normalizeLimit(args.limit);
    const scoped = project === null ? state.tasks : state.tasks.filter(task => task.projectId === project.id);
    const ordered = [...scoped].sort(compareListOrder);
    const visible = ordered.slice(0, limit);
    const list = workspaces();
    return {
      action: 'list',
      project: project === null ? null : { id: project.id, title: project.title },
      counts: countTasks(scoped),
      limit,
      truncated: ordered.length > visible.length,
      tasks: visible.map(task => publicTask(state, task, list)),
    };
  }

  async function createTool(args) {
    const state = await ensureState();
    const project = resolveToolProject(state, args.project, { defaultToInbox: true });
    const task = createTask(state, {
      title: args.title,
      notes: args.notes,
      description: args.description,
      plan: args.plan,
      priority: args.priority,
      status: args.status,
      dueAt: args.dueAt,
      workflow: args.workflow,
      lane: args.lane,
      mergeGroup: args.mergeGroup,
      source: 'agent',
      projectId: project.id,
      projectTitle: project.title,
      projectPath: project.path ?? null,
    }, { now: nowIso() });
    await persist(state);
    queueAutoIssue(task.id);
    if (task.status === 'done') queueSummary(task.id);
    return { action: 'create', task: publicTask(state, task, workspaces()) };
  }

  async function recordPlanTool(args) {
    const state = await ensureState();
    const id = requireId(args.id, 'record_plan');
    if (typeof args.plan !== 'string') {
      throw new BoardError('invalid_plan', 'record_plan requires a plan string');
    }
    const patch = { plan: args.plan };
    if (Object.hasOwn(args, 'approved')) {
      if (typeof args.approved !== 'boolean') {
        throw new BoardError('invalid_plan_approval', 'approved must be a boolean');
      }
      patch.planApproved = args.approved;
    }
    const task = await applyTaskUpdate(state, id, patch);
    return { action: 'record_plan', task: publicTask(state, task, workspaces()) };
  }

  async function getTaskTool(args) {
    const state = await ensureState();
    const id = requireId(args.id, 'get_task');
    const task = findTaskById(state, id);
    return { action: 'get_task', task: publicTask(state, task, workspaces()) };
  }

  async function updateTool(args) {
    const state = await ensureState();
    const id = requireId(args.id, 'update');
    const patch = {};
    for (const key of PATCH_KEYS) {
      if (Object.hasOwn(args, key) && args[key] !== undefined) patch[key] = args[key];
    }
    if (Object.keys(patch).length === 0) {
      throw new BoardError('invalid_arguments', 'update needs at least one of title, notes, description, plan, status, priority, dueAt, workflow, lane, mergeGroup, commit');
    }
    const current = findTaskById(state, id);
    const doneTransition = patch.status === 'done' && current.status !== 'done';
    const task = await applyTaskUpdate(state, id, patch, statusOverride(args, doneTransition));
    return { action: 'update', task: publicTask(state, task, workspaces()) };
  }

  async function deleteTool(args) {
    const state = await ensureState();
    const id = requireId(args.id, 'delete');
    const task = findTaskById(state, id);
    // Same path as the RPC so a tracked issue is closed for tool deletes too.
    await deleteTaskRpc({ id });
    return { action: 'delete', id, deleted: true, title: task.title };
  }

  async function analyzeTool(args, exec) {
    const state = await ensureState();
    const project = resolveToolProject(state, args.project);
    if (args.focus !== undefined && typeof args.focus !== 'string') {
      throw new BoardError('invalid_arguments', 'focus must be a string');
    }
    const mode = analysisMode(args.mode, 'invalid_arguments');
    const result = await requestAnalysis({
      project,
      locale: 'en',
      focus: typeof args.focus === 'string' ? clampText(args.focus.trim(), MAX_FOCUS) : '',
      mode,
      // The tool declares timeoutMs, so the executor's cancellation signal is
      // forwarded to the model call it budgets.
      signal: exec?.signal,
    });
    return { action: 'analyze', analysis: result.analysis };
  }

  async function linkSessionTool(args, exec) {
    const state = await ensureState();
    const id = requireId(args.id, 'link_session');
    const sessionId = execAgentId(exec);
    if (sessionId === null) {
      throw new BoardError('no_agent_session', 'link_session needs the id of the chat session it runs in');
    }
    const before = state.revision;
    const task = linkTaskSession(state, id, sessionId, { now: nowIso() });
    if (state.revision !== before) {
      await persist(state);
      // A chat that was already running has a live agent that predates this
      // link; the plugin can attach the per-agent prompt section now.
      notifySessionLinked(sessionId);
    }
    return { action: 'link_session', task: publicTask(state, task, workspaces()) };
  }

  async function startChatTool(args) {
    const result = await startSessionRpc({ id: requireId(args.id, 'start_chat') });
    return { action: 'start_chat', ...result };
  }

  /** Reuse a warmed session for a task; same host path as the Tasks page picker. */
  async function continueChatTool(args) {
    const result = await continueSessionRpc({ id: args.id, sessionId: args.sessionId });
    return { action: 'continue_chat', ...result };
  }

  async function cancelChatTool(args) {
    const sessionId = typeof args.sessionId === 'string' ? args.sessionId.trim() : '';
    if (sessionId === '') throw new BoardError('invalid_session_id', 'sessionId is required');
    if (sessionController === null || typeof sessionController.cancel !== 'function') {
      throw new BoardError('chat_unavailable', 'Chat sessions are not available in this profile');
    }
    sessionController.cancel({ sessionId });
    return { action: 'cancel_chat', sessionId, cancelled: true };
  }

  async function recordTestTool(args, exec) {
    const state = await ensureState();
    const id = requireId(args.id, 'record_test');
    const sessionId = execAgentId(exec);
    const before = state.revision;
    const task = findTaskById(state, id);
    // Validate and record first: a rejected result must not leave an unpersisted
    // session link behind in memory. The link is the convenience exception to
    // the explicit link_session rule for chats started outside the Tasks page.
    const needsLink = sessionId !== null && (typeof task.sessionId !== 'string' || task.sessionId === '');
    const recorded = recordTaskTest(state, id, {
      result: args.result,
      kind: args.kind,
      note: args.note,
    }, { now: nowIso() });
    let linked = false;
    if (needsLink) {
      // The convenience link must not turn a recorded verification into an
      // error: a full WIP board refuses the todo→doing promotion, but the test
      // result the caller recorded is still valid and is persisted below.
      try {
        const linkBefore = state.revision;
        linkTaskSession(state, id, sessionId, { now: nowIso() });
        linked = state.revision !== linkBefore;
      } catch (error) {
        log(`task-board: record_test could not link the chat session: ${error?.message ?? String(error)}`);
      }
    }
    if (state.revision !== before) await persist(state);
    if (linked) notifySessionLinked(sessionId);
    return { action: 'record_test', task: publicTask(state, recorded, workspaces()) };
  }

  /**
   * Record a verdict through the agent tool. `by` is deliberately not a tool
   * parameter: the reviewer identity is the default "verifier", and the RPC is
   * the only path that can name someone else.
   */
  async function recordVerdictTool(args) {
    const result = await recordVerdictRpc({
      id: args.id,
      result: args.result,
      note: args.note,
      sha: args.sha,
    });
    return { action: 'record_verdict', task: result.task };
  }

  /**
   * Record the lane guard through the agent tool. `by` is deliberately not a
   * tool parameter: the default "guard" names the agent path, and the RPC is
   * the only way a caller can attribute the record to another identity.
   */
  async function recordGuardTool(args) {
    const result = await recordGuardRpc({
      id: args.id,
      result: args.result,
      checks: args.checks,
      note: args.note,
    });
    return { action: 'record_guard', task: result.task };
  }

  /** Replace a task's Definition-of-Done checklist through the agent tool. */
  async function setDodTool(args) {
    const state = await ensureState();
    const id = requireId(args.id, 'set_dod');
    const before = state.revision;
    const task = setDod(state, id, args.items, { now: nowIso() });
    if (state.revision !== before) await persist(state);
    return { action: 'set_dod', task: publicTask(state, task, workspaces()) };
  }

  /** Record the optional completion note through the agent tool. */
  async function mergeReadinessTool(args, exec) {
    const result = await mergeReadinessRpc(
      { id: requireId(args.id, 'merge_readiness') },
      exec?.signal,
    );
    return { action: 'merge_readiness', ...result };
  }

  async function generateSummaryTool(args) {
    const result = await generateSummaryRpc({ id: requireId(args.id, 'generate_summary') });
    return { action: 'generate_summary', task: result.task };
  }

  /** Write the task's short Russian description through the agent tool. */
  async function generateDescriptionTool(args) {
    const result = await generateDescriptionRpc({
      id: requireId(args.id, 'generate_description'),
      force: args.force,
    });
    return { action: 'generate_description', task: result.task };
  }

  async function recordSummaryTool(args) {
    const result = await recordSummaryRpc({
      id: args.id,
      what: args.what,
      why: args.why,
      touched: args.touched,
      verify: args.verify,
      risks: args.risks,
      screenshot: args.screenshot,
    });
    return { action: 'record_summary', task: result.task };
  }

  /** Append one compact decision/next-action note through the agent tool. */
  async function appendWorkLogTool(args) {
    const result = await appendWorkLogRpc({ id: args.id, text: args.text, by: args.by });
    return { action: 'append_work_log', task: result.task };
  }

  async function runTool(args, execOrSignal) {
    if (!isRecord(args)) {
      throw new BoardError('invalid_arguments', 'task_board arguments must be an object');
    }
    const exec = normalizeExec(execOrSignal);
    switch (args.action) {
      case 'list': return listTool(args);
      case 'create': return createTool(args);
      case 'update': return updateTool(args);
      case 'delete': return deleteTool(args);
      case 'analyze': return analyzeTool(args, exec);
      case 'link_session': return linkSessionTool(args, exec);
      case 'start_chat': return startChatTool(args);
      case 'continue_chat': return continueChatTool(args);
      case 'cancel_chat': return cancelChatTool(args);
      case 'record_test': return recordTestTool(args, exec);
      case 'record_verdict': return recordVerdictTool(args);
      case 'record_guard': return recordGuardTool(args);
      case 'record_summary': return recordSummaryTool(args);
      case 'record_plan': return recordPlanTool(args);
      case 'get_task': return getTaskTool(args);
      case 'append_work_log': return appendWorkLogTool(args);
      case 'generate_summary': return generateSummaryTool(args);
      case 'generate_description': return generateDescriptionTool(args);
      case 'merge_readiness': return mergeReadinessTool(args, exec);
      case 'set_dod': return setDodTool(args);
      default:
        throw new BoardError('invalid_action', `Unknown task_board action: ${String(args.action)}; use list, create, update, delete, analyze, link_session, record_test, record_verdict, record_guard, record_summary, record_plan, get_task, append_work_log, generate_description, set_dod, start_chat, continue_chat or cancel_chat`);
    }
  }

  async function handleRpc(endpoint, payload, signal) {
    const body = payload ?? {};
    if (!isRecord(body)) {
      throw new BoardError('invalid_payload', 'Request payload must be a JSON object');
    }
    switch (endpoint) {
      case 'snapshot': return snapshot();
      case 'setUi': return setUiRpc(body);
      case 'createTask': return createTaskRpc(body);
      case 'updateTask': return updateTaskRpc(body);
      case 'deleteTask': return deleteTaskRpc(body);
      case 'analyze': return analyzeRpc(body, signal);
      case 'resolveSuggestion': return resolveSuggestionRpc(body);
      case 'taskBrief': return taskBriefRpc(body);
      case 'linkSession': return linkSessionRpc(body);
      case 'startSession': return startSessionRpc(body);
      case 'startAnalysisSession': return startAnalysisSessionRpc(body);
      case 'planTask': return planTaskRpc(body);
      case 'continueSession': return continueSessionRpc(body, signal);
      case 'recordTest': return recordTestRpc(body);
      case 'recordVerdict': return recordVerdictRpc(body);
      case 'recordGuard': return recordGuardRpc(body);
      case 'recordSummary': return recordSummaryRpc(body);
      case 'appendWorkLog': return appendWorkLogRpc(body);
      case 'generateSummary': return generateSummaryRpc(body, signal);
      case 'generateDescription': return generateDescriptionRpc(body, signal);
      case 'setDod': return setDodRpc(body);
      case 'sessionsOverview': return sessionsOverviewRpc(body, signal);
      case 'sessionsList': return sessionsListRpc(body, signal);
      case 'setSettings': return setSettingsRpc(body);
      case 'syncIssue': return syncIssueRpc(body);
      case 'prOverview': return prOverviewRpc(body, signal);
      case 'mergeReadiness': return mergeReadinessRpc(body, signal);
      case 'syncIssues': return syncIssuesRpc(signal);
      case 'metrics': return metricsRpc();
      case 'runDigest': return runDigestRpc();
      case 'checkUpdate': return checkUpdateRpc(body);
      default:
        throw new BoardError('unknown_endpoint', `Unknown task board endpoint: ${String(endpoint)}`);
    }
  }

  async function checkUpdateRpc(body) {
    if (body.force !== undefined && typeof body.force !== 'boolean') {
      throw new BoardError('invalid_payload', 'force must be a boolean');
    }
    if (typeof checkUpdates !== 'function') return { status: 'unsupported', reason: 'no_manager' };
    try {
      return await checkUpdates({ force: body.force === true });
    } catch (error) {
      log(`task-board: update check failed: ${error?.message ?? String(error)}`);
      return { status: 'failed' };
    }
  }

  /** The task linked to one chat session id, or null (sync, memory-only). */
  function taskForSession(sessionId) {
    const id = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (id === '' || loaded === null) return null;
    return loaded.tasks.find(task => task.sessionId === id) ?? null;
  }

  /**
   * The per-agent prompt section for one linked session (DESIGN-V3-P0 §P0.4).
   * Synchronous and bounded: it is assembled on every model step. Returns ''
   * when no task is linked, so a disposed/new agent degrades to no section.
   */
  function sessionContext(sessionId) {
    const task = taskForSession(sessionId);
    if (task === null || loaded === null) return '';
    try {
      return buildSessionContext(task, projectForTask(loaded, task));
    } catch (error) {
      log(`task-board: cannot build the linked-session context: ${error?.message ?? String(error)}`);
      return '';
    }
  }

  /** Await the lazy state load so a just-created agent sees its linked task. */
  async function ready() {
    try {
      await ensureState();
      return true;
    } catch {
      return false;
    }
  }

  /** The system-prompt summary; synchronous, memory-only, bounded. */
  function promptText() {
    if (loaded === null) return STATIC_PROMPT;
    try {
      return buildPromptSummary(loaded, workspaces());
    } catch (error) {
      log(`task-board: cannot build the prompt summary: ${error?.message ?? String(error)}`);
      return STATIC_PROMPT;
    }
  }

  /** Start the lazy load in the background so the first prompt is already live. */
  function start() {
    void ensureState().catch(() => {
      // The store logs a corrupt state once; every RPC reports the same failure.
    });
  }

  return {
    start,
    handleRpc,
    runTool,
    promptText,
    drainIssues,
    drainSummaries,
    taskForSession,
    sessionContext,
    ready,
    maybeRunDigest,
    saveImageAttachment,
    saveFileAttachment,
  };
}
