/**
 * Pure Task Board state helpers.
 *
 * Everything here is synchronous and I/O-free: validation, mutations, and
 * snapshot/prompt assembly. `host/persistence.js` owns the disk file and
 * `host/board.js` owns the model and the RPC surface.
 */

import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';

import { MAX_DESCRIPTION } from './description.js';
import {
  MAX_SUMMARY_ITEM,
  MAX_SUMMARY_MODEL,
  MAX_SUMMARY_SCREENSHOT,
  MAX_SUMMARY_TEXT,
  MAX_SUMMARY_TOUCHED,
  MAX_SUMMARY_VERIFY,
  SUMMARY_SOURCES,
} from './summary.js';

const STATUSES = ['todo', 'doing', 'done'];
export const PRIORITIES = ['low', 'normal', 'high'];
/** Process depth for a chat started from the task; scales the brief's playbook. */
export const WORKFLOWS = ['quick', 'standard', 'deep'];
export const DEFAULT_WORKFLOW = 'standard';
/** Specialization lane: the verifiable guard a chat owes before done (P3.1). */
export const LANES = ['general', 'backend', 'frontend', 'docs', 'security', 'data', 'infra'];
export const DEFAULT_LANE = 'general';
/**
 * Auto-triage keyword families in priority order (DESIGN-V3-P3 §P3.1). Matching
 * is case-insensitive and whole-word with an optional plural suffix, so `go`
 * finds "Go service" but not "together", and "migrations" finds `migration`.
 * The short keywords make a plain substring test too noisy to trust.
 */
const LANE_KEYWORDS = Object.freeze([
  ['security', ['auth', 'authentication', 'authorization', 'authorisation', 'authenticated', 'secret', 'token', 'permission', 'credential', 'encrypt', 'encryption', 'cve', 'vulnerability', 'sanitize', 'xss', 'csrf', 'password', 'rls']],
  ['data', ['schema', 'database', 'sql', 'migration', 'index', 'query', 'prisma', 'postgres']],
  ['frontend', ['ui', 'css', 'renderer', 'component', 'page', 'layout', 'react', 'electron', 'view']],
  ['backend', ['api', 'server', 'endpoint', 'route', 'handler', 'go', 'service', 'worker']],
  ['docs', ['readme', 'docs', 'guide', 'documentation', 'changelog', 'comment', 'typo', 'copy']],
  ['infra', ['ci', 'deploy', 'deployment', 'docker', 'pipeline', 'workflow', 'release', 'script', 'cron']],
]);
/** The one-line guard each lane owes before done; shared by the brief and the session context. */
export const LANE_GUARDS = Object.freeze({
  general: "run the project's own checks for the touched area",
  backend: 'run the integration tests that cover the changed endpoint or worker',
  frontend: 'run the end-to-end or visual checks for the changed screen; use the Computer Use tools when available and record a visual pass',
  docs: 'check every link and the spelling/copy of the changed docs',
  security: "run the project's security review/checks and record the result",
  data: 'prove the migration and its rollback against a copy of the data',
  infra: 'dry-run the pipeline/deploy and confirm the rollback path',
});
export const DEFAULT_LANE_SOURCE = 'auto';
export const VERDICT_RESULTS = ['pass', 'fail'];
export const MAX_VERDICT_NOTE = 800;
export const MAX_VERDICT_BY = 120;
const VERDICT_SHA_PATTERN = /^[0-9a-f]{7,40}$/iu;
// A done card names the commit that actually landed on the default branch. The
// verifier's sha is the reviewed head and a squash merge rewrites it, so the
// landed commit is its own field instead of overloading the verdict.
const LANDED_COMMIT_PATTERN = /^[0-9a-f]{7,40}$/iu;
/** Guard record (DESIGN-V3-P3 §P3.2): what the lane checks actually ran. */
export const GUARD_RESULTS = ['pass', 'fail'];
export const MAX_GUARD_CHECKS = 8;
export const MAX_GUARD_NAME = 80;
export const MAX_GUARD_NOTE = 300;
export const MAX_GUARD_BY = 120;
const SOURCES = ['user', 'agent', 'ai', 'ci'];
export const ANALYSIS_KINDS = ['missing', 'improve', 'next'];
export const ANALYSIS_MODES = ['audit', 'pm', 'release'];
/** Release review verdict: a production-readiness answer, not a task suggestion. */
export const ANALYSIS_VERDICTS = ['ready', 'nearly', 'not_ready'];
export const TEST_RESULTS = ['pass', 'fail'];
export const TEST_KINDS = ['automated', 'manual', 'visual'];
export const ISSUE_STATUSES = ['creating', 'open', 'closed', 'error'];

export const INBOX_ID = 'inbox';
export const INBOX_TITLE = 'Inbox';
export const UNKNOWN_PROJECT_TITLE = 'Unknown project';

const MAX_TITLE = 500;
const MAX_NOTES = 4000;
export const MAX_SESSION_ID = 200;
export const MAX_TEST_NOTE = 500;
export const MAX_ISSUE_ERROR = 300;
export const MAX_ISSUE_URL = 500;
export const MAX_ANALYSES = 100;
export const SNAPSHOT_ANALYSES = 8;
export const MAX_ANALYSIS_ITEMS = 5;
// The release gate must be able to name every blocked done card, not just the
// handful that fit in the review's item list. The cap is a hand-edited-state
// guard; a real board's done column is far smaller.
export const MAX_RELEASE_BLOCKERS = 500;
export const MAX_ANALYSIS_TEXT = 300;
export const MAX_SUMMARY = 2000;
export const PROMPT_LIMIT = 2000;
/** The done gate records an explicit override reason; keep it short and readable. */
export const MAX_OVERRIDE_REASON = 300;
/** A task created directly as done is a deliberate backfill, not a gated transition. */
export const DONE_BACKFILL_REASON = 'backfilled on creation';
/**
 * Issue-state reconciliation uses the same forced path as other non-user
 * transitions, so with a record gate on an unrecorded card stays open.
 */
export const DONE_CLOSED_ON_GITHUB_REASON = 'closed on GitHub';
/**
 * Merge reconciliation for auto-created dependency-bump cards. The merged PR
 * itself is the resolution, so the automated close is its own override reason.
 */
export const DONE_PR_MERGED_REASON = 'dependency-bump PR merged to main';
export const MAX_SOURCE_REF = 300;
export const MAX_SESSION_CONTEXT = 2800;
export const MAX_PLAN = 6000;
/** Definition of Done: a small checklist per task, replaced through `setDod`. */
export const MAX_DOD_ITEMS = 10;
export const MAX_DOD_TEXT = 200;
export const MAX_DOD_ID = 200;
/** WIP limit range; `null` means the limit is off. */
export const MIN_WIP_LIMIT = 1;
export const MAX_WIP_LIMIT = 20;
/** UI preferences persisted with the board: the Tasks page restores them on return. */
export const UI_FILTERS = ['open', 'done', 'all'];
export const UI_PROJECT_ALL = 'all';
export const MAX_UI_PROJECT_ID = 200;
export const DEFAULT_UI = Object.freeze({ projectId: UI_PROJECT_ALL, filter: 'open', showDone: false });

/** Active AI backlog per project: work the current five before generating more. */
export const MIN_AI_BACKLOG_LIMIT = 1;
export const MAX_AI_BACKLOG_LIMIT = 20;
export const DEFAULT_AI_BACKLOG_LIMIT = 5;

export const DEFAULT_SETTINGS = Object.freeze({
  autoIssues: true,
  aiBacklogLimit: DEFAULT_AI_BACKLOG_LIMIT,
  autoCiTasks: true,
  wipLimit: null,
  weeklyDigest: true,
  autoSummary: true,
  verdictGate: false,
  guardGate: false,
  // P4.1: a Git project's task chat starts in its own worktree by default.
  worktreeChats: true,
  // Enable Agent teamwork for chats started or continued from a task, so the
  // first model step sees the Team tools instead of a manual toggle.
  teamworkChats: true,
  // Every task brief carries the post-implementation app check: after the
  // change, inspect the diff and use Computer Use only when the touched flow
  // needs an in-app action. Off removes the instruction from every brief.
  autoComputerUse: true,
});

/** How a task chat reaches its project: its own worktree or the shared workspace. */
export const ISOLATIONS = ['worktree', 'workspace'];
export const MAX_WORKTREE_PATH = 1000;
export const MAX_TASK_BRANCH = 200;
const TASK_BRANCH_PATTERN = /^[A-Za-z0-9._/-]+$/u;
/** P4.2: an optional short label shared by tasks that are merged together. */
export const MAX_MERGE_GROUP = 60;

/** Task-creation extras: files the first task chat receives and the model it runs on. */
export const MAX_TASK_ATTACHMENTS = 20;
export const MAX_ATTACHMENT_ID = 200;
export const MAX_ATTACHMENT_NAME = 200;
export const MAX_MODEL_PROVIDER = 120;
export const MAX_MODEL_NAME = 200;
export const MAX_MODEL_EFFORT = 80;
export const IMAGE_MEDIA_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/**
 * Append-only work log for a task chat. Ordering is newest LAST (chronological
 * append order): a reader scans it top-down as the work progressed, and a write
 * beyond the cap evicts the oldest entry. Agents append decisions and next
 * actions here, not transcripts, so a compacted or continued chat can recover
 * context without replaying the conversation.
 */
export const MAX_WORK_LOG = 30;
export const MAX_WORK_LOG_TEXT = 300;
export const MAX_WORK_LOG_BY = 80;

/** A failure the RPC envelope and the agent tool can report by stable code. */
export class BoardError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'BoardError';
    this.code = code;
    this.details = details;
  }
}

/** Whether a value is a plain JSON object. */
export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Collapse whitespace and truncate one human-readable field. */
export function oneLine(value, max = MAX_ANALYSIS_TEXT) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim();
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/** Truncate a string to a hard character budget. */
export function clampText(value, max) {
  const text = String(value ?? '');
  return text.length > max ? text.slice(0, max) : text;
}

// One regex per keyword: whole word with an optional plural suffix. Compiled
// once so a create is cheap and two calls can never disagree.
const LANE_PATTERNS = LANE_KEYWORDS.map(([lane, keywords]) => [
  lane,
  keywords.map(keyword => new RegExp(`(?:^|[^a-z0-9])${keyword}(?:s|es)?(?=$|[^a-z0-9])`, 'u')),
]);

/** The highest-priority keyword family present in one lowercased text. */
function laneForText(text) {
  if (text === '') return DEFAULT_LANE;
  for (const [lane, patterns] of LANE_PATTERNS) {
    if (patterns.some(pattern => pattern.test(text))) return lane;
  }
  return DEFAULT_LANE;
}

/** The one-line guard a chat in this lane owes before done. */
export function laneGuard(lane) {
  const key = LANES.includes(lane) ? lane : DEFAULT_LANE;
  return LANE_GUARDS[key];
}

/**
 * Deterministic auto-triage (DESIGN-V3-P3 §P3.1): priority security > data >
 * frontend > backend > docs > infra > general. A title/notes match beats the
 * project, which only decides when the task text names no family.
 *
 * @param {{ title?: string, notes?: string, projectTitle?: string, projectPath?: string|null }} input
 * @returns {string} one of LANES
 */
export function triageLane(input = {}) {
  const taskText = `${String(input.title ?? '')}\n${String(input.notes ?? '')}`.toLowerCase();
  const fromTask = laneForText(taskText);
  if (fromTask !== DEFAULT_LANE) return fromTask;
  const projectText = `${String(input.projectTitle ?? '')}\n${String(input.projectPath ?? '')}`.toLowerCase();
  return laneForText(projectText);
}


/** `analysis.filtered` counts dropped suggestions: an integer >= 0, default 0. */
function normalizeFiltered(value) {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.trunc(numeric)) : 0;
}

/** Truncate the system-prompt summary to its hard budget. */
function clampPrompt(text) {
  const body = String(text ?? '');
  return body.length > PROMPT_LIMIT ? `${body.slice(0, PROMPT_LIMIT - 1)}…` : body;
}

/** A fresh, valid state document. */
export function createEmptyState() {
  return {
    version: 1,
    revision: 0,
    settings: { ...DEFAULT_SETTINGS },
    ui: { ...DEFAULT_UI },
    lastDigestAt: null,
    tasks: [],
    analyses: [],
    projectTitles: {},
  };
}

const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

/** Validate a linked session id: a non-empty string of at most 200 characters. */
function validateSessionId(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BoardError('invalid_session_id', 'sessionId must be a non-empty string');
  }
  const sessionId = value.trim();
  if (sessionId.length > MAX_SESSION_ID) {
    throw new BoardError('invalid_session_id', `sessionId must be at most ${MAX_SESSION_ID} characters`);
  }
  return sessionId;
}

/** Validate one recorded verification result. */
function validateTestResult(value) {
  if (!TEST_RESULTS.includes(value)) {
    throw new BoardError('invalid_test_result', `Verification result must be one of ${TEST_RESULTS.join(', ')}`);
  }
  return value;
}

/** Validate one recorded verification kind; defaults to an automated check. */
function validateTestKind(value) {
  if (value === undefined || value === null) return 'automated';
  if (!TEST_KINDS.includes(value)) {
    throw new BoardError('invalid_test_kind', `Verification kind must be one of ${TEST_KINDS.join(', ')}`);
  }
  return value;
}

/** Validate an optional short note attached to a verification. */
function validateTestNote(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new BoardError('invalid_test_note', 'Verification note must be a string');
  }
  if (value.length > MAX_TEST_NOTE) {
    throw new BoardError('invalid_test_note', `Verification note must be at most ${MAX_TEST_NOTE} characters`);
  }
  return value;
}

/** Normalize a stored verification record; a malformed one is dropped. */
function normalizeTest(raw) {
  if (!isRecord(raw)) return null;
  if (!TEST_RESULTS.includes(raw.result)) return null;
  const lastTest = {
    at: normalizeTimestamp(raw.at),
    result: raw.result,
    kind: TEST_KINDS.includes(raw.kind) ? raw.kind : 'automated',
  };
  if (typeof raw.note === 'string' && raw.note.trim() !== '') {
    lastTest.note = clampText(raw.note.trim(), MAX_TEST_NOTE);
  }
  return lastTest;
}

/**
 * Normalize one work-log timestamp to an ISO string. The stored shape promises
 * ISO, so a hand-edited or legacy value is converted; an unreadable date falls
 * back to the epoch instead of dropping the decision text beside it.
 */
function normalizeWorkLogAt(value) {
  if (typeof value !== 'string' || value.trim() === '') return EPOCH_ISO;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? EPOCH_ISO : date.toISOString();
}

/**
 * Normalize one stored work log. Newest last is the stored order, so the cap
 * keeps the most recent window; malformed rows are dropped and every retained
 * value is clamped. `at` falls back to the epoch exactly like other timestamps,
 * which keeps a hand-edited entry readable instead of failing the whole board.
 */
function normalizeWorkLog(raw) {
  if (!Array.isArray(raw)) return [];
  const log = [];
  for (const entry of raw.slice(-MAX_WORK_LOG)) {
    if (!isRecord(entry) || typeof entry.text !== 'string') continue;
    const text = entry.text.trim();
    if (text === '') continue;
    const by = typeof entry.by === 'string' ? entry.by.trim() : '';
    log.push({
      at: normalizeWorkLogAt(entry.at),
      text: clampText(text, MAX_WORK_LOG_TEXT),
      by: by === '' ? null : clampText(by, MAX_WORK_LOG_BY),
    });
  }
  return log;
}

/** The public shape of a task's work log, newest last and bounded by the cap. */
export function publicWorkLog(raw) {
  return normalizeWorkLog(raw).map(entry => ({ ...entry }));
}

/**
 * Normalize a stored verifier verdict (DESIGN-V3-P3 §P3.1). A malformed result
 * drops the whole record; a malformed sha becomes null rather than making a
 * real verdict disappear, because the verdict is the reviewer's statement.
 *
 * @param {unknown} raw
 * @returns {{result: 'pass'|'fail', note: string, sha: string|null, at: string, by: string}|null}
 */
export function publicVerdict(raw) {
  if (!isRecord(raw) || !VERDICT_RESULTS.includes(raw.result)) return null;
  const sha = typeof raw.sha === 'string' ? raw.sha.trim().toLowerCase() : '';
  return {
    result: raw.result,
    note: typeof raw.note === 'string' ? clampText(raw.note.trim(), MAX_VERDICT_NOTE) : '',
    sha: VERDICT_SHA_PATTERN.test(sha) ? sha : null,
    at: normalizeTimestamp(raw.at),
    by: typeof raw.by === 'string' && raw.by.trim() !== ''
      ? clampText(raw.by.trim(), MAX_VERDICT_BY)
      : 'verifier',
    // A stored verdict is always written by a verifier through this service;
    // the field exists so a future non-agent verifier can be distinguished.
    source: raw.source === 'agent' ? 'agent' : 'agent',
  };
}

/** Forgiving reader for a stored landed commit: a malformed value reads as null. */
function normalizeCommit(raw) {
  if (typeof raw !== 'string') return null;
  const commit = raw.trim().toLowerCase();
  return LANDED_COMMIT_PATTERN.test(commit) ? commit : null;
}

/** Strict writer for a landed commit; an empty string clears it. */
export function validateCommit(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_commit', 'commit must be a 7-40 character hexadecimal sha');
  }
  const commit = value.trim().toLowerCase();
  if (commit === '') return null;
  if (!LANDED_COMMIT_PATTERN.test(commit)) {
    throw new BoardError('invalid_commit', 'commit must be a 7-40 character hexadecimal sha');
  }
  return commit;
}

/**
 * Normalize a stored guard record (DESIGN-V3-P3 §P3.2): what the lane checks
 * ran after the workflow got the task done. A malformed result drops the whole
 * record; malformed check rows are skipped and every retained value is clamped,
 * so one bad line in the file cannot make the guard unusable.
 *
 * @param {unknown} raw
 * @returns {{result: 'pass'|'fail', checks: Array<{name: string, result: 'pass'|'fail', note?: string}>, note: string, at: string, by: string, source: 'agent'}|null}
 */
export function publicGuard(raw) {
  if (!isRecord(raw) || !GUARD_RESULTS.includes(raw.result)) return null;
  const checks = [];
  for (const entry of Array.isArray(raw.checks) ? raw.checks : []) {
    if (checks.length >= MAX_GUARD_CHECKS) break;
    if (!isRecord(entry) || !GUARD_RESULTS.includes(entry.result)) continue;
    const name = typeof entry.name === 'string' ? oneLine(entry.name, MAX_GUARD_NAME) : '';
    if (name === '') continue;
    const check = { name, result: entry.result };
    if (typeof entry.note === 'string' && entry.note.trim() !== '') {
      check.note = clampText(entry.note.trim(), MAX_GUARD_NOTE);
    }
    checks.push(check);
  }
  return {
    result: raw.result,
    checks,
    note: typeof raw.note === 'string' ? clampText(raw.note.trim(), MAX_GUARD_NOTE) : '',
    at: normalizeTimestamp(raw.at),
    by: typeof raw.by === 'string' && raw.by.trim() !== ''
      ? clampText(raw.by.trim(), MAX_GUARD_BY)
      : 'guard',
    // A guard is written by the chat/verifier that ran the checks; the field
    // exists so a future CI-sourced guard can be distinguished.
    source: 'agent',
  };
}

/** Validate one explicit lane write; absent/empty means auto-triage. */
function validateLaneInput(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_lane', `Lane must be one of ${LANES.join(', ')}`);
  }
  const lane = value.trim();
  if (lane === '') return null;
  if (!LANES.includes(lane)) {
    throw new BoardError('invalid_lane', `Lane must be one of ${LANES.join(', ')}`);
  }
  return lane;
}

/** Validate a lane patch; unlike create, an empty lane is not a value. */
function validateLane(value) {
  const lane = validateLaneInput(value);
  if (lane === null) {
    throw new BoardError('invalid_lane', `Lane must be one of ${LANES.join(', ')}`);
  }
  return lane;
}

/** Validate one verifier verdict write; every bound is enforced before mutation. */
function validateVerdictInput(input) {
  const source = isRecord(input) ? input : {};
  if (!VERDICT_RESULTS.includes(source.result)) {
    throw new BoardError('invalid_verdict', 'Verdict result must be "pass" or "fail"');
  }
  if (source.note !== undefined && source.note !== null && typeof source.note !== 'string') {
    throw new BoardError('invalid_verdict', 'Verdict note must be a string when provided');
  }
  if (source.by !== undefined && source.by !== null && typeof source.by !== 'string') {
    throw new BoardError('invalid_verdict', 'Verdict by must be a string when provided');
  }
  if (source.sha !== undefined && source.sha !== null
    && (typeof source.sha !== 'string' || !VERDICT_SHA_PATTERN.test(source.sha.trim()))) {
    throw new BoardError('invalid_verdict', 'Verdict sha must be 7-40 hexadecimal characters');
  }
  const note = typeof source.note === 'string' ? clampText(source.note.trim(), MAX_VERDICT_NOTE) : '';
  const byText = typeof source.by === 'string' ? source.by.trim() : '';
  const by = byText === '' ? 'verifier' : clampText(byText, MAX_VERDICT_BY);
  const sha = typeof source.sha === 'string' ? source.sha.trim().toLowerCase() : null;
  return { result: source.result, note, sha, by };
}

/**
 * Validate one guard write. The result is required; the checks array is
 * forgiving in the same way the load path is (malformed rows are dropped and
 * every value is clamped to its bound), because the guard is evidence of what
 * ran, not a schema the caller must satisfy exactly.
 *
 * @param {unknown} input
 * @returns {{result: 'pass'|'fail', checks: Array<{name: string, result: 'pass'|'fail', note?: string}>, note: string, by: string}}
 */
function validateGuardInput(input) {
  const source = isRecord(input) ? input : {};
  if (!GUARD_RESULTS.includes(source.result)) {
    throw new BoardError('invalid_guard', 'Guard result must be "pass" or "fail"');
  }
  if (source.checks !== undefined && source.checks !== null && !Array.isArray(source.checks)) {
    throw new BoardError('invalid_guard', 'Guard checks must be an array when provided');
  }
  if (source.note !== undefined && source.note !== null && typeof source.note !== 'string') {
    throw new BoardError('invalid_guard', 'Guard note must be a string when provided');
  }
  if (source.by !== undefined && source.by !== null && typeof source.by !== 'string') {
    throw new BoardError('invalid_guard', 'Guard by must be a string when provided');
  }
  const checks = [];
  for (const entry of Array.isArray(source.checks) ? source.checks : []) {
    if (checks.length >= MAX_GUARD_CHECKS) break;
    if (!isRecord(entry) || !GUARD_RESULTS.includes(entry.result)) continue;
    if (typeof entry.name !== 'string') continue;
    const name = oneLine(entry.name, MAX_GUARD_NAME);
    if (name === '') continue;
    if (entry.note !== undefined && entry.note !== null && typeof entry.note !== 'string') continue;
    const check = { name, result: entry.result };
    if (typeof entry.note === 'string' && entry.note.trim() !== '') {
      check.note = clampText(entry.note.trim(), MAX_GUARD_NOTE);
    }
    checks.push(check);
  }
  const note = typeof source.note === 'string' ? clampText(source.note.trim(), MAX_GUARD_NOTE) : '';
  const byText = typeof source.by === 'string' ? source.by.trim() : '';
  const by = byText === '' ? 'guard' : clampText(byText, MAX_GUARD_BY);
  return { result: source.result, checks, note, by };
}

/** Normalize a stored GitHub issue link; a malformed one is dropped. */
function normalizeIssue(raw) {
  if (!isRecord(raw)) return null;
  if (!ISSUE_STATUSES.includes(raw.status)) return null;
  const issue = { status: raw.status };
  if (Number.isInteger(raw.number) && raw.number > 0) issue.number = raw.number;
  if (typeof raw.url === 'string' && raw.url.trim() !== '') issue.url = clampText(raw.url.trim(), MAX_ISSUE_URL);
  if (typeof raw.error === 'string' && raw.error.trim() !== '') {
    issue.error = clampText(raw.error.trim(), MAX_ISSUE_ERROR);
  }
  if (typeof raw.checkedAt === 'string' && raw.checkedAt.trim() !== '') issue.checkedAt = raw.checkedAt.trim();
  return issue;
}

/** One summary prose field: single line, clamped. */
function summaryText(value, max) {
  return typeof value === 'string' ? oneLine(value, max) : '';
}

/** One summary list: strings only, single line, de-duplicated, count and length clamped. */
function summaryList(value, maxItems) {
  const raw = typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
  const items = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const text = oneLine(entry, MAX_SUMMARY_ITEM);
    if (text === '' || items.includes(text)) continue;
    items.push(text);
    if (items.length >= maxItems) break;
  }
  return items;
}

/** The public shape of a stored summary, or null when the task has none. */
export function publicSummary(raw) {
  if (!isRecord(raw)) return null;
  return {
    what: summaryText(raw.what, MAX_SUMMARY_TEXT),
    why: summaryText(raw.why, MAX_SUMMARY_TEXT),
    touched: summaryList(raw.touched, MAX_SUMMARY_TOUCHED),
    verify: summaryList(raw.verify, MAX_SUMMARY_VERIFY),
    risks: summaryText(raw.risks, MAX_SUMMARY_TEXT),
    screenshot: typeof raw.screenshot === 'string' && raw.screenshot.trim() !== ''
      ? clampText(raw.screenshot.trim(), MAX_SUMMARY_SCREENSHOT)
      : null,
    at: typeof raw.at === 'string' && raw.at.trim() !== '' ? raw.at.trim() : null,
    model: typeof raw.model === 'string' && raw.model.trim() !== ''
      ? clampText(raw.model.trim(), MAX_SUMMARY_MODEL)
      : null,
    source: raw.source === 'agent' ? 'agent' : 'auto',
  };
}

/**
 * Normalize a stored completion summary (DESIGN-V3-P2 §P2.12). A malformed or
 * empty record is dropped so the snapshot only shows a summary that says
 * something; `at` keeps a real value while `screenshot` stays optional.
 */
function normalizeSummary(raw) {
  if (!isRecord(raw)) return null;
  const summary = publicSummary(raw);
  if (summary === null) return null;
  const normalized = { ...summary, at: normalizeTimestamp(raw.at) };
  if (normalized.what === '' && normalized.why === '' && normalized.risks === ''
    && normalized.touched.length === 0 && normalized.verify.length === 0
    && normalized.screenshot === null) {
    return null;
  }
  return normalized;
}

/** Validate an optional screenshot reference: a non-empty string of at most 500 characters. */
function validateSummaryScreenshot(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_screenshot', 'screenshot must be a string when provided');
  }
  const text = value.trim();
  if (text === '') {
    throw new BoardError('invalid_screenshot', 'screenshot must be a non-empty string when provided');
  }
  if (text.length > MAX_SUMMARY_SCREENSHOT) {
    throw new BoardError('invalid_screenshot', `screenshot must be at most ${MAX_SUMMARY_SCREENSHOT} characters`);
  }
  return text;
}

/**
 * Record one completion summary on a task and bump the revision. The agent RPC
 * and the automatic generation share this writer, so the stored shape and its
 * bounds cannot drift between them. `what` is required; every other field is
 * validated or truncated exactly as the load path does.
 *
 * @param {object} state the board state
 * @param {string} id task id
 * @param {{ what?: string, why?: string, touched?: string[]|string, verify?: string[]|string, risks?: string, screenshot?: string|null }} input
 * @param {{ source?: 'auto'|'agent', model?: string|null, now?: string }} [options]
 */
export function recordTaskSummary(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const source = isRecord(input) ? input : {};
  const what = summaryText(source.what, MAX_SUMMARY_TEXT);
  if (what === '') {
    throw new BoardError('invalid_summary', 'A completion summary requires a non-empty "what" string');
  }
  const model = typeof options.model === 'string' && options.model.trim() !== ''
    ? clampText(options.model.trim(), MAX_SUMMARY_MODEL)
    : null;
  task.summary = {
    what,
    why: summaryText(source.why, MAX_SUMMARY_TEXT),
    touched: summaryList(source.touched, MAX_SUMMARY_TOUCHED),
    verify: summaryList(source.verify, MAX_SUMMARY_VERIFY),
    risks: summaryText(source.risks, MAX_SUMMARY_TEXT),
    screenshot: validateSummaryScreenshot(source.screenshot),
    at: typeof options.now === 'string' && options.now.trim() !== ''
      ? options.now.trim()
      : new Date().toISOString(),
    model,
    source: SUMMARY_SOURCES.includes(options.source) ? options.source : 'agent',
  };
  state.revision += 1;
  return task;
}

const DUE_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

/** Whether a string is a real calendar date in `YYYY-MM-DD` form. */
function isValidDueAt(text) {
  const match = DUE_DATE_PATTERN.exec(text);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

/**
 * Normalize a stored deadline: an invalid or absent date reads as no deadline.
 * Writes are stricter — `validateDueAt` refuses a bad value so a typo never
 * silently clears a real deadline.
 */
function normalizeDueAt(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return isValidDueAt(text) ? text : null;
}

/** Validate a deadline on a create/update write; empty and absent clear it. */
export function validateDueAt(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_due_at', 'dueAt must be a string in YYYY-MM-DD form, or null to clear it');
  }
  const text = value.trim();
  if (text === '') return null;
  if (!isValidDueAt(text)) {
    throw new BoardError('invalid_due_at', `dueAt must be a real date in YYYY-MM-DD form, got ${text}`);
  }
  return text;
}

/**
 * Normalize a stored merge group (DESIGN-V3-P4 §P4.2): a trimmed label of at
 * most `MAX_MERGE_GROUP`, or null. A stored overlong value is clamped rather
 * than dropped, so a legacy row stays attached to its group.
 */
function normalizeMergeGroup(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text === '' ? null : clampText(text, MAX_MERGE_GROUP);
}

/**
 * Validate one merge-group write. An overlong label is refused instead of
 * clamped: two distinct groups that share a prefix would silently become one.
 * An empty or absent value clears the group.
 */
function validateMergeGroup(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_merge_group', 'mergeGroup must be a string, or null to clear it');
  }
  const text = value.trim();
  if (text === '') return null;
  if (text.length > MAX_MERGE_GROUP) {
    throw new BoardError('invalid_merge_group', `mergeGroup must be at most ${MAX_MERGE_GROUP} characters`);
  }
  return text;
}

/**
 * Normalize one stored model selection: a provider plus model id, with an
 * optional adapter-owned reasoning effort. A malformed row reads as "no
 * selection", so a hand-edited state file cannot pin a chat to garbage.
 */
export function normalizeModelSelection(raw) {
  if (!isRecord(raw)) return null;
  const provider = typeof raw.provider === 'string' ? raw.provider.trim() : '';
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  if (provider === '' || model === ''
    || provider.length > MAX_MODEL_PROVIDER || model.length > MAX_MODEL_NAME) {
    return null;
  }
  const effort = typeof raw.reasoningEffort === 'string' ? raw.reasoningEffort.trim() : '';
  return {
    provider,
    model,
    ...(effort === '' || effort.length > MAX_MODEL_EFFORT ? {} : { reasoningEffort: effort }),
  };
}

/** Validate one model-selection write; null/absent clears it. */
export function validateModelSelection(value) {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw new BoardError('invalid_model_selection', 'modelSelection must be an object or null');
  }
  const provider = typeof value.provider === 'string' ? value.provider.trim() : '';
  if (provider === '' || provider.length > MAX_MODEL_PROVIDER) {
    throw new BoardError('invalid_model_selection', `modelSelection.provider must be 1-${MAX_MODEL_PROVIDER} characters`);
  }
  const model = typeof value.model === 'string' ? value.model.trim() : '';
  if (model === '' || model.length > MAX_MODEL_NAME) {
    throw new BoardError('invalid_model_selection', `modelSelection.model must be 1-${MAX_MODEL_NAME} characters`);
  }
  const rawEffort = value.reasoningEffort;
  if (rawEffort !== undefined && rawEffort !== null && typeof rawEffort !== 'string') {
    throw new BoardError('invalid_model_selection', 'modelSelection.reasoningEffort must be a string when provided');
  }
  const effort = typeof rawEffort === 'string' ? rawEffort.trim() : '';
  if (effort !== '' && effort.length > MAX_MODEL_EFFORT) {
    throw new BoardError('invalid_model_selection', `modelSelection.reasoningEffort must be at most ${MAX_MODEL_EFFORT} characters`);
  }
  return { provider, model, ...(effort === '' ? {} : { reasoningEffort: effort }) };
}

/** The public shape of a stored model selection (already sanitized by normalize). */
export function publicModelSelection(raw) {
  return normalizeModelSelection(raw);
}

/** Normalize one attachment reference; null when the row is unusable. */
function normalizeAttachment(entry) {
  if (!isRecord(entry)) return null;
  const kind = entry.kind === 'image' ? 'image' : entry.kind === 'file' ? 'file' : null;
  if (kind === null) return null;
  const attachmentId = typeof entry.attachmentId === 'string' ? entry.attachmentId.trim() : '';
  if (attachmentId === '' || attachmentId.length > MAX_ATTACHMENT_ID) return null;
  if (!Number.isInteger(entry.bytes) || entry.bytes < 0) return null;
  const name = typeof entry.name === 'string' && entry.name.trim() !== ''
    ? clampText(entry.name.trim(), MAX_ATTACHMENT_NAME)
    : null;
  if (kind === 'file') {
    if (name === null) return null;
    return { kind, attachmentId, name, bytes: entry.bytes };
  }
  if (!IMAGE_MEDIA_TYPES.includes(entry.mediaType)) return null;
  if (!Number.isInteger(entry.width) || entry.width <= 0
    || !Number.isInteger(entry.height) || entry.height <= 0) {
    return null;
  }
  return {
    kind,
    attachmentId,
    mediaType: entry.mediaType,
    ...(name === null ? {} : { name }),
    bytes: entry.bytes,
    width: entry.width,
    height: entry.height,
  };
}

/** Normalize a stored attachment list: drop malformed rows and cap the list. */
export function normalizeAttachments(raw) {
  if (!Array.isArray(raw)) return [];
  const attachments = [];
  for (const entry of raw) {
    if (attachments.length >= MAX_TASK_ATTACHMENTS) break;
    const attachment = normalizeAttachment(entry);
    if (attachment !== null) attachments.push(attachment);
  }
  return attachments;
}

/**
 * Validate the attachment references echoed by the Add form. Strict on writes:
 * a malformed reference is a caller bug, not something to drop silently.
 */
export function validateAttachments(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new BoardError('invalid_attachments', 'attachments must be an array');
  }
  if (value.length > MAX_TASK_ATTACHMENTS) {
    throw new BoardError('invalid_attachments', `A task can have at most ${MAX_TASK_ATTACHMENTS} attachments`);
  }
  return value.map((entry, index) => {
    const attachment = normalizeAttachment(entry);
    if (attachment === null) {
      throw new BoardError('invalid_attachments', `Attachment ${index + 1} is malformed`);
    }
    return attachment;
  });
}

/**
 * Normalize a stored Definition-of-Done checklist: drop malformed rows and
 * empty text, cap the list, and keep every id unique. Ids are restored from the
 * file so a checkbox toggled by id survives a restart.
 */
function normalizeDod(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  const seen = new Set();
  for (const entry of raw) {
    if (items.length >= MAX_DOD_ITEMS) break;
    if (!isRecord(entry) || typeof entry.text !== 'string') continue;
    const text = entry.text.replace(/\s+/gu, ' ').trim();
    if (text === '') continue;
    let id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (id === '' || id.length > MAX_DOD_ID || seen.has(id)) id = randomUUID();
    seen.add(id);
    items.push({ id, text: clampText(text, MAX_DOD_TEXT), done: entry.done === true });
  }
  return items;
}

/** Normalize the board settings: only known, valid values survive. */
export function normalizeSettings(raw) {
  const source = isRecord(raw) ? raw : {};
  const rawLimit = source.wipLimit;
  const wipLimit = Number.isInteger(rawLimit) && rawLimit >= MIN_WIP_LIMIT && rawLimit <= MAX_WIP_LIMIT
    ? rawLimit
    : null;
  const rawBacklogLimit = source.aiBacklogLimit;
  const aiBacklogLimit = Number.isInteger(rawBacklogLimit)
    && rawBacklogLimit >= MIN_AI_BACKLOG_LIMIT
    && rawBacklogLimit <= MAX_AI_BACKLOG_LIMIT
    ? rawBacklogLimit
    : DEFAULT_AI_BACKLOG_LIMIT;
  return {
    autoIssues: typeof source.autoIssues === 'boolean' ? source.autoIssues : DEFAULT_SETTINGS.autoIssues,
    aiBacklogLimit,
    autoCiTasks: typeof source.autoCiTasks === 'boolean' ? source.autoCiTasks : DEFAULT_SETTINGS.autoCiTasks,
    wipLimit,
    weeklyDigest: typeof source.weeklyDigest === 'boolean'
      ? source.weeklyDigest
      : DEFAULT_SETTINGS.weeklyDigest,
    autoSummary: typeof source.autoSummary === 'boolean'
      ? source.autoSummary
      : DEFAULT_SETTINGS.autoSummary,
    verdictGate: typeof source.verdictGate === 'boolean'
      ? source.verdictGate
      : DEFAULT_SETTINGS.verdictGate,
    guardGate: typeof source.guardGate === 'boolean'
      ? source.guardGate
      : DEFAULT_SETTINGS.guardGate,
    worktreeChats: typeof source.worktreeChats === 'boolean'
      ? source.worktreeChats
      : DEFAULT_SETTINGS.worktreeChats,
    teamworkChats: typeof source.teamworkChats === 'boolean'
      ? source.teamworkChats
      : DEFAULT_SETTINGS.teamworkChats,
    autoComputerUse: typeof source.autoComputerUse === 'boolean'
      ? source.autoComputerUse
      : DEFAULT_SETTINGS.autoComputerUse,
  };
}

/** Normalize the persisted UI preferences; an absent or partial object falls back safely. */
export function normalizeUi(raw) {
  const source = isRecord(raw) ? raw : {};
  const rawProject = typeof source.projectId === 'string' ? source.projectId.trim() : '';
  return {
    projectId: rawProject === '' ? UI_PROJECT_ALL : clampText(rawProject, MAX_UI_PROJECT_ID),
    filter: UI_FILTERS.includes(source.filter) ? source.filter : DEFAULT_UI.filter,
    showDone: source.showDone === true,
  };
}

/**
 * Update the persisted UI preferences. Unknown keys and invalid values are a
 * BoardError, like every other board write; the client sends only the fields it
 * changed. A no-op change does not bump the revision, so a poll cannot rewrite
 * the state file on every click.
 */
export function setUi(state, patch) {
  const source = isRecord(patch) ? patch : {};
  const allowed = ['projectId', 'filter', 'showDone'];
  const unknown = Object.keys(source).filter(key => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new BoardError('invalid_ui', `Unsupported UI field(s): ${unknown.join(', ')}`);
  }
  if (Object.hasOwn(source, 'projectId')) {
    if (typeof source.projectId !== 'string' || source.projectId.trim() === '') {
      throw new BoardError('invalid_ui_project', 'projectId must be a non-empty string');
    }
    if (source.projectId.trim().length > MAX_UI_PROJECT_ID) {
      throw new BoardError('invalid_ui_project', `projectId must be at most ${MAX_UI_PROJECT_ID} characters`);
    }
  }
  if (Object.hasOwn(source, 'filter') && !UI_FILTERS.includes(source.filter)) {
    throw new BoardError('invalid_ui_filter', `filter must be one of ${UI_FILTERS.join(', ')}`);
  }
  if (Object.hasOwn(source, 'showDone') && typeof source.showDone !== 'boolean') {
    throw new BoardError('invalid_ui_show_done', 'showDone must be a boolean');
  }
  const next = normalizeUi({ ...normalizeUi(state.ui), ...source });
  const current = normalizeUi(state.ui);
  if (next.projectId === current.projectId
    && next.filter === current.filter
    && next.showDone === current.showDone) {
    return current;
  }
  state.ui = next;
  state.revision += 1;
  return next;
}

/** Validate one task title: trimmed, 1..500 characters. */
function validateTitle(value) {
  if (typeof value !== 'string') {
    throw new BoardError('invalid_title', 'Task title must be a string');
  }
  const title = value.trim();
  if (title.length === 0 || title.length > MAX_TITLE) {
    throw new BoardError('invalid_title', `Task title must be 1-${MAX_TITLE} characters`);
  }
  return title;
}

/** Validate one notes field: at most 4 000 characters. */
function validateNotes(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new BoardError('invalid_notes', 'Task notes must be a string');
  }
  if (value.length > MAX_NOTES) {
    throw new BoardError('invalid_notes', `Task notes must be at most ${MAX_NOTES} characters`);
  }
  return value;
}

/**
 * Validate one description write: trimmed, 1..MAX_DESCRIPTION characters, or
 * null. An empty or whitespace-only value clears the field, which is how the
 * tool and the Tasks page remove a description without a second action.
 */
function validateDescription(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_description', 'Task description must be a string');
  }
  const description = value.trim();
  if (description === '') return null;
  if (description.length > MAX_DESCRIPTION) {
    throw new BoardError(
      'invalid_description',
      `Task description must be at most ${MAX_DESCRIPTION} characters`,
    );
  }
  return description;
}

/** Normalize one stored description: trim, drop empty, clamp to the bound. */
function normalizeDescription(value) {
  if (typeof value !== 'string') return null;
  const description = value.trim();
  return description === '' ? null : clampText(description, MAX_DESCRIPTION);
}

/**
 * Validate one plan write: trimmed markdown, 1..MAX_PLAN characters, or null.
 * Newlines are meaningful for the plan, so only control characters that would
 * break a prompt are removed; empty clears the field.
 */
function validatePlan(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_plan', 'Task plan must be a string');
  }
  const plan = value
    .replace(/\r\n?/gu, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/gu, '')
    .trim();
  if (plan === '') return null;
  if (plan.length > MAX_PLAN) {
    throw new BoardError('invalid_plan', `Task plan must be at most ${MAX_PLAN} characters`);
  }
  return plan;
}

/** Normalize one stored plan: trim, preserve newlines, clamp to the bound. */
function normalizePlan(value) {
  if (typeof value !== 'string') return null;
  const plan = value.replace(/\r\n?/gu, '\n').trim();
  return plan === '' ? null : clampText(plan, MAX_PLAN);
}

/** Validate one task status. */
function validateStatus(value, fallback = 'todo') {
  if (value === undefined || value === null) return fallback;
  if (!STATUSES.includes(value)) {
    throw new BoardError('invalid_status', `Task status must be one of ${STATUSES.join(', ')}`);
  }
  return value;
}

/** Validate one task priority. */
function validatePriority(value, fallback = 'normal') {
  if (value === undefined || value === null) return fallback;
  if (!PRIORITIES.includes(value)) {
    throw new BoardError('invalid_priority', `Task priority must be one of ${PRIORITIES.join(', ')}`);
  }
  return value;
}

/**
 * Validate one task workflow. Matching is exact on purpose: `'Quick'` is not a
 * mode, and silently casing it would hide a caller that sends the wrong value.
 */
function validateWorkflow(value, fallback = DEFAULT_WORKFLOW) {
  if (value === undefined || value === null) return fallback;
  if (!WORKFLOWS.includes(value)) {
    throw new BoardError('invalid_workflow', `Task workflow must be one of ${WORKFLOWS.join(', ')}`);
  }
  return value;
}

/** Validate one task source. */
function validateSource(value, fallback = 'user') {
  if (value === undefined || value === null) return fallback;
  if (!SOURCES.includes(value)) {
    throw new BoardError('invalid_source', `Task source must be one of ${SOURCES.join(', ')}`);
  }
  return value;
}

/** Validate the provenance reference of an automatically created task. */
function validateSourceRef(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BoardError('invalid_source_ref', 'sourceRef must be a string when provided');
  }
  const sourceRef = value.trim();
  if (sourceRef === '') return null;
  return clampText(sourceRef, MAX_SOURCE_REF);
}

function normalizeTimestamp(value, fallback = EPOCH_ISO) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

/**
 * Normalize a stored done override. An override only means anything on a done
 * task; a record left behind after the task was reopened is dropped, which keeps
 * the persisted invariant "doneOverride exists exactly while a forced done holds".
 */
function normalizeDoneOverride(raw, status) {
  if (status !== 'done' || !isRecord(raw)) return null;
  const reason = typeof raw.reason === 'string'
    ? raw.reason.replace(/\s+/gu, ' ').trim()
    : '';
  if (reason === '') return null;
  return {
    at: normalizeTimestamp(raw.at),
    reason: clampText(reason, MAX_OVERRIDE_REASON),
  };
}

/**
 * Coerce the stored isolation fields into one consistent triple (P4.1). A
 * worktree needs an absolute path, a branch and `isolation: 'worktree'`; a
 * shared workspace keeps no worktree path. Inconsistent stored data is dropped
 * rather than trusted, so the UI cannot claim an isolation that does not exist.
 */
function normalizeIsolationFields(raw) {
  const source = isRecord(raw) ? raw : {};
  const isolation = ISOLATIONS.includes(source.isolation) ? source.isolation : null;
  if (isolation !== 'worktree') {
    return {
      worktree: null,
      branch: null,
      isolation: isolation === 'workspace' ? 'workspace' : null,
    };
  }
  const worktree = typeof source.worktree === 'string' ? source.worktree.trim() : '';
  const branch = typeof source.branch === 'string' ? source.branch.trim() : '';
  if (worktree === ''
    || worktree.length > MAX_WORKTREE_PATH
    || !isAbsolute(worktree)
    || branch === ''
    || branch.length > MAX_TASK_BRANCH
    || !TASK_BRANCH_PATTERN.test(branch)) {
    return { worktree: null, branch: null, isolation: null };
  }
  return { worktree, branch, isolation: 'worktree' };
}

function normalizeTask(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  if (typeof raw.title !== 'string' || raw.title.trim() === '') return null;
  const title = clampText(raw.title.trim(), MAX_TITLE);
  const createdAt = normalizeTimestamp(raw.createdAt);
  const status = STATUSES.includes(raw.status) ? raw.status : 'todo';
  // `doneAt` exists exactly while a task is done; `reopenedCount` survives a
  // reopen because it is the history that the metrics report.
  const doneAt = status === 'done' && typeof raw.doneAt === 'string' && raw.doneAt.trim() !== ''
    ? raw.doneAt.trim()
    : null;
  const reopenedCount = Number.isInteger(raw.reopenedCount) && raw.reopenedCount >= 0 ? raw.reopenedCount : 0;
  const isolationFields = normalizeIsolationFields(raw);
  const plan = normalizePlan(raw.plan);
  return {
    id: raw.id,
    projectId: typeof raw.projectId === 'string' && raw.projectId !== '' ? raw.projectId : INBOX_ID,
    projectTitle: typeof raw.projectTitle === 'string' ? clampText(raw.projectTitle, MAX_TITLE) : '',
    title,
    notes: typeof raw.notes === 'string' ? clampText(raw.notes, MAX_NOTES) : '',
    description: normalizeDescription(raw.description),
    plan,
    planApproved: plan !== null && raw.planApproved === true,
    workLog: normalizeWorkLog(raw.workLog),
    status,
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'normal',
    workflow: WORKFLOWS.includes(raw.workflow) ? raw.workflow : DEFAULT_WORKFLOW,
    lane: LANES.includes(raw.lane) ? raw.lane : DEFAULT_LANE,
    laneSource: raw.laneSource === 'user' ? 'user' : DEFAULT_LANE_SOURCE,
    source: SOURCES.includes(raw.source) ? raw.source : 'user',
    sourceRef: typeof raw.sourceRef === 'string' && raw.sourceRef.trim() !== ''
      ? clampText(raw.sourceRef.trim(), MAX_SOURCE_REF)
      : null,
    sessionId: typeof raw.sessionId === 'string' && raw.sessionId.trim() !== ''
      ? clampText(raw.sessionId.trim(), MAX_SESSION_ID)
      : null,
    ...isolationFields,
    mergeGroup: normalizeMergeGroup(raw.mergeGroup),
    modelSelection: normalizeModelSelection(raw.modelSelection),
    attachments: normalizeAttachments(raw.attachments),
    lastTest: normalizeTest(raw.lastTest),
    verdict: publicVerdict(raw.verdict),
    commit: normalizeCommit(raw.commit),
    guard: publicGuard(raw.guard),
    issue: normalizeIssue(raw.issue),
    doneOverride: normalizeDoneOverride(raw.doneOverride, status),
    dueAt: normalizeDueAt(raw.dueAt),
    dod: normalizeDod(raw.dod),
    summary: normalizeSummary(raw.summary),
    doneAt,
    reopenedCount,
    createdAt,
    updatedAt: normalizeTimestamp(raw.updatedAt, createdAt),
  };
}

function normalizeAnalysisItem(raw) {
  if (!isRecord(raw)) return null;
  const title = typeof raw.title === 'string' ? clampText(raw.title.trim(), MAX_ANALYSIS_TEXT) : '';
  if (title === '') return null;
  const status = raw.status === 'accepted' || raw.status === 'dismissed' ? raw.status : 'open';
  return {
    id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : randomUUID(),
    title,
    reason: typeof raw.reason === 'string' ? clampText(raw.reason.trim(), MAX_ANALYSIS_TEXT) : '',
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'normal',
    kind: ANALYSIS_KINDS.includes(raw.kind) ? raw.kind : 'next',
    status,
    taskId: typeof raw.taskId === 'string' && raw.taskId !== '' ? raw.taskId : null,
  };
}

const RELEASE_BLOCKER_CODES = ['commit_missing', 'commit_not_on_main', 'commit_unverified'];

/** Bounded reader for the deterministic release gate's blocked-card list. */
function normalizeReleaseBlockers(raw) {
  if (!Array.isArray(raw)) return [];
  const list = [];
  for (const entry of raw) {
    if (list.length >= MAX_RELEASE_BLOCKERS) break;
    if (!isRecord(entry)) continue;
    const title = typeof entry.title === 'string' ? clampText(entry.title.trim(), MAX_ANALYSIS_TEXT) : '';
    if (title === '') continue;
    list.push({
      id: typeof entry.id === 'string' ? clampText(entry.id, MAX_ANALYSIS_TEXT) : '',
      title,
      commit: normalizeCommit(entry.commit),
      code: RELEASE_BLOCKER_CODES.includes(entry.code) ? entry.code : 'commit_unverified',
    });
  }
  return list;
}

function normalizeAnalysis(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .map(normalizeAnalysisItem)
    .filter(item => item !== null)
    .slice(0, MAX_ANALYSIS_ITEMS);
  return {
    id: raw.id,
    projectId: typeof raw.projectId === 'string' && raw.projectId !== '' ? raw.projectId : null,
    projectTitle: typeof raw.projectTitle === 'string' && raw.projectTitle !== '' ? raw.projectTitle : null,
    createdAt: normalizeTimestamp(raw.createdAt),
    model: typeof raw.model === 'string' && raw.model !== '' ? raw.model : null,
    summary: typeof raw.summary === 'string' ? clampText(raw.summary, MAX_SUMMARY) : '',
    parsed: raw.parsed === true,
    mode: ANALYSIS_MODES.includes(raw.mode) ? raw.mode : 'audit',
    verdict: ANALYSIS_VERDICTS.includes(raw.verdict) ? raw.verdict : null,
    digest: raw.digest === true,
    filtered: normalizeFiltered(raw.filtered),
    filteredDone: Number.isInteger(raw.filteredDone) && raw.filteredDone > 0
      ? Math.trunc(raw.filteredDone)
      : 0,
    capacityBlocked: Number.isInteger(raw.capacityBlocked) && raw.capacityBlocked > 0
      ? Math.trunc(raw.capacityBlocked)
      : 0,
    backlogLimit: Number.isInteger(raw.backlogLimit)
      && raw.backlogLimit >= MIN_AI_BACKLOG_LIMIT
      && raw.backlogLimit <= MAX_AI_BACKLOG_LIMIT
      ? raw.backlogLimit
      : null,
    items,
    releaseBlockers: normalizeReleaseBlockers(raw.releaseBlockers),
  };
}

/**
 * Validate a parsed state document. Structural damage throws `state_corrupt`
 * so the store can refuse to overwrite the file; individual malformed rows are
 * dropped instead, because one bad row must not make the whole board unusable.
 */
export function normalizeState(raw) {
  if (!isRecord(raw)) {
    throw new BoardError('state_corrupt', 'Task board state must be a JSON object');
  }
  if (raw.version !== 1) {
    throw new BoardError('state_corrupt', `Unsupported task board state version: ${String(raw.version)}`);
  }
  if (!Array.isArray(raw.tasks)) {
    throw new BoardError('state_corrupt', 'Task board state is missing the tasks array');
  }
  if (!Array.isArray(raw.analyses)) {
    throw new BoardError('state_corrupt', 'Task board state is missing the analyses array');
  }
  const projectTitles = {};
  if (isRecord(raw.projectTitles)) {
    for (const [id, title] of Object.entries(raw.projectTitles)) {
      if (id !== '' && typeof title === 'string' && title !== '') projectTitles[id] = clampText(title, MAX_TITLE);
    }
  }
  return {
    version: 1,
    revision: Number.isInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
    settings: normalizeSettings(raw.settings),
    ui: normalizeUi(raw.ui),
    lastDigestAt: typeof raw.lastDigestAt === 'string' && raw.lastDigestAt.trim() !== ''
      ? raw.lastDigestAt.trim()
      : null,
    tasks: raw.tasks.map(normalizeTask).filter(task => task !== null),
    analyses: raw.analyses.map(normalizeAnalysis).filter(analysis => analysis !== null).slice(0, MAX_ANALYSES),
    projectTitles,
  };
}

/** Normalize a workspace list without letting one odd registry row break a read. */
export function normalizeWorkspaces(workspaces) {
  if (!Array.isArray(workspaces)) return [];
  const seen = new Set();
  const list = [];
  for (const workspace of workspaces) {
    if (!isRecord(workspace)) continue;
    if (typeof workspace.id !== 'string' || workspace.id === '') continue;
    if (typeof workspace.title !== 'string' || workspace.title === '') continue;
    if (seen.has(workspace.id)) continue;
    seen.add(workspace.id);
    list.push({
      id: workspace.id,
      title: clampText(workspace.title, MAX_TITLE),
      path: typeof workspace.path === 'string' && workspace.path !== '' ? workspace.path : null,
    });
  }
  return list;
}

/** Find one task or throw `task_not_found`. */
function findTask(state, id) {
  const task = state.tasks.find(candidate => candidate.id === id);
  if (task === undefined) {
    throw new BoardError('task_not_found', `Task not found: ${String(id)}`);
  }
  return task;
}

/** Find one analysis or throw `analysis_not_found`. */
function findAnalysis(state, id) {
  const analysis = state.analyses.find(candidate => candidate.id === id);
  if (analysis === undefined) {
    throw new BoardError('analysis_not_found', `Analysis not found: ${String(id)}`);
  }
  return analysis;
}

/** Append one validated task and bump the revision. */
export function createTask(state, input, options = {}) {
  const title = validateTitle(input?.title);
  const notes = validateNotes(input?.notes);
  const status = validateStatus(input?.status, 'todo');
  const priority = validatePriority(input?.priority, 'normal');
  const source = validateSource(input?.source, 'user');
  const projectId = typeof input?.projectId === 'string' && input.projectId.trim() !== ''
    ? input.projectId.trim()
    : INBOX_ID;
  const rawProjectTitle = projectId === INBOX_ID ? INBOX_TITLE : (input?.projectTitle ?? '');
  if (projectId !== INBOX_ID && typeof rawProjectTitle !== 'string') {
    throw new BoardError('invalid_project', 'projectTitle must be a string');
  }
  const projectTitle = projectId === INBOX_ID ? INBOX_TITLE : clampText(String(rawProjectTitle).trim(), MAX_TITLE);
  const explicitLane = validateLaneInput(input?.lane);
  const lane = explicitLane ?? triageLane({
    title,
    notes,
    projectTitle,
    projectPath: typeof input?.projectPath === 'string' ? input.projectPath : '',
  });
  const now = options.now ?? new Date().toISOString();
  const task = {
    id: options.id ?? randomUUID(),
    projectId,
    projectTitle,
    title,
    notes,
    description: validateDescription(input?.description),
    plan: validatePlan(input?.plan),
    planApproved: false,
    workLog: [],
    status,
    priority,
    workflow: validateWorkflow(input?.workflow),
    lane,
    laneSource: explicitLane === null ? DEFAULT_LANE_SOURCE : 'user',
    source,
    sourceRef: validateSourceRef(input?.sourceRef),
    sessionId: null,
    worktree: null,
    branch: null,
    isolation: null,
    mergeGroup: validateMergeGroup(input?.mergeGroup),
    modelSelection: validateModelSelection(input?.modelSelection),
    attachments: validateAttachments(input?.attachments),
    lastTest: null,
    verdict: null,
    commit: null,
    guard: null,
    issue: null,
    // Creating a task directly as done is an explicit backfill: it records the
    // same override a forced transition would, but the gate does not apply.
    doneOverride: status === 'done' ? { at: now, reason: DONE_BACKFILL_REASON } : null,
    dueAt: validateDueAt(input?.dueAt),
    dod: [],
    summary: null,
    doneAt: status === 'done' ? now : null,
    reopenedCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  state.tasks.push(task);
  if (projectId !== INBOX_ID && projectTitle !== '') state.projectTitles[projectId] = projectTitle;
  state.revision += 1;
  return task;
}

/**
 * Refuse done while a record gate is on and its record is missing or failed.
 * Both paths (normal and forced) call this one helper, so the two can never
 * drift on which artifact they require or which code they report.
 */
function assertReviewRecords(task, settings) {
  if (settings.verdictGate
    && !(isRecord(task.verdict) && task.verdict.result === 'pass')) {
    throw new BoardError(
      'verdict_required',
      'The verdict gate is on: an independent verifier must record a pass before this task is done',
      { id: task.id },
    );
  }
  if (settings.guardGate
    && !(isRecord(task.guard) && task.guard.result === 'pass')) {
    throw new BoardError(
      'guard_required',
      'The guard gate is on: record a passing lane guard before this task is done',
      { id: task.id },
    );
  }
}

/** Validate the reason attached to a forced done transition. */
function validateOverrideReason(value) {
  if (typeof value !== 'string') {
    throw new BoardError('invalid_reason', 'A forced done transition requires a non-empty reason');
  }
  const reason = value.replace(/\s+/gu, ' ').trim();
  if (reason === '') {
    throw new BoardError('invalid_reason', 'A forced done transition requires a non-empty reason');
  }
  if (reason.length > MAX_OVERRIDE_REASON) {
    throw new BoardError('invalid_reason', `The override reason must be at most ${MAX_OVERRIDE_REASON} characters`);
  }
  return reason;
}

/**
 * The single status-transition helper. Every path that can mark a task done
 * goes through here, so the verification gate, the Definition-of-Done gate,
 * the WIP limit and the recorded override cannot drift between the RPC, the
 * agent tool, session linking, and GitHub reconciliation.
 *
 * - A non-done target is always allowed, except that a `→ doing` transition is
 *   refused with `wip_limit` when the board's WIP limit is already reached.
 *   There is deliberately no force bypass: the user raises the limit instead.
 * - A `done` target needs `lastTest.result === 'pass'` FIRST, then a complete
 *   Definition-of-Done checklist, then (when the `verdictGate` setting is on) a
 *   recorded pass verdict from the independent verifier, then (when the
 *   `guardGate` setting is on) a recorded pass guard from the lane's checks.
 *   `force: true` plus a non-empty bounded `reason` records an explicit
 *   override of the test and DoD gates; it cannot override the verdict and
 *   guard records, because those say work happened that a reason cannot make
 *   true.
 * - A done → done call is a no-op and needs no gate.
 * - Entering done stamps `doneAt`; leaving done clears it and increments
 *   `reopenedCount`.
 *
 * Bumps `revision` and `updatedAt` only on a real transition.
 */
export function applyStatusChange(state, task, status, options = {}) {
  if (options.force !== undefined && typeof options.force !== 'boolean') {
    throw new BoardError('invalid_force', 'force must be a boolean');
  }
  const force = options.force === true;
  const next = validateStatus(status, task.status);
  const now = options.now ?? new Date().toISOString();
  if (next === task.status) return task;
  // force/reason only mean something for a transition into done. Check this
  // before the WIP gate so a misuse reports invalid_force, not a stale limit.
  if (force && next !== 'done') {
    throw new BoardError('invalid_force', 'force is only valid for a transition into done');
  }
  if (next === 'doing') {
    const limit = normalizeSettings(state.settings).wipLimit;
    if (limit !== null) {
      const doing = state.tasks.filter(candidate => candidate !== task && candidate.status === 'doing').length;
      if (doing >= limit) {
        throw new BoardError(
          'wip_limit',
          `WIP limit is ${limit}; ${doing} other task${doing === 1 ? ' is' : 's are'} already in progress`,
          { limit, doing },
        );
      }
    }
  }
  if (next === 'done') {
    const settings = normalizeSettings(state.settings);
    if (force) {
      const reason = validateOverrideReason(options.reason);
      // The verifier and guard records are evidence, not a permission: force
      // accepts a missing test or an open DoD, never a review nobody did.
      assertReviewRecords(task, settings);
      task.status = 'done';
      task.doneOverride = { at: now, reason };
    } else {
      if (!(isRecord(task.lastTest) && task.lastTest.result === 'pass')) {
        throw new BoardError(
          'verification_required',
          'Marking a task done requires a passing verification; record a pass, or force the override with a reason',
          { id: task.id },
        );
      }
      const dod = Array.isArray(task.dod) ? task.dod : [];
      const open = dod.filter(item => item.done !== true).length;
      if (open > 0) {
        throw new BoardError(
          'dod_incomplete',
          `${open} of ${dod.length} Definition-of-Done items are still open`,
          { id: task.id, open, total: dod.length },
        );
      }
      // The order is deliberate: a task that never ran its tests reports that
      // first, then the DoD, then the reviewer, then the guard.
      assertReviewRecords(task, settings);
      task.status = 'done';
      task.doneOverride = null;
    }
    task.doneAt = now;
  } else {
    if (task.status === 'done') {
      const reopened = Number.isInteger(task.reopenedCount) && task.reopenedCount >= 0 ? task.reopenedCount : 0;
      task.reopenedCount = reopened + 1;
      task.doneAt = null;
      // A verdict, a guard and a landed commit each describe one completion.
      // Leaving done invalidates all three, so a re-done task needs fresh
      // records instead of inheriting the previous completion's evidence.
      task.verdict = null;
      task.guard = null;
      task.commit = null;
    }
    task.status = next;
    task.doneOverride = null;
  }
  task.updatedAt = now;
  state.revision += 1;
  return task;
}

/**
 * Close an auto-created dependency-bump card whose PR merged to main and whose
 * merge commit is on origin/main. This is deliberately a deterministic close,
 * not the forced done path: like the done-backfill exception on creation, an
 * automation-owned bot/bump card has no human author work to review, and
 * requiring a test/DoD/verdict/guard record for it recreates the stale-card
 * noise the guard removes. The landed commit is linked and the merge
 * observation is recorded as an automated pass.
 *
 * @param {object} state the board state
 * @param {object} task the task to close
 * @param {{ commit?: string, reason?: string, now?: string }} [options]
 */
export function closeTaskForMergedPullRequest(state, task, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const commit = validateCommit(options.commit);
  if (commit === null) {
    throw new BoardError('invalid_commit', 'A merged PR close requires the landed merge commit');
  }
  if (task.status === 'done') return task;
  const reason = options.reason === undefined ? DONE_PR_MERGED_REASON : validateOverrideReason(options.reason);
  task.commit = commit;
  task.lastTest = {
    at: now,
    result: 'pass',
    kind: 'automated',
    note: `GitHub PR merged to main as ${commit.slice(0, 7)}`,
  };
  task.status = 'done';
  task.doneOverride = { at: now, reason };
  task.doneAt = now;
  task.updatedAt = now;
  state.revision += 1;
  return task;
}

/**
 * Apply a validated patch to one task. Unknown patch fields are ignored here;
 * the RPC layer is the boundary that rejects them. Returns the task and bumps
 * the revision only when a value actually changed.
 *
 * `options.force` / `options.reason` are forwarded to `applyStatusChange`; they
 * are consulted only for an actual status transition (a no-op needs no gate).
 */
export function updateTask(state, id, patch, options = {}) {
  const task = findTask(state, id);
  const source = isRecord(patch) ? patch : {};
  const now = options.now ?? new Date().toISOString();
  const next = {};
  if (Object.hasOwn(source, 'title')) {
    const title = validateTitle(source.title);
    if (title !== task.title) next.title = title;
  }
  if (Object.hasOwn(source, 'notes')) {
    const notes = validateNotes(source.notes);
    if (notes !== task.notes) next.notes = notes;
  }
  if (Object.hasOwn(source, 'description')) {
    const description = validateDescription(source.description);
    if (description !== task.description) next.description = description;
  }
  if (Object.hasOwn(source, 'plan')) {
    const plan = validatePlan(source.plan);
    if (plan !== task.plan) {
      next.plan = plan;
      // Any plan edit invalidates a previous approval; approve again explicitly.
      next.planApproved = false;
    }
  }
  if (Object.hasOwn(source, 'planApproved')) {
    if (typeof source.planApproved !== 'boolean') {
      throw new BoardError('invalid_plan_approval', 'planApproved must be a boolean');
    }
    const plan = Object.hasOwn(next, 'plan') ? next.plan : task.plan;
    if (source.planApproved && plan === null) {
      throw new BoardError('invalid_plan_approval', 'A plan must be recorded before it can be approved');
    }
    if (source.planApproved !== (task.planApproved === true)) next.planApproved = source.planApproved;
  }
  if (Object.hasOwn(source, 'priority')) {
    const priority = validatePriority(source.priority, task.priority);
    if (priority !== task.priority) next.priority = priority;
  }
  if (Object.hasOwn(source, 'workflow')) {
    const workflow = validateWorkflow(source.workflow, task.workflow);
    if (workflow !== task.workflow) next.workflow = workflow;
  }
  if (Object.hasOwn(source, 'lane')) {
    const lane = validateLane(source.lane);
    if (lane !== task.lane) next.lane = lane;
    // A person picking (or confirming) a lane makes it authoritative, so a later
    // title edit cannot silently re-triage it. A no-op lane still flips the
    // source from auto to user.
    if (task.laneSource !== 'user') next.laneSource = 'user';
  }
  if (Object.hasOwn(source, 'dueAt')) {
    const dueAt = validateDueAt(source.dueAt);
    if (dueAt !== task.dueAt) next.dueAt = dueAt;
  }
  if (Object.hasOwn(source, 'mergeGroup')) {
    const mergeGroup = validateMergeGroup(source.mergeGroup);
    if (mergeGroup !== task.mergeGroup) next.mergeGroup = mergeGroup;
  }
  if (Object.hasOwn(source, 'commit')) {
    const commit = validateCommit(source.commit);
    if (commit !== task.commit) next.commit = commit;
  }
  // Apply the status first: a refused done transition throws before any other
  // field of the same patch is visible, so one patch is all-or-nothing.
  let statusChanged = false;
  if (Object.hasOwn(source, 'status')) {
    const status = validateStatus(source.status, task.status);
    const before = state.revision;
    applyStatusChange(state, task, status, { force: options.force, reason: options.reason, now });
    statusChanged = state.revision !== before;
  }
  if (Object.keys(next).length > 0) {
    Object.assign(task, next);
    if (!statusChanged) {
      task.updatedAt = now;
      state.revision += 1;
    }
  }
  return task;
}

/** Remove one task and bump the revision. */
export function deleteTask(state, id) {
  const task = findTask(state, id);
  state.tasks.splice(state.tasks.indexOf(task), 1);
  state.revision += 1;
  return { deleted: true, id: task.id };
}

/**
 * Link one task to a chat session. A task that has not started yet moves to
 * `doing`, because a chat working on it means the work has started. The
 * promotion goes through the shared status helper so there is exactly one
 * status-transition path in this module.
 */
export function linkTaskSession(state, id, sessionId, options = {}) {
  const task = findTask(state, id);
  const value = validateSessionId(sessionId);
  const promote = task.status === 'todo';
  if (task.sessionId === value && !promote) return task;
  const now = options.now ?? new Date().toISOString();
  // Promote first: the WIP limit can refuse the transition, and a refused
  // transition must not leave an unpersisted session id on the task.
  if (promote) {
    applyStatusChange(state, task, 'doing', { now });
  }
  task.sessionId = value;
  if (!promote) {
    task.updatedAt = now;
    state.revision += 1;
  }
  return task;
}

/**
 * Replace how one task's chat reaches its project (DESIGN-V3-P4 §P4.1). The
 * three fields move together: `worktree` isolation carries an absolute path and
 * a branch, `workspace` carries neither, and `null` is a task whose chat has not
 * started on a project path yet. The setter is strict; `normalizeTask` is the
 * forgiving reader for a stored document.
 */
export function setTaskIsolation(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const source = isRecord(input) ? input : {};
  const isolation = source.isolation === undefined || source.isolation === null ? null : source.isolation;
  if (isolation !== null && !ISOLATIONS.includes(isolation)) {
    throw new BoardError('invalid_isolation', `isolation must be one of ${ISOLATIONS.join(', ')} or null`);
  }
  const rawWorktree = source.worktree === undefined || source.worktree === null ? null : source.worktree;
  const rawBranch = source.branch === undefined || source.branch === null ? null : source.branch;
  let worktree = null;
  let branch = null;
  if (isolation === 'worktree') {
    if (typeof rawWorktree !== 'string') {
      throw new BoardError('invalid_worktree', 'A worktree isolation needs an absolute worktree path');
    }
    worktree = rawWorktree.trim();
    if (worktree === '' || worktree.length > MAX_WORKTREE_PATH || !isAbsolute(worktree)) {
      throw new BoardError('invalid_worktree', `worktree must be an absolute path of at most ${MAX_WORKTREE_PATH} characters`);
    }
    if (typeof rawBranch !== 'string') {
      throw new BoardError('invalid_branch', 'A worktree isolation needs a branch name');
    }
    branch = rawBranch.trim();
    if (branch === '' || branch.length > MAX_TASK_BRANCH || !TASK_BRANCH_PATTERN.test(branch)) {
      throw new BoardError('invalid_branch', `branch must be a safe branch name of at most ${MAX_TASK_BRANCH} characters`);
    }
  } else if (rawWorktree !== null || rawBranch !== null) {
    throw new BoardError('invalid_isolation', 'A worktree path and branch need isolation "worktree"');
  }
  if (task.worktree === worktree && task.branch === branch && task.isolation === isolation) return task;
  task.worktree = worktree;
  task.branch = branch;
  task.isolation = isolation;
  task.updatedAt = options.now ?? new Date().toISOString();
  state.revision += 1;
  return task;
}

/** Record the last verification of one task (automated or manual). */
export function recordTaskTest(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const lastTest = {
    at: options.now ?? new Date().toISOString(),
    result: validateTestResult(input?.result),
    kind: validateTestKind(input?.kind),
  };
  const note = validateTestNote(input?.note);
  if (note !== '') lastTest.note = note;
  task.lastTest = lastTest;
  task.updatedAt = lastTest.at;
  state.revision += 1;
  return task;
}

/**
 * Append one compact work-log entry to a task (HOST-WORK-LOG). The log is
 * append-only and newest last; empty text is invalid and writes nothing, while
 * an over-long note is clamped so a chat can keep logging without losing the
 * entry. Bumps `revision` and `updatedAt` exactly once per entry.
 *
 * @param {object} state the board state
 * @param {string} id task id
 * @param {{ text?: string, by?: string|null }} input
 * @param {{ now?: string }} [options]
 */
export function appendWorkLog(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const source = isRecord(input) ? input : {};
  if (typeof source.text !== 'string' || source.text.trim() === '') {
    throw new BoardError('invalid_work_log', 'Work log text must be a non-empty string');
  }
  if (source.by !== undefined && source.by !== null && typeof source.by !== 'string') {
    throw new BoardError('invalid_work_log', 'Work log by must be a string when provided');
  }
  const at = typeof options.now === 'string' && options.now.trim() !== ''
    ? normalizeWorkLogAt(options.now)
    : new Date().toISOString();
  const by = typeof source.by === 'string' ? source.by.trim() : '';
  const entry = {
    at,
    text: clampText(source.text.trim(), MAX_WORK_LOG_TEXT),
    by: by === '' ? null : clampText(by, MAX_WORK_LOG_BY),
  };
  const log = normalizeWorkLog(task.workLog);
  log.push(entry);
  if (log.length > MAX_WORK_LOG) log.splice(0, log.length - MAX_WORK_LOG);
  task.workLog = log;
  task.updatedAt = at;
  state.revision += 1;
  return task;
}

/**
 * Record the independent verifier's verdict on one task (DESIGN-V3-P3 §P3.1).
 * The board cannot prove who the caller is, so authorship is a protocol rule in
 * the brief and the tool description, not a host check. The stored record is
 * bounded and replaced as a whole; a failed validation writes nothing.
 *
 * @param {object} state the board state
 * @param {string} id task id
 * @param {{ result?: string, note?: string, sha?: string|null, by?: string }} input
 * @param {{ now?: string }} [options]
 */
export function recordTaskVerdict(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const verdict = validateVerdictInput(input);
  task.verdict = {
    result: verdict.result,
    note: verdict.note,
    sha: verdict.sha,
    at: options.now ?? new Date().toISOString(),
    by: verdict.by,
    source: 'agent',
  };
  task.updatedAt = task.verdict.at;
  state.revision += 1;
  return task;
}

/**
 * Record the guard the lane's checks ran after the workflow (DESIGN-V3-P3
 * §P3.2). The host never executes the guard itself: a repository owns its
 * commands, so this stores the recorded outcome that the done and merge gates
 * read. The RPC and the agent tool share this writer, so bounds and defaults
 * cannot drift between them.
 *
 * @param {object} state the board state
 * @param {string} id task id
 * @param {{ result?: string, checks?: Array<{name?: string, result?: string, note?: string}>, note?: string, by?: string }} input
 * @param {{ now?: string }} [options]
 */
export function recordTaskGuard(state, id, input = {}, options = {}) {
  const task = findTask(state, id);
  const guard = validateGuardInput(input);
  task.guard = {
    result: guard.result,
    checks: guard.checks.map(check => ({ ...check })),
    note: guard.note,
    at: options.now ?? new Date().toISOString(),
    by: guard.by,
    source: 'agent',
  };
  task.updatedAt = task.guard.at;
  state.revision += 1;
  return task;
}

/**
 * Replace or clear the GitHub issue link of one task. Returns the task and
 * bumps the revision only when the stored issue actually changed.
 */
export function setTaskIssue(state, id, issue) {
  const task = findTask(state, id);
  const next = issue === null || issue === undefined ? null : normalizeIssue(issue);
  if (issue !== null && issue !== undefined && next === null) {
    throw new BoardError('invalid_issue', 'Issue must be an object with a valid status, or null');
  }
  if (JSON.stringify(task.issue ?? null) === JSON.stringify(next)) return task;
  task.issue = next;
  state.revision += 1;
  return task;
}

/** Replace the whole Definition-of-Done checklist of one task. */
export function setDod(state, id, items, options = {}) {
  const task = findTask(state, id);
  if (!Array.isArray(items)) {
    throw new BoardError('invalid_dod', 'items must be an array of Definition-of-Done entries');
  }
  const next = [];
  const seen = new Set();
  const newId = typeof options.newId === 'function' ? options.newId : () => randomUUID();
  for (const entry of items) {
    if (next.length >= MAX_DOD_ITEMS) break;
    if (!isRecord(entry)) {
      throw new BoardError('invalid_dod', 'Each Definition-of-Done entry must be an object');
    }
    if (typeof entry.text !== 'string') {
      throw new BoardError('invalid_dod', 'Each Definition-of-Done entry needs a text string');
    }
    if (entry.done !== undefined && typeof entry.done !== 'boolean') {
      throw new BoardError('invalid_dod', 'done must be a boolean when provided');
    }
    const text = entry.text.replace(/\s+/gu, ' ').trim();
    if (text === '') continue;
    let itemId = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (itemId === '' || itemId.length > MAX_DOD_ID || seen.has(itemId)) itemId = newId(next.length);
    seen.add(itemId);
    next.push({ id: itemId, text: clampText(text, MAX_DOD_TEXT), done: entry.done === true });
  }
  const now = options.now ?? new Date().toISOString();
  const before = JSON.stringify(task.dod ?? []);
  if (before === JSON.stringify(next)) return task;
  task.dod = next;
  task.updatedAt = now;
  state.revision += 1;
  return task;
}

/** Merge the board settings: booleans plus the optional 1–20 WIP limit. */
export function setSettings(state, patch = {}) {
  const source = isRecord(patch) ? patch : {};
  const current = normalizeSettings(state.settings);
  const next = { ...current };
  for (const key of ['autoIssues', 'autoCiTasks', 'weeklyDigest', 'autoSummary', 'verdictGate', 'guardGate', 'worktreeChats', 'teamworkChats', 'autoComputerUse']) {
    if (!Object.hasOwn(source, key)) continue;
    if (typeof source[key] !== 'boolean') {
      throw new BoardError('invalid_settings', `${key} must be a boolean`);
    }
    next[key] = source[key];
  }
  if (Object.hasOwn(source, 'wipLimit')) {
    if (source.wipLimit === null) {
      next.wipLimit = null;
    } else if (Number.isInteger(source.wipLimit)
      && source.wipLimit >= MIN_WIP_LIMIT
      && source.wipLimit <= MAX_WIP_LIMIT) {
      next.wipLimit = source.wipLimit;
    } else {
      throw new BoardError(
        'invalid_settings',
        `wipLimit must be null or an integer from ${MIN_WIP_LIMIT} to ${MAX_WIP_LIMIT}`,
      );
    }
  }
  if (Object.hasOwn(source, 'aiBacklogLimit')) {
    if (!Number.isInteger(source.aiBacklogLimit)
      || source.aiBacklogLimit < MIN_AI_BACKLOG_LIMIT
      || source.aiBacklogLimit > MAX_AI_BACKLOG_LIMIT) {
      throw new BoardError(
        'invalid_settings',
        `aiBacklogLimit must be an integer from ${MIN_AI_BACKLOG_LIMIT} to ${MAX_AI_BACKLOG_LIMIT}`,
      );
    }
    next.aiBacklogLimit = source.aiBacklogLimit;
  }
  state.settings = next;
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    state.revision += 1;
  }
  return next;
}

/** Prepend one analysis, trim retention, and bump the revision. */
export function addAnalysis(state, input, options = {}) {
  const rawItems = Array.isArray(input?.items) ? input.items.slice(0, MAX_ANALYSIS_ITEMS) : [];
  const itemIds = Array.isArray(options.itemIds) ? [...options.itemIds] : [];
  const analysis = {
    id: options.id ?? randomUUID(),
    projectId: typeof input?.projectId === 'string' && input.projectId !== '' ? input.projectId : null,
    projectTitle: typeof input?.projectTitle === 'string' && input.projectTitle !== '' ? input.projectTitle : null,
    createdAt: options.now ?? new Date().toISOString(),
    model: typeof input?.model === 'string' && input.model !== '' ? input.model : null,
    summary: clampText(input?.summary ?? '', MAX_SUMMARY),
    parsed: input?.parsed === true,
    mode: ANALYSIS_MODES.includes(input?.mode) ? input.mode : 'audit',
    verdict: ANALYSIS_VERDICTS.includes(input?.verdict) ? input.verdict : null,
    digest: input?.digest === true,
    filtered: normalizeFiltered(input?.filtered),
    filteredDone: Number.isInteger(input?.filteredDone) && input.filteredDone > 0
      ? Math.trunc(input.filteredDone)
      : 0,
    capacityBlocked: Number.isInteger(input?.capacityBlocked) && input.capacityBlocked > 0
      ? Math.trunc(input.capacityBlocked)
      : 0,
    backlogLimit: Number.isInteger(input?.backlogLimit)
      && input.backlogLimit >= MIN_AI_BACKLOG_LIMIT
      && input.backlogLimit <= MAX_AI_BACKLOG_LIMIT
      ? input.backlogLimit
      : null,
    items: rawItems.map(item => ({
      id: itemIds.shift() ?? randomUUID(),
      title: clampText(item?.title ?? '', MAX_ANALYSIS_TEXT),
      reason: clampText(item?.reason ?? '', MAX_ANALYSIS_TEXT),
      priority: PRIORITIES.includes(item?.priority) ? item.priority : 'normal',
      kind: ANALYSIS_KINDS.includes(item?.kind) ? item.kind : 'next',
      status: 'open',
      taskId: null,
    })),
    releaseBlockers: normalizeReleaseBlockers(input?.releaseBlockers),
  };
  state.analyses.unshift(analysis);
  if (state.analyses.length > MAX_ANALYSES) state.analyses.length = MAX_ANALYSES;
  state.revision += 1;
  return analysis;
}

/**
 * Accept or dismiss one suggestion. Repeating an action is a no-op that returns
 * the existing task, so a double-click cannot mint a duplicate task.
 */
export function resolveSuggestion(state, analysisId, itemId, action, options = {}) {
  if (action !== 'accept' && action !== 'dismiss') {
    throw new BoardError('invalid_action', `Suggestion action must be "accept" or "dismiss", got ${String(action)}`);
  }
  const analysis = findAnalysis(state, analysisId);
  const item = analysis.items.find(candidate => candidate.id === itemId);
  if (item === undefined) {
    throw new BoardError('suggestion_not_found', `Suggestion not found: ${String(itemId)}`);
  }
  if (action === 'accept') {
    if (item.status === 'accepted') {
      const existing = item.taskId === null ? undefined : state.tasks.find(task => task.id === item.taskId);
      return existing === undefined ? { analysis } : { analysis, task: existing };
    }
    const task = createTask(state, {
      title: item.title,
      notes: item.reason,
      priority: item.priority,
      status: 'todo',
      source: 'ai',
      projectId: analysis.projectId ?? INBOX_ID,
      projectTitle: analysis.projectTitle ?? '',
    }, options);
    item.status = 'accepted';
    item.taskId = task.id;
    return { analysis, task };
  }
  if (item.status !== 'open') {
    // A dismissed item stays dismissed; an accepted one already produced its
    // task, so dismissing it afterwards must not hide that fact.
    return { analysis };
  }
  item.status = 'dismissed';
  state.revision += 1;
  return { analysis };
}

/** Resolve the display title for a project id from live workspaces, then stored fallbacks. */
export function resolveProjectTitle(state, workspaces, projectId) {
  if (projectId === INBOX_ID) return INBOX_TITLE;
  const live = normalizeWorkspaces(workspaces).find(workspace => workspace.id === projectId);
  if (live !== undefined) return live.title;
  const stored = state.projectTitles?.[projectId];
  return typeof stored === 'string' && stored !== '' ? stored : UNKNOWN_PROJECT_TITLE;
}

function countFor(tasks, projectId) {
  let open = 0;
  let done = 0;
  for (const task of tasks) {
    if (task.projectId !== projectId) continue;
    if (task.status === 'done') done += 1;
    else open += 1;
  }
  return { open, done, total: open + done };
}

/** Resolve one project's GitHub capability from the detector's map. */
function githubFor(githubByProject, projectId) {
  const entry = githubByProject instanceof Map
    ? githubByProject.get(projectId)
    : (isRecord(githubByProject) ? githubByProject[projectId] : undefined);
  return {
    available: isRecord(entry) && entry.available === true,
    slug: isRecord(entry) && typeof entry.slug === 'string' && entry.slug !== '' ? entry.slug : null,
  };
}

/** Inbox first, then live workspaces in registry order, each with open/done counts. */
function listProjects(state, workspaces, githubByProject) {
  const projects = [{
    id: INBOX_ID,
    title: INBOX_TITLE,
    path: null,
    kind: 'inbox',
    github: { available: false, slug: null },
    ...countFor(state.tasks, INBOX_ID),
  }];
  for (const workspace of normalizeWorkspaces(workspaces)) {
    projects.push({
      id: workspace.id,
      title: workspace.title,
      path: workspace.path,
      kind: 'workspace',
      github: githubFor(githubByProject, workspace.id),
      ...countFor(state.tasks, workspace.id),
    });
  }
  return projects;
}

function compareNewestFirst(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Assemble the JSON value returned by the `snapshot` RPC endpoint. */

/** Backlog rows are derived from retained analyses + tasks, not a second source of truth. */
export const MAX_BACKLOG = 200;

const SUGGESTION_STOPWORDS = new Set((
  'a an and are as at be been but by can could did do does for from had has have if in into is it '
  + 'its just more most need needs new no not of on one or our out should so than that the their '
  + 'them then there these they this those to too up use used via was we were what when where which '
  + 'while who why will with without would you your '
  + 'а без бы в во вот все всё вы где да даже для до его ее её если есть еще ещё же за и или из к '
  + 'как кода кого когда кто ли либо мне может можно мы на надо наш не нет ни но нужно о об от по '
  + 'под при с со так также такой там те тем то того тоже той только тот тут у уже хотя чего чей чем '
  + 'что чтобы эта эти это этого этой этом этот я проект проекта проекте задачу задача задачи задач'
).split(/\s+/).filter(Boolean));

function suggestionTokens(text) {
  const words = String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(word => word.length >= 3 && !SUGGESTION_STOPWORDS.has(word));
  const stemmed = words.map((word) => {
    if (word.length > 5 && /ing$/u.test(word)) return word.slice(0, -3);
    if (word.length > 4 && /ed$/u.test(word)) return word.slice(0, -2);
    if (word.length > 4 && /es$/u.test(word)) return word.slice(0, -2);
    if (word.length > 4 && /s$/u.test(word)) return word.slice(0, -1);
    if (word.length > 5 && /tions?$/u.test(word)) return word.slice(0, -4);
    return word;
  });
  return [...new Set(stemmed)];
}

/**
 * Textual near-duplicate test for AI suggestions. It is deliberately
 * deterministic and explainable: the same issue worded differently should
 * collapse, while two different issues that share a common noun should not.
 */
export function isSimilarSuggestion(left, right) {
  const a = suggestionTokens(left);
  const b = suggestionTokens(right);
  if (a.length === 0 || b.length === 0) return false;
  if (a.join(' ') === b.join(' ')) return true;
  const setB = new Set(b);
  const overlap = a.filter(word => setB.has(word)).length;
  if (overlap === 0) return false;
  const union = a.length + b.length - overlap;
  const jaccard = overlap / union;
  const containment = overlap / Math.min(a.length, b.length);
  if (Math.min(a.length, b.length) <= 2) return containment === 1 && jaccard >= 0.5;
  return jaccard >= 0.55 || containment >= 0.8;
}

function findSimilarTask(tasks, projectId, title) {
  const scoped = projectId === null ? tasks : tasks.filter(task => task.projectId === projectId);
  const wanted = suggestionTokens(title).join(' ');
  if (wanted !== '') {
    const exact = scoped.find(task => suggestionTokens(task.title).join(' ') === wanted);
    if (exact !== undefined) return exact;
  }
  const similar = scoped.filter(task => isSimilarSuggestion(task.title, title));
  const active = similar.find(task => task.status !== 'done');
  if (active !== undefined) return active;
  if (similar[0] !== undefined) return similar[0];
  // A completed task's title may be broader than the work its summary records;
  // the completion note is the second chance to recognize it as already done.
  const bySummary = scoped.filter(task => task.status === 'done'
    && task.summary !== null
    && typeof task.summary === 'object'
    && typeof task.summary.what === 'string'
    && isSimilarSuggestion(task.summary.what, title));
  return bySummary[0] ?? null;
}

/**
 * Build the compact AI backlog: every retained analysis contributes its
 * suggestions, near-duplicates collapse to one row, and rows are reconciled
 * against the tasks (open → On board, done → Done). The latest card is only a
 * view; this list is what survives a new review.
 */
export function buildBacklog(state) {
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const analyses = Array.isArray(state?.analyses) ? state.analyses : [];
  const entries = [];
  for (const analysis of analyses) {
    const projectId = analysis.projectId ?? null;
    for (const item of analysis.items) {
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (title === '') continue;
      let entry = entries.find(candidate => candidate.projectId === projectId
        && isSimilarSuggestion(candidate.title, title));
      if (entry === undefined) {
        entry = {
          analysisId: analysis.id,
          itemId: item.id,
          openAnalysisId: null,
          openItemId: null,
          canonicalAccepted: false,
          canonicalOpen: false,
          projectId,
          projectTitle: analysis.projectTitle ?? (projectId === null ? 'All projects' : ''),
          title,
          reason: item.reason ?? '',
          priority: PRIORITIES.includes(item.priority) ? item.priority : 'normal',
          kind: ANALYSIS_KINDS.includes(item.kind) ? item.kind : 'next',
          taskId: null,
          firstSeenAt: analysis.createdAt ?? null,
          lastSeenAt: analysis.createdAt ?? null,
          seenCount: 1,
          sourceMode: ANALYSIS_MODES.includes(analysis.mode) ? analysis.mode : 'audit',
          accepted: false,
          dismissed: false,
        };
        entries.push(entry);
      } else {
        entry.seenCount += 1;
        if (entry.lastSeenAt === null || (analysis.createdAt ?? '') > entry.lastSeenAt) {
          entry.lastSeenAt = analysis.createdAt ?? entry.lastSeenAt;
        }
      }
      if (item.status === 'accepted') {
        entry.accepted = true;
        if (item.taskId !== null && item.taskId !== undefined) entry.taskId = item.taskId;
        if (!entry.canonicalAccepted) {
          entry.canonicalAccepted = true;
          entry.analysisId = analysis.id;
          entry.itemId = item.id;
        }
      } else if (item.status === 'dismissed') {
        entry.dismissed = true;
      } else {
        if (entry.openAnalysisId === null) {
          entry.openAnalysisId = analysis.id;
          entry.openItemId = item.id;
        }
        if (!entry.canonicalAccepted && !entry.canonicalOpen) {
          entry.canonicalOpen = true;
          entry.analysisId = analysis.id;
          entry.itemId = item.id;
        }
      }
    }
  }
  const rows = [];
  for (const entry of entries) {
    let task = entry.taskId === null
      ? null
      : tasks.find(candidate => candidate.id === entry.taskId) ?? null;
    if (task === null) task = findSimilarTask(tasks, entry.projectId, entry.title);
    let status;
    if (task !== null) {
      status = task.status === 'done' ? 'done' : 'on_board';
    } else if (entry.accepted) {
      status = 'idea';
    } else if (entry.dismissed) {
      status = 'dismissed';
    } else {
      status = 'idea';
    }
    const addable = task === null && entry.accepted && entry.openAnalysisId !== null
      ? { analysisId: entry.openAnalysisId, itemId: entry.openItemId }
      : { analysisId: entry.analysisId, itemId: entry.itemId };
    rows.push({
      id: `${addable.analysisId}:${addable.itemId}`,
      analysisId: addable.analysisId,
      itemId: addable.itemId,
      projectId: entry.projectId,
      projectTitle: entry.projectTitle,
      title: entry.title,
      reason: entry.reason,
      priority: entry.priority,
      kind: entry.kind,
      status,
      taskId: task === null ? null : task.id,
      taskTitle: task === null ? null : task.title,
      taskStatus: task === null ? null : task.status,
      firstSeenAt: entry.firstSeenAt,
      lastSeenAt: entry.lastSeenAt,
      seenCount: entry.seenCount,
      sourceMode: entry.sourceMode,
    });
  }
  const order = { idea: 0, on_board: 1, done: 2, dismissed: 3 };
  rows.sort((left, right) => {
    const byStatus = order[left.status] - order[right.status];
    if (byStatus !== 0) return byStatus;
    const byPriority = PRIORITIES.indexOf(right.priority) - PRIORITIES.indexOf(left.priority);
    if (byPriority !== 0) return byPriority;
    return String(right.lastSeenAt ?? '').localeCompare(String(left.lastSeenAt ?? ''));
  });
  // Keep the active queue small: at most the configured number of active rows
  // per project, counting tasks already on the board. Overflow stays visible in
  // the Archive instead of piling new ideas on top of unfinished work.
  const limit = normalizeSettings(state?.settings).aiBacklogLimit;
  const buckets = new Map();
  for (const row of rows) {
    if (row.status !== 'idea' && row.status !== 'on_board') continue;
    let bucket = buckets.get(row.projectId);
    if (bucket === undefined) {
      bucket = { onBoard: 0, ideas: [] };
      buckets.set(row.projectId, bucket);
    }
    if (row.status === 'on_board') bucket.onBoard += 1;
    else bucket.ideas.push(row);
  }
  for (const bucket of buckets.values()) {
    const available = Math.max(0, limit - bucket.onBoard);
    bucket.ideas.forEach((row, index) => {
      if (index >= available) row.status = 'archived';
    });
  }
  return rows.slice(0, MAX_BACKLOG);
}

export function buildSnapshot(state, workspaces, extras = {}) {
  const list = normalizeWorkspaces(workspaces);
  const githubByProject = extras.githubByProject;
  const tasks = state.tasks
    .map(task => ({
      id: task.id,
      projectId: task.projectId,
      projectTitle: resolveProjectTitle(state, list, task.projectId),
      title: task.title,
      notes: task.notes,
      description: typeof task.description === 'string' && task.description !== '' ? task.description : null,
      plan: typeof task.plan === 'string' && task.plan !== '' ? task.plan : null,
      planApproved: task.planApproved === true,
      workLog: publicWorkLog(task.workLog),
      status: task.status,
      priority: task.priority,
      workflow: WORKFLOWS.includes(task.workflow) ? task.workflow : DEFAULT_WORKFLOW,
      lane: LANES.includes(task.lane) ? task.lane : DEFAULT_LANE,
      laneSource: task.laneSource === 'user' ? 'user' : DEFAULT_LANE_SOURCE,
      source: task.source,
      sourceRef: typeof task.sourceRef === 'string' && task.sourceRef !== '' ? task.sourceRef : null,
      sessionId: typeof task.sessionId === 'string' && task.sessionId !== '' ? task.sessionId : null,
      worktree: typeof task.worktree === 'string' && task.worktree !== '' ? task.worktree : null,
      branch: typeof task.branch === 'string' && task.branch !== '' ? task.branch : null,
      isolation: ISOLATIONS.includes(task.isolation) ? task.isolation : null,
      mergeGroup: normalizeMergeGroup(task.mergeGroup),
      modelSelection: publicModelSelection(task.modelSelection),
      attachments: normalizeAttachments(task.attachments),
      lastTest: isRecord(task.lastTest) ? { ...task.lastTest } : null,
      verdict: publicVerdict(task.verdict),
      guard: publicGuard(task.guard),
      issue: isRecord(task.issue) ? { ...task.issue } : null,
      doneOverride: isRecord(task.doneOverride) ? { ...task.doneOverride } : null,
      dueAt: typeof task.dueAt === 'string' && task.dueAt !== '' ? task.dueAt : null,
      dod: Array.isArray(task.dod) ? task.dod.map(item => ({
        id: item.id,
        text: item.text,
        done: item.done === true,
      })) : [],
      summary: publicSummary(task.summary),
      doneAt: typeof task.doneAt === 'string' && task.doneAt !== '' ? task.doneAt : null,
      reopenedCount: Number.isInteger(task.reopenedCount) && task.reopenedCount >= 0 ? task.reopenedCount : 0,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    }))
    .sort(compareNewestFirst);
  return {
    revision: state.revision,
    settings: normalizeSettings(state.settings),
    ui: normalizeUi(state.ui),
    lastDigestAt: typeof state.lastDigestAt === 'string' && state.lastDigestAt !== '' ? state.lastDigestAt : null,
    projects: listProjects(state, list, githubByProject),
    tasks,
    backlog: buildBacklog(state),
    analyses: state.analyses.slice(0, SNAPSHOT_ANALYSES).map(analysis => ({
      ...analysis,
      mode: ANALYSIS_MODES.includes(analysis.mode) ? analysis.mode : 'audit',
      digest: analysis.digest === true,
      filtered: normalizeFiltered(analysis.filtered),
    })),
    model: extras.model ?? null,
    statePath: typeof extras.statePath === 'string' ? extras.statePath : '',
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function metricNow(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getTime());
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}

function utcDayString(date) {
  return date.toISOString().slice(0, 10);
}

/** Monday 00:00 UTC of the ISO week containing `date`. */
function startOfIsoWeek(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const offset = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - offset);
  return start;
}

/**
 * Pure metrics for the board header card (DESIGN-V3-P1 §P1.4).
 *
 * Dates are compared in UTC: `dueAt` is a calendar day with no time zone, and
 * the weekly series is keyed by ISO week (Monday) starts. A task without
 * `doneAt` (a done row written before P1) counts as done but contributes to no
 * cycle-time or weekly bucket, which is the documented limitation of adding
 * timestamps to historical rows after the fact.
 *
 * @param {object} state the in-memory board state
 * @param {{ now?: Date|string|number, projects?: Array<object> }} [options]
 */
export function buildMetrics(state, options = {}) {
  const now = metricNow(options.now);
  const nowMs = now.getTime();
  const today = utcDayString(now);
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const settings = normalizeSettings(state?.settings);
  const done = tasks.filter(task => task.status === 'done');
  const doing = tasks.filter(task => task.status === 'doing');

  let overdue = 0;
  for (const task of tasks) {
    if (task.status === 'done') continue;
    if (typeof task.dueAt === 'string' && task.dueAt < today) overdue += 1;
  }

  let sampleSize = 0;
  let cycleDays = 0;
  for (const task of done) {
    if (typeof task.doneAt !== 'string' || task.doneAt === '') continue;
    const doneMs = Date.parse(task.doneAt);
    const createdMs = Date.parse(task.createdAt);
    if (!Number.isFinite(doneMs) || !Number.isFinite(createdMs)) continue;
    const days = (doneMs - createdMs) / DAY_MS;
    // A negative span is clock skew, not a negative cycle; drop the sample
    // rather than silently pulling the average down.
    if (days < 0) continue;
    sampleSize += 1;
    cycleDays += days;
  }
  const avgDays = sampleSize === 0 ? null : Math.round((cycleDays / sampleSize) * 10) / 10;

  const doneWithin = days => done.filter(task => {
    const doneMs = typeof task.doneAt === 'string' ? Date.parse(task.doneAt) : Number.NaN;
    return Number.isFinite(doneMs) && nowMs - doneMs <= days * DAY_MS;
  }).length;

  const doneWithPass = done.filter(task => isRecord(task.lastTest) && task.lastTest.result === 'pass').length;
  const doneWithOverride = done.filter(task => isRecord(task.doneOverride)).length;
  const verifiedDone = doneWithPass + doneWithOverride;

  const verdictPass = done.filter(task => isRecord(task.verdict) && task.verdict.result === 'pass').length;
  const verdictFail = done.filter(task => isRecord(task.verdict) && task.verdict.result === 'fail').length;
  const verdictMissing = done.filter(task => !isRecord(task.verdict)).length;
  const guardPass = done.filter(task => isRecord(task.guard) && task.guard.result === 'pass').length;
  const guardFail = done.filter(task => isRecord(task.guard) && task.guard.result === 'fail').length;
  const guardMissing = done.filter(task => !isRecord(task.guard)).length;
  // Outcome block (DESIGN-V3-P3 §P3.4): shipped requires a pass verdict, escaped
  // counts rework after done, and coverage is pass-count over all done tasks.
  const outcome = {
    shipped: verdictPass,
    escaped: done.filter(task => Number.isInteger(task.reopenedCount) && task.reopenedCount > 0).length,
    reviewed: done.length - verdictMissing,
    guarded: guardPass,
    verifyCoverage: done.length === 0 ? null : verdictPass / done.length,
    guardCoverage: done.length === 0 ? null : guardPass / done.length,
  };
  // Per-lane buckets are disjoint (todo/doing/done), unlike the board's
  // `open` which includes in-progress work; a mesh row shows all three.
  const lanes = {};
  for (const lane of LANES) {
    const inLane = tasks.filter(task => (LANES.includes(task.lane) ? task.lane : DEFAULT_LANE) === lane);
    lanes[lane] = {
      open: inLane.filter(task => task.status === 'todo').length,
      doing: inLane.filter(task => task.status === 'doing').length,
      done: inLane.filter(task => task.status === 'done').length,
    };
  }

  const projects = [
    { id: INBOX_ID, title: INBOX_TITLE },
    ...normalizeWorkspaces(options.projects).map(workspace => ({ id: workspace.id, title: workspace.title })),
  ].map(project => {
    const counts = countFor(tasks, project.id);
    return { id: project.id, title: project.title, open: counts.open, done: counts.done };
  });

  const currentWeekStart = startOfIsoWeek(now);
  const weekly = [];
  for (let index = 7; index >= 0; index -= 1) {
    const weekStart = new Date(currentWeekStart.getTime() - index * 7 * DAY_MS);
    weekly.push({ weekStart: utcDayString(weekStart), done: 0 });
  }
  const buckets = new Map(weekly.map(week => [week.weekStart, week]));
  for (const task of done) {
    if (typeof task.doneAt !== 'string' || task.doneAt === '') continue;
    const doneMs = Date.parse(task.doneAt);
    if (!Number.isFinite(doneMs)) continue;
    const bucket = buckets.get(utcDayString(startOfIsoWeek(new Date(doneMs))));
    if (bucket !== undefined) bucket.done += 1;
  }

  return {
    totals: {
      open: tasks.length - done.length,
      doing: doing.length,
      done: done.length,
      overdue,
    },
    cycle: { avgDays, sampleSize },
    week: { done7: doneWithin(7), done30: doneWithin(30) },
    wip: { doing: doing.length, limit: settings.wipLimit },
    verification: {
      doneWithPass,
      doneWithOverride,
      passRate: verifiedDone === 0 ? null : doneWithPass / verifiedDone,
    },
    verdict: {
      doneWithPass: verdictPass,
      doneWithFail: verdictFail,
      doneWithout: verdictMissing,
    },
    guard: {
      doneWithPass: guardPass,
      doneWithFail: guardFail,
      doneWithout: guardMissing,
    },
    outcome,
    lanes,
    reopened: tasks.filter(task => Number.isInteger(task.reopenedCount) && task.reopenedCount > 0).length,
    projects,
    weekly,
  };
}

const PROMPT_TAIL = 'Task chats follow a per-task workflow playbook (quick, standard or deep). Use task_board when the user asks what is left, wants an overview, or asks you to remember a task. Do not dump the whole board unless asked.';

function promptProjectRows(state, workspaces, openTasks) {
  const groups = new Map();
  for (const task of openTasks) {
    const group = groups.get(task.projectId) ?? { open: 0, doing: [] };
    group.open += 1;
    if (task.status === 'doing') group.doing.push(oneLine(task.title, 80));
    groups.set(task.projectId, group);
  }
  const list = normalizeWorkspaces(workspaces);
  const ordered = [];
  const seen = new Set();
  for (const workspace of list) {
    if (groups.has(workspace.id) && !seen.has(workspace.id)) {
      ordered.push([workspace.id, workspace.title]);
      seen.add(workspace.id);
    }
  }
  const orphans = [...groups.keys()]
    .filter(projectId => !seen.has(projectId) && projectId !== INBOX_ID)
    .map(projectId => [projectId, resolveProjectTitle(state, list, projectId)])
    .sort((left, right) => left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]));
  ordered.push(...orphans);
  if (groups.has(INBOX_ID)) ordered.push([INBOX_ID, INBOX_TITLE]);
  return ordered.map(([projectId, title]) => {
    const group = groups.get(projectId);
    const doing = group.doing.slice(0, 2);
    const label = oneLine(title, 120);
    return doing.length > 0
      ? `${label} — ${group.open} (doing: ${doing.join(', ')})`
      : `${label} — ${group.open}`;
  });
}

function compareOldestFirst(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function promptNextTitles(state) {
  const doing = state.tasks.filter(task => task.status === 'doing').sort(compareOldestFirst);
  const todo = state.tasks.filter(task => task.status === 'todo').sort(compareOldestFirst);
  return [...doing, ...todo].slice(0, 3).map(task => oneLine(task.title, 100));
}

/** Build the bounded, timestamp-free system-prompt summary from memory. */
export function buildPromptSummary(state, workspaces) {
  const list = normalizeWorkspaces(workspaces);
  const open = state.tasks.filter(task => task.status !== 'done');
  const done = state.tasks.filter(task => task.status === 'done');
  const projectCount = new Set(open.map(task => task.projectId)).size;
  const lines = ['## Task board'];
  if (state.tasks.length === 0) {
    lines.push('Global board (left sidebar). No tasks yet. Tool: task_board (list/create/update/delete/analyze/link_session/record_test/record_verdict/record_guard/record_summary/append_work_log/generate_description/set_dod/start_chat/continue_chat/cancel_chat).');
  } else if (open.length === 0) {
    lines.push(`Global board (left sidebar). No open tasks, ${done.length} done. Tool: task_board (list/create/update/delete/analyze/link_session/record_test/record_verdict/record_guard/record_summary/append_work_log/generate_description/set_dod/start_chat/continue_chat/cancel_chat).`);
  } else {
    lines.push(`Global board (left sidebar). ${open.length} open in ${projectCount} projects, ${done.length} done. Tool: task_board (list/create/update/delete/analyze/link_session/record_test/record_verdict/record_guard/record_summary/append_work_log/generate_description/set_dod/start_chat/continue_chat/cancel_chat).`);
  }
  const rows = promptProjectRows(state, list, open);
  if (rows.length > 0) lines.push(`Open: ${rows.join('; ')}.`);
  const next = promptNextTitles(state);
  if (next.length > 0) lines.push(`Next: ${next.join('; ')}.`);
  lines.push(PROMPT_TAIL);
  return clampPrompt(lines.join('\n'));
}

const MAX_CONTEXT_TITLE = 160;
const MAX_CONTEXT_PROJECT = 120;
const MAX_CONTEXT_ID = 120;
const MAX_CONTEXT_PLAN = 500;
const MAX_CONTEXT_DOD = 320;
const MAX_CONTEXT_CHECKPOINT = 180;

/** One interpolated context value: single line, control-free, bounded. */
function contextValue(value, max) {
  const text = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

function contextVerification(lastTest) {
  if (!isRecord(lastTest)) return 'none yet';
  const result = lastTest.result === 'pass' ? 'pass' : lastTest.result === 'fail' ? 'fail' : '';
  if (result === '') return 'none yet';
  const kind = lastTest.kind === 'manual' ? 'manual' : 'automated';
  const at = contextValue(lastTest.at, 40);
  return at === '' ? `${result} · ${kind}` : `${result} · ${kind} · ${at}`;
}

/**
 * Build the per-turn prompt section injected into a chat session that is
 * linked to one board task (DESIGN-V3-P0 §P0.4). Pure and bounded: the section
 * is assembled on every model step, so it must stay cheap and timestamp-free.
 *
 * @param {object} task the stored task
 * @param {{ title?: string } | null} [project] resolved project
 * @returns {string} bounded plain-text section, or '' for a missing task
 */
export function buildSessionContext(task, project = null) {
  if (!isRecord(task)) return '';
  const rawId = typeof task.id === 'string' ? task.id.trim() : '';
  const rawTitle = typeof task.title === 'string' ? task.title.trim() : '';
  // A section built from a malformed row would be noise on every model step.
  if (rawId === '' || rawTitle === '') return '';
  const title = contextValue(task.title, MAX_CONTEXT_TITLE);
  const id = contextValue(task.id, MAX_CONTEXT_ID);
  const status = STATUSES.includes(task.status) ? task.status : 'todo';
  const priority = PRIORITIES.includes(task.priority) ? task.priority : 'normal';
  const workflow = WORKFLOWS.includes(task.workflow) ? task.workflow : DEFAULT_WORKFLOW;
  const lane = LANES.includes(task.lane) ? task.lane : DEFAULT_LANE;
  const projectTitle = contextValue(project?.title, MAX_CONTEXT_PROJECT) || UNKNOWN_PROJECT_TITLE;
  const verification = contextVerification(task.lastTest);
  const planApproved = task.planApproved === true;
  const hasPlan = typeof task.plan === 'string' && task.plan.trim() !== '';
  const planText = hasPlan
    ? contextValue(task.plan, MAX_CONTEXT_PLAN)
    : 'not recorded — plan gate before code';
  const planHeader = !hasPlan
    ? 'Plan'
    : planApproved ? 'Plan (approved; follow it)' : 'Plan (recorded but NOT approved; do not edit until approval)';
  const dodItems = Array.isArray(task.dod) ? task.dod.filter(item => isRecord(item) && typeof item.text === 'string') : [];
  const dodDone = dodItems.filter(item => item.done === true).length;
  const dodNext = dodItems.filter(item => item.done !== true).slice(0, 3);
  const dodText = dodItems.length === 0
    ? 'not set — add 2-4 items with set_dod'
    : `${dodDone}/${dodItems.length} done${dodNext.length === 0 ? '; all done' : `; next: ${dodNext.map(item => contextValue(item.text, 80)).join(' | ')}`}`;
  const lastLog = Array.isArray(task.workLog) && task.workLog.length > 0 ? task.workLog[task.workLog.length - 1] : null;
  const lastCheckpoint = isRecord(lastLog) && typeof lastLog.text === 'string'
    ? contextValue(lastLog.text, MAX_CONTEXT_CHECKPOINT)
    : 'none yet';
  const lines = [
    '## Task board — linked task',
    `This chat session is linked to the task board task "${title}" (id: ${id}, status: ${status}, priority: ${priority}, lane: ${lane}) in project ${projectTitle}.`,
    `Workflow: ${workflow}. Follow the brief's playbook: read project instructions/skills first, smallest diff, verify on the real surface, record the test, keep output small. Lane guard: ${laneGuard(lane)}.`,
    `Last verification: ${verification}.`,
    `${planHeader}: ${planText}`,
    `DoD: ${contextValue(dodText, MAX_CONTEXT_DOD)}`,
    `Last checkpoint: ${lastCheckpoint}`,
    `Full plan: task_board action "get_task" id "${id}" when you need the complete text.`,
    'Before finishing this turn: run the relevant checks/tests, then record the result with the task_board tool (action "record_test", result "pass" | "fail", kind "automated" | "manual" | "visual", note "<what you ran>").',
    'After the change, use Computer Use only when the diff needs an in-app/UI action; record kind "visual".',
    'Set the task to "done" with task_board action "update" only when the work is complete and the verification passed; otherwise keep it "doing" and state clearly what remains.',
    'If the verdict gate is on, an independent verifier (never the author) records action "record_verdict" with result "pass" | "fail".',
    'After the lane checks, record action "record_guard" (result "pass" | "fail").',
    'force:true with a short reason overrides a missing test or DoD, never the verdict or guard gates. Do not invent a passing verification.',
    'If you open a pull request, assign it to the authenticated GitHub user (resolve the login with `gh api user --jq .login`).',
    'Keep this task updated; the user watches it on their Task board.',
  ];
  const text = lines.join('\n');
  return text.length > MAX_SESSION_CONTEXT ? `${text.slice(0, MAX_SESSION_CONTEXT - 1)}…` : text;
}
