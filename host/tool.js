/**
 * The `task_board` agent tool.
 *
 * A plain `ToolDefinition` object: the Host registry accepts raw JSON Schema in
 * `parameters`, validates the returned value against `output.schema`, and turns
 * `output.render` into the model-facing content. Importing nothing from the
 * harness keeps the bundle resolvable when it is linked outside the dsh install.
 */

import {
  DEFAULT_WORKFLOW,
  GUARD_RESULTS,
  LANES,
  MAX_ANALYSIS_ITEMS,
  MAX_DOD_ITEMS,
  MAX_GUARD_CHECKS,
  MAX_GUARD_NAME,
  MAX_GUARD_NOTE,
  MAX_MERGE_GROUP,
  MAX_PLAN,
  MAX_VERDICT_NOTE,
  MAX_WORK_LOG_BY,
  MAX_WORK_LOG_TEXT,
  WORKFLOWS,
  isRecord,
  oneLine,
} from './state.js';
import { MAX_DESCRIPTION } from './description.js';
import {
  MAX_SUMMARY_SCREENSHOT,
  MAX_SUMMARY_TEXT,
  MAX_SUMMARY_TOUCHED,
  MAX_SUMMARY_VERIFY,
} from './summary.js';

export const TASK_BOARD_TOOL_NAME = 'task_board';

export const TASK_BOARD_TOOL_ACTIONS = [
  'list',
  'create',
  'update',
  'delete',
  'analyze',
  'link_session',
  'record_test',
  'record_verdict',
  'record_guard',
  'record_summary',
  'record_plan',
  'get_task',
  'append_work_log',
  'generate_description',
  'set_dod',
  'start_chat',
  'continue_chat',
  'cancel_chat',
];

export const TASK_BOARD_DESCRIPTION = "Approved plan: a task can carry a plan. Action \"record_plan\" writes it; \"get_task\" reads the full plan with the task. Read and update the user's global Task board (tasks grouped by project/workspace), shown in the left sidebar. Use `list` when the user asks what is left / for a status overview, `create` when the user asks to remember something they need to do (or clearly asks you to track it), `update` to change status/title/priority/due date, `delete` to remove a task, `analyze` to review scope and propose missing tasks with AI. Projects are DSH workspace titles/ids or `inbox`. Actions `link_session` and `record_test` keep a task in sync with the chat that works on it; `analyze` with `mode:\"pm\"` reviews the backlog with product-management judgement, and `mode:\"release\"` gives a production-readiness verdict with the blockers. Every task carries a workflow mode (`quick`, `standard` or `deep`) that sets the playbook for a chat started from it; `create`/`update` accept `workflow`. Every task also carries a specialization `lane` (`general`, `backend`, `frontend`, `docs`, `security`, `data`, `infra`); `create`/`update` accept `lane`, and a create without one is auto-triaged from the title, notes and project. `record_verdict` stores the independent verifier's pass/fail result (used by an independent reviewer, not the author) and becomes required for done when the user enables the verdict gate. `record_guard` stores what the lane's guard checks actually ran: a pass/fail result with optional named checks, recorded after the lane checks; it becomes required for done when the user enables the guard gate. `set_dod` replaces a task's Definition-of-Done checklist; marking done requires a passing verification AND a complete Definition-of-Done checklist, and only an explicit `force: true` with a short `reason` overrides a missing test or DoD; the verdict and guard gates cannot be forced. `record_summary` stores the optional completion note for a done task — what changed, why, the areas touched, manual verification steps, remaining risks and an optional screenshot link — and overrides the auto-generated summary. `start_chat` creates a new DeepSeek chat session for a task and prompts it with the task brief (the Tasks page uses the same host path); `continue_chat` reuses an existing chat session for a task instead — the session is moved off any other task, linked, and prompted with the brief, so warmed project context is not re-read; `generate_summary` writes the PM completion note for a finished task that has none; `merge_readiness` reports whether a done task is ready to merge (read-only, no merge); `create`/`update` accept an optional `mergeGroup` label, and `merge_readiness` then also requires every task in the same project and group to be ready (`group_not_ready` until they are); `update` also accepts `commit`, the landed 7-40 hex sha reachable from origin/main, because the release review fails when a done card cannot prove its commit is on origin/main; `cancel_chat` stops the active turn of a task chat. A chat started from a task whose project path is a Git repository runs in that task's own worktree on its `task/<id>` branch; `list` shows each task's `branch` and `isolation`, and create/update never set them manually. Every task can carry an optional `description`: a short context paragraph shown with the task. `create`/`update` accept `description` (at most " + MAX_DESCRIPTION + " characters; an empty string clears it), and `generate_description` writes one in the UI language (English or Russian) from the task's own fields (title, notes, project, Definition of Done, verification, issue and PR/CI) — use it when the user wants to understand what a task is about and what done looks like. Every task also carries an append-only `workLog` (newest last, at most 30 entries of 1-2 sentences): action `append_work_log` adds `text` and an optional `by` after a meaningful decision or step, so a compacted or continued chat recovers what was decided and what comes next without replaying the transcript; `list` shows each task's recent log count and last entry, and a task brief includes the newest entries. Use it for decisions and next actions, not for transcripts. Every task brief also carries a post-implementation app check: after implementing or fixing, inspect the diff and the affected flow; if the change touches user-visible controls or actions (buttons, forms, menus, dialogs, navigation, sign-in/sign-out, mobile or desktop screens) or needs an in-app action to verify, use DSH Computer Use on the running build, reproduce the flow and record_test with kind `visual` and the observed result; do not use Computer Use only because the task is frontend; if the flow cannot be exercised in the app, record a manual check and say why. The `autoComputerUse` board setting (default on) includes that check in every brief; off omits it. Nothing is blocked when Computer Use is unavailable.";

/** Model-facing raw JSON Schema for the tool arguments. */
export const TASK_BOARD_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: {
      type: 'string',
      enum: TASK_BOARD_TOOL_ACTIONS,
      description: 'Operation to perform.',
    },
    title: { type: 'string', description: 'Task title (create/update).' },
    project: {
      type: 'string',
      description: 'Workspace title, workspace id, path suffix, or "inbox" (create/list/analyze).',
    },
    notes: { type: 'string', description: 'Free-form task notes (create/update).' },
    description: {
      type: 'string',
      maxLength: MAX_DESCRIPTION,
      description: `Optional task description: the context the user reads with the task — what it is, why it matters, what done means (create/update, at most ${MAX_DESCRIPTION} characters; an empty string clears it). Use generate_description to write one in the UI language.`,
    },
    plan: {
      type: 'string',
      maxLength: MAX_PLAN,
      description: `Approved task plan: markdown, at most ${MAX_PLAN} characters; an empty string clears it (record_plan).`,
    },
    approved: {
      type: 'boolean',
      description: 'record_plan only: true after the user explicitly approves the plan; false resets approval. Approval arms the task goal and allows code; never self-approve.',
    },
    status: {
      type: 'string',
      enum: ['todo', 'doing', 'done'],
      description: 'Task status (create/update). A done transition needs a recorded pass and a completed DoD unless force is set; force never waives the verdict/guard gates.',
    },
    force: {
      type: 'boolean',
      description: 'Set true to override the test and DoD gates for a done transition (update; requires reason). It never waives the verdict or guard gates. Also replaces an existing description (generate_description).',
    },
    reason: {
      type: 'string',
      description: 'Short reason for a forced done override, at most 300 characters (update).',
    },
    priority: {
      type: 'string',
      enum: ['low', 'normal', 'high'],
      description: 'Task priority (create/update).',
    },
    workflow: {
      type: 'string',
      enum: WORKFLOWS,
      description: 'Workflow depth for a chat started from this task: quick, standard or deep (create/update, default standard).',
    },
    lane: {
      type: 'string',
      enum: LANES,
      description: 'Specialization lane (create/update). An explicit lane records laneSource "user"; an omitted lane on create is auto-triaged from the title, notes and project.',
    },
    mergeGroup: {
      type: 'string',
      maxLength: MAX_MERGE_GROUP,
      description: `Optional merge group shared by tasks that must merge together, at most ${MAX_MERGE_GROUP} characters (create/update); an empty string clears it.`,
    },
    commit: {
      type: 'string',
      description: 'Landed commit sha that is on origin/main, 7-40 hexadecimal characters (update); record the squash/merge commit, not the reviewed branch head, once a done card has merged. An empty string clears it.',
    },
    dueAt: {
      type: 'string',
      description: 'Deadline date in YYYY-MM-DD form (create/update); an empty string clears it.',
    },
    sessionId: {
      type: 'string',
      description: 'Chat session id (continue_chat reuses it for the task; cancel_chat stops its active turn).',
    },
    id: { type: 'string', description: 'Task id (update/delete/link_session/record_test/record_verdict/record_guard/record_summary/append_work_log/generate_description/set_dod/start_chat/continue_chat).' },
    focus: { type: 'string', description: 'Optional hint for analyze, e.g. "release readiness".' },
    limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Maximum tasks to list (default 50).' },
    result: { type: 'string', enum: ['pass', 'fail'], description: 'Verification result (record_test), verifier review result (record_verdict) or guard result (record_guard).' },
    kind: { type: 'string', enum: ['automated', 'manual', 'visual'], description: 'Verification kind (record_test, default automated); visual means the real screen was checked with Computer Use.' },
    note: { type: 'string', description: `What was run or why it failed (record_test, at most 500 characters); the reviewer note for record_verdict (at most ${MAX_VERDICT_NOTE} characters); the guard note for record_guard (at most ${MAX_GUARD_NOTE} characters).` },
    sha: { type: 'string', description: 'Commit sha of the reviewed head, 7-40 hexadecimal characters (record_verdict).' },
    checks: {
      type: 'array',
      maxItems: MAX_GUARD_CHECKS,
      description: 'Named checks the lane guard ran (record_guard, at most 8); malformed rows are dropped and long values are clamped.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', description: `Check name, 1-${MAX_GUARD_NAME} characters.` },
          result: { type: 'string', enum: GUARD_RESULTS, description: 'Check result.' },
          note: { type: 'string', description: `Optional check note, at most ${MAX_GUARD_NOTE} characters.` },
        },
        required: ['name', 'result'],
      },
    },
    what: { type: 'string', description: `Completion note: what was done (record_summary, required, at most ${MAX_SUMMARY_TEXT} characters).` },
    why: { type: 'string', description: `Completion note: why it mattered (record_summary, at most ${MAX_SUMMARY_TEXT} characters).` },
    touched: {
      type: 'array',
      maxItems: MAX_SUMMARY_TOUCHED,
      description: 'Completion note: areas or files the work touched (record_summary, at most 5).',
      items: { type: 'string' },
    },
    verify: {
      type: 'array',
      maxItems: MAX_SUMMARY_VERIFY,
      description: 'Completion note: manual verification steps (record_summary, at most 6).',
      items: { type: 'string' },
    },
    risks: { type: 'string', description: `Completion note: remaining risks (record_summary, at most ${MAX_SUMMARY_TEXT} characters).` },
    screenshot: {
      type: 'string',
      description: `Optional screenshot URL or path for the completion note (record_summary, at most ${MAX_SUMMARY_SCREENSHOT} characters).`,
    },
    text: {
      type: 'string',
      maxLength: MAX_WORK_LOG_TEXT,
      description: `One or two sentences for the task's append-only work log: what was decided, why, and what comes next (append_work_log, required, 1-${MAX_WORK_LOG_TEXT} characters; not a transcript).`,
    },
    by: {
      type: 'string',
      maxLength: MAX_WORK_LOG_BY,
      description: `Optional author of the work-log entry (append_work_log, at most ${MAX_WORK_LOG_BY} characters; defaults to no author).`,
    },
    mode: { type: 'string', enum: ['audit', 'pm', 'release'], description: 'Analysis mode (analyze, default audit); release is a production-readiness review with a verdict.' },
    items: {
      type: 'array',
      maxItems: MAX_DOD_ITEMS,
      description: 'Definition-of-Done checklist (set_dod); replaces the whole list.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string', description: 'Checklist item text, 1-200 characters.' },
          done: { type: 'boolean', description: 'Whether this item is complete (default false).' },
        },
        required: ['text'],
      },
    },
  },
  required: ['action'],
};

const LIST_RENDER_LIMIT = 60;

function describeTask(task) {
  if (!isRecord(task)) return '';
  const title = oneLine(task.title ?? '');
  const status = typeof task.status === 'string' ? task.status : 'todo';
  const priority = typeof task.priority === 'string' ? task.priority : 'normal';
  const project = oneLine(task.projectTitle ?? '');
  return project === ''
    ? `${title} (${status}, ${priority})`
    : `${title} (${status}, ${priority}) — ${project}`;
}

function renderList(value) {
  const counts = isRecord(value.counts) ? value.counts : {};
  const open = typeof counts.open === 'number' ? counts.open : 0;
  const done = typeof counts.done === 'number' ? counts.done : 0;
  const total = typeof counts.total === 'number' ? counts.total : 0;
  const project = isRecord(value.project) && typeof value.project.title === 'string' ? value.project.title : null;
  const scope = project === null ? 'all projects' : project;
  const tasks = Array.isArray(value.tasks) ? value.tasks : [];
  const header = value.truncated === true
    ? `${open} open, ${done} done in ${scope}; showing first ${tasks.length} of ${total}.`
    : `${open} open, ${done} done in ${scope}.`;
  const lines = [header];
  for (const task of tasks.slice(0, LIST_RENDER_LIMIT)) lines.push(describeTaskLine(task));
  if (tasks.length > LIST_RENDER_LIMIT) lines.push(`… ${tasks.length - LIST_RENDER_LIMIT} more.`);
  return lines.join('\n');
}

function describeTaskLine(task) {
  if (!isRecord(task)) return '';
  const project = oneLine(task.projectTitle ?? '');
  const title = oneLine(task.title ?? '');
  const status = typeof task.status === 'string' ? task.status : 'todo';
  const workflow = WORKFLOWS.includes(task.workflow) ? task.workflow : DEFAULT_WORKFLOW;
  const dod = dodSummary(task);
  // General is the default lane and would add noise to every row; a real lane
  // is the specialization the reader needs.
  const lane = LANES.includes(task.lane) && task.lane !== 'general' ? ` · ${task.lane}` : '';
  // P4.1: a worktree chat's branch tells the reader where the work happens; a
  // task that has not started a chat carries neither field.
  const isolation = task.isolation === 'worktree' && typeof task.branch === 'string' && task.branch !== ''
    ? ` · worktree ${oneLine(task.branch, 80)}`
    : '';
  // The work log is the task's compact memory; the count plus the last entry
  // tells a resumed reader whether the row has context worth opening.
  const workLog = Array.isArray(task.workLog) ? task.workLog.filter(entry => isRecord(entry)) : [];
  const lastLog = workLog[workLog.length - 1];
  const log = workLog.length === 0
    ? ''
    : ` · work log ${workLog.length}${lastLog && typeof lastLog.text === 'string' && lastLog.text !== ''
      ? ` · ${oneLine(lastLog.text, 60)}`
      : ''}`;
  const suffix = ` · ${workflow}${dod === '' ? '' : ` · ${dod}`}${lane}${isolation}${log}`;
  const base = project === '' ? `[${status}] ${title}${suffix}` : `[${status}] ${project} — ${title}${suffix}`;
  // A description is what makes a row explain itself; cap the preview so a
  // 60-row list cannot become a wall of prose.
  const description = oneLine(task.description ?? '', 160);
  return description === '' ? base : `${base}\n  ${description}`;
}

/** `DoD done/total` for a task with a checklist; empty when it has none. */
function dodSummary(task) {
  if (!isRecord(task)) return '';
  const items = Array.isArray(task.dod) ? task.dod : [];
  if (items.length === 0) return '';
  const done = items.filter(item => isRecord(item) && item.done === true).length;
  return `DoD ${done}/${items.length}`;
}

function renderDod(value) {
  const task = isRecord(value.task) ? value.task : {};
  const items = Array.isArray(task.dod) ? task.dod : [];
  const done = items.filter(item => isRecord(item) && item.done === true).length;
  const lines = [`Definition of Done for ${oneLine(task.title ?? '')}: ${done}/${items.length} items done.`];
  for (const item of items.slice(0, MAX_DOD_ITEMS)) {
    if (!isRecord(item)) continue;
    lines.push(`${item.done === true ? '[x]' : '[ ]'} ${oneLine(item.text ?? '', 200)}`);
  }
  if (items.length === 0) lines.push('(checklist cleared)');
  return lines.join('\n');
}

function renderAnalysis(analysis) {
  if (!isRecord(analysis)) return 'AI review finished.';
  const model = typeof analysis.model === 'string' && analysis.model !== '' ? ` (${analysis.model})` : '';
  const summary = typeof analysis.summary === 'string' && analysis.summary !== '' ? analysis.summary : '(no summary)';
  const lines = [];
  if (analysis.mode === 'release' && typeof analysis.verdict === 'string' && analysis.verdict !== '') {
    lines.push(`Release verdict: ${analysis.verdict}.`);
  }
  lines.push(`AI review${model}: ${summary}`);
  const items = Array.isArray(analysis.items) ? analysis.items : [];
  for (const item of items.slice(0, MAX_ANALYSIS_ITEMS)) {
    if (!isRecord(item)) continue;
    const kind = typeof item.kind === 'string' ? item.kind : 'next';
    lines.push(`- (${kind}) ${oneLine(item.title ?? '')} — ${oneLine(item.reason ?? '', 200)}`);
  }
  if (items.length === 0) lines.push('No suggestions.');
  return lines.join('\n');
}

function renderSessionLink(value) {
  const task = isRecord(value.task) ? value.task : {};
  const title = oneLine(task.title ?? '');
  const session = typeof task.sessionId === 'string' && task.sessionId !== '' ? ` (session ${oneLine(task.sessionId, 60)})` : '';
  return `Task linked to this chat: ${title}${session}`;
}

function renderStartedChat(value) {
  const sessionId = typeof value.sessionId === 'string' && value.sessionId !== '' ? oneLine(value.sessionId, 80) : '(unknown)';
  const notes = [];
  if (value.linkFailed === true) notes.push('link failed');
  if (value.worktreeEnterFailed === true) notes.push('worktree not entered — files may be in the shared checkout');
  if (value.promptFailed === true) {
    notes.push('brief not delivered' + (typeof value.promptError === 'string' && value.promptError !== ''
      ? `: ${oneLine(value.promptError, 160)}`
      : ''));
  }
  const suffix = notes.length > 0 ? ` — ${notes.join(', ')}` : '';
  return `Started a chat session for the task: ${sessionId}${suffix}`;
}

function renderContinuedChat(value) {
  const sessionId = typeof value.sessionId === 'string' && value.sessionId !== '' ? oneLine(value.sessionId, 80) : '(unknown)';
  const notes = [];
  const moved = Array.isArray(value.movedFrom) ? value.movedFrom.filter(item => isRecord(item)).length : 0;
  if (moved > 0) notes.push(`moved from ${moved} other task${moved === 1 ? '' : 's'}`);
  if (value.alreadyLinked === true) notes.push('already linked');
  if (value.promptFailed === true) {
    notes.push('brief not delivered' + (typeof value.promptError === 'string' && value.promptError !== ''
      ? `: ${oneLine(value.promptError, 160)}`
      : ''));
  }
  const suffix = notes.length > 0 ? ` — ${notes.join(', ')}` : '';
  return `Continued the task in chat session: ${sessionId}${suffix}`;
}

function renderRecordedTest(value) {
  const task = isRecord(value.task) ? value.task : {};
  const lastTest = isRecord(task.lastTest) ? task.lastTest : {};
  const result = typeof lastTest.result === 'string' ? lastTest.result : 'recorded';
  const kind = typeof lastTest.kind === 'string' ? lastTest.kind : 'automated';
  const note = typeof lastTest.note === 'string' && lastTest.note !== '' ? ` — ${oneLine(lastTest.note, 160)}` : '';
  return `Verification recorded: ${result} (${kind})${note} for ${oneLine(task.title ?? '')}`;
}

function renderRecordedVerdict(value) {
  const task = isRecord(value.task) ? value.task : {};
  const verdict = isRecord(task.verdict) ? task.verdict : {};
  const result = typeof verdict.result === 'string' ? verdict.result : 'recorded';
  const by = typeof verdict.by === 'string' && verdict.by !== '' ? verdict.by : 'verifier';
  const sha = typeof verdict.sha === 'string' && verdict.sha !== '' ? ` · ${verdict.sha}` : '';
  const note = typeof verdict.note === 'string' && verdict.note !== '' ? ` — ${oneLine(verdict.note, 160)}` : '';
  return `Verdict recorded: ${result} by ${by}${sha} for ${oneLine(task.title ?? '')}${note}`;
}

function renderRecordedGuard(value) {
  const task = isRecord(value.task) ? value.task : {};
  const guard = isRecord(task.guard) ? task.guard : {};
  const result = typeof guard.result === 'string' ? guard.result : 'recorded';
  const checks = Array.isArray(guard.checks) ? guard.checks : [];
  const failed = checks.filter(check => isRecord(check) && check.result === 'fail').length;
  const summary = checks.length === 0
    ? ''
    : ` · ${checks.length} check${checks.length === 1 ? '' : 's'}${failed === 0 ? '' : ` (${failed} failed)`}`;
  const note = typeof guard.note === 'string' && guard.note !== '' ? ` — ${oneLine(guard.note, 160)}` : '';
  return `Guard recorded: ${result}${summary} for ${oneLine(task.title ?? '')}${note}`;
}

function renderMergeReadiness(value) {
  const ready = value.ready === true;
  const routine = value.routine === true;
  const reasons = Array.isArray(value.reasons) ? value.reasons.filter(item => typeof item === 'string').slice(0, 12) : [];
  const pr = isRecord(value.pr) ? value.pr : null;
  const prText = pr && Number.isInteger(pr.number) ? ` PR #${pr.number}` : '';
  const reasonText = reasons.length > 0 ? ` — ${reasons.join(', ')}` : '';
  const group = isRecord(value.group) ? value.group : null;
  let groupText = '';
  if (group !== null) {
    const members = Array.isArray(group.tasks) ? group.tasks.filter(item => isRecord(item)) : [];
    const name = typeof group.name === 'string' && group.name.trim() !== ''
      ? ` "${oneLine(group.name, MAX_MERGE_GROUP)}"`
      : '';
    groupText = ` · group${name} ${group.ready === true ? 'ready' : 'blocked'} (${members.length} task${members.length === 1 ? '' : 's'})`;
  }
  return `Merge readiness${prText}: ${ready ? 'ready' : 'not ready'}${routine ? ' (routine)' : ''}${reasonText}${groupText}`;
}

function renderGeneratedSummary(value) {
  const task = isRecord(value.task) ? value.task : {};
  const title = oneLine(task.title ?? '');
  const summary = isRecord(task.summary) ? task.summary : {};
  const what = oneLine(summary.what ?? '');
  return `Summary generated for: ${title}${what === '' ? '' : `\n${what}`}`;
}

function renderPlanRecorded(value) {
  const task = isRecord(value.task) ? value.task : {};
  const plan = typeof task.plan === 'string' ? task.plan : '';
  const title = oneLine(task.title ?? '');
  if (plan === '') return `Plan cleared for: ${title}`;
  return `Plan ${task.planApproved === true ? 'approved' : 'recorded, pending approval'} (${plan.length} chars) for: ${title}`;
}

function renderTaskDetail(task) {
  if (!isRecord(task)) return 'Task not found.';
  const lines = [describeTask(task)];
  if (typeof task.plan === 'string' && task.plan !== '') {
    lines.push(`Plan approval: ${task.planApproved === true ? 'approved' : 'pending'}`, 'Plan:', task.plan);
  } else {
    lines.push('Plan: not recorded.');
  }
  const dod = Array.isArray(task.dod) ? task.dod.filter(item => isRecord(item) && typeof item.text === 'string') : [];
  if (dod.length > 0) {
    const done = dod.filter(item => item.done === true).length;
    lines.push(`DoD (${done}/${dod.length}):`);
    for (const item of dod.slice(0, 10)) lines.push(`- [${item.done === true ? 'x' : ' '}] ${oneLine(item.text, 160)}`);
  } else {
    lines.push('DoD: not set.');
  }
  return lines.join('\n');
}

function renderGeneratedDescription(value) {
  const task = isRecord(value.task) ? value.task : {};
  const title = oneLine(task.title ?? '');
  const description = oneLine(task.description ?? '', 200);
  if (description === '') return `No description generated for: ${title}`;
  return `Description for: ${title}\n${description}`;
}

function renderRecordedSummary(value) {
  const task = isRecord(value.task) ? value.task : {};
  const summary = isRecord(task.summary) ? task.summary : {};
  const what = typeof summary.what === 'string' && summary.what !== '' ? ` — ${oneLine(summary.what, 200)}` : '';
  const source = summary.source === 'agent' ? 'manual' : 'auto';
  return `Summary recorded (${source}) for ${oneLine(task.title ?? '')}${what}`;
}

function renderAppendedWorkLog(value) {
  const task = isRecord(value.task) ? value.task : {};
  const workLog = Array.isArray(task.workLog) ? task.workLog.filter(entry => isRecord(entry)) : [];
  const entry = workLog[workLog.length - 1];
  const text = entry && typeof entry.text === 'string' && entry.text !== ''
    ? oneLine(entry.text, 160)
    : '(recorded)';
  const by = entry && typeof entry.by === 'string' && entry.by !== ''
    ? ` by ${oneLine(entry.by, 40)}`
    : '';
  const count = workLog.length === 1 ? '1 entry' : `${workLog.length} entries`;
  return `Work log appended (${count}${by}): ${text} — ${oneLine(task.title ?? '')}`;
}

/**
 * Build the one-line-per-task recap shown to the model. Total by construction:
 * a malformed value falls back to raw JSON instead of failing the tool result.
 */
export function renderToolResult(args, value) {
  try {
    const output = isRecord(value) ? value : {};
    const action = typeof output.action === 'string'
      ? output.action
      : (isRecord(args) && typeof args.action === 'string' ? args.action : '');
    switch (action) {
      case 'list':
        return renderList(output);
      case 'create':
        return `Task created: ${describeTask(output.task)}`;
      case 'update':
        return `Task updated: ${describeTask(output.task)}`;
      case 'delete': {
        const title = typeof output.title === 'string' && output.title !== ''
          ? oneLine(output.title)
          : String(typeof output.id === 'string' ? output.id : '');
        return `Task deleted: ${title}`;
      }
      case 'analyze':
        return renderAnalysis(output.analysis);
      case 'link_session':
        return renderSessionLink(output);
      case 'start_chat':
        return renderStartedChat(output);
      case 'continue_chat':
        return renderContinuedChat(output);
      case 'cancel_chat':
        return `Cancelled the active turn of the chat session: ${oneLine(output.sessionId ?? '')}`;
      case 'record_test':
        return renderRecordedTest(output);
      case 'record_verdict':
        return renderRecordedVerdict(output);
      case 'record_guard':
        return renderRecordedGuard(output);
      case 'record_summary':
        return renderRecordedSummary(output);
      case 'record_plan':
        return renderPlanRecorded(output);
      case 'get_task':
        return renderTaskDetail(output.task);
      case 'append_work_log':
        return renderAppendedWorkLog(output);
      case 'generate_summary':
        return renderGeneratedSummary(output);
      case 'generate_description':
        return renderGeneratedDescription(output);
      case 'merge_readiness':
        return renderMergeReadiness(output);
      case 'set_dod':
        return renderDod(output);
      default:
        return JSON.stringify(output);
    }
  } catch {
    return 'Task board updated.';
  }
}

/**
 * Create the registered tool definition. `board.runTool` returns the canonical
 * JSON value; `render` turns it into the compact recap the model reads back.
 */
export function createTaskBoardTool({ board } = {}) {
  if (board === undefined || board === null || typeof board.runTool !== 'function') {
    throw new TypeError('createTaskBoardTool requires a board with runTool()');
  }
  return {
    name: TASK_BOARD_TOOL_NAME,
    description: TASK_BOARD_DESCRIPTION,
    parameters: TASK_BOARD_PARAMETERS,
    output: {
      // The result shape varies by action, so keep the canonical schema open and
      // enforce real validation in the board.
      schema: { type: 'object', additionalProperties: true, properties: {} },
      render: (args, value) => [{ type: 'text', text: renderToolResult(args, value) }],
    },
    execute: async (args, exec) => board.runTool(args, exec),
    presentCall: args => ({ card: 'generic', title: 'Task board', kind: 'other', rawInput: args }),
    timeoutMs: 180_000,
  };
}
