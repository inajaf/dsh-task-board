/**
 * The chat prompt a task hands to a fresh DeepSeek session.
 *
 * Pure string work: `host/board.js` resolves the task and its project, then
 * passes both here. Every interpolated value is collapsed to one line, clamped,
 * and stripped of `{{...}}` sequence markers, so a task title or note can never
 * change the shape of the prompt or trip strict prompt interpolation.
 *
 * The process method is scaled by the task's workflow so a one-line fix does
 * not pay for a full poteto pipeline (DESIGN-V3-P2 §P2.2). The working agreement
 * and the newest work-log entries ride near the top so a compacted or
 * continued chat recovers the task's state before the long protocol sections.
 */

import { DEFAULT_LANE, DEFAULT_WORKFLOW, LANES, TEST_KINDS, WORKFLOWS, laneGuard, normalizeSettings } from './state.js';

export const MAX_BRIEF = 7000;
export const MAX_PLAYBOOK = 700;
export const MAX_LANE_GUARD = 200;
/** The brief carries only a compact tail of the log; the task keeps the rest. */
export const MAX_BRIEF_LOG_ENTRIES = 6;
export const MAX_BRIEF_LOG_TEXT = 90;
export const MAX_BRIEF_LOG_BY = 30;
export const MAX_BRIEF_WORK_LOG = 900;
/**
 * A task description can be up to 12000 characters, which is a whole prompt of
 * its own; the brief carries one clamped line so the protocol below it keeps
 * its budget.
 */
export const MAX_BRIEF_DETAILS = 600;
export const MAX_BRIEF_PLAN = 900;
export const MAX_BRIEF_DOD = 500;
export const MAX_BRIEF_PLAN_GATE = 600;

const MAX_BRIEF_TITLE = 200;
const MAX_BRIEF_ID = 120;
const MAX_BRIEF_PROJECT = 200;
const MAX_BRIEF_PATH = 300;
const MAX_BRIEF_BRANCH = 120;
const MAX_BRIEF_NOTES = 300;
const MAX_BRIEF_VERIFICATION = 160;
// The isolation line names one absolute path and one branch; the cap keeps the
// line inside the "every brief line is bounded" budget and leaves the brief
// under 3200 characters for the usual fixture values.
const MAX_BRIEF_ISOLATION = 480;

/**
 * The post-implementation app check. It is universal: every brief carries it
 * because the decision belongs to the DIFF, not to the task's lane or title,
 * and the user runs the app after the task. Two bounded lines under
 * MAX_APP_CHECK: the triggers, the Computer Use action, the explicit "not
 * because it is frontend" rule, and the manual fallback. A docs-only change
 * still reads it and decides there is nothing to exercise.
 */
export const MAX_APP_CHECK = 500;
const APP_CHECK_HEADER = 'Post-implementation app check (all tasks):';
const APP_CHECK_INSTRUCTION = "after implementing/fixing, inspect the diff and affected flow. If it touches user-visible controls/actions (buttons, forms, menus, dialogs, navigation, sign-in/sign-out, mobile/desktop screens) or needs an in-app action to verify, use DSH Computer Use on the running build, reproduce the flow, record_test kind 'visual' with the result. Do not use Computer Use only because the task is frontend. If it cannot be exercised, record a manual check and say why.";

/**
 * The post-implementation review gate. It is universal: every workflow gets
 * it, because the brief is the only place a task chat learns the verdict step.
 * Two ASCII lines under MAX_REVIEW_BLOCK: one fresh read-only reviewer that did
 * not write the change, the evidence it needs, and the `record_verdict` write
 * the author must never make. The docs-only exception is explicit so a copy
 * change does not spend a reviewer's context, and the wording is compact enough
 * that the app check below it and the protocol tail still fit under MAX_BRIEF.
 */
export const MAX_REVIEW_BLOCK = 500;
const REVIEW_HEADER = 'Post-implementation review (all tasks, before done):';
const REVIEW_INSTRUCTION = 'spawn ONE fresh read-only reviewer subagent that did not write the change; give it the task id, DoD, changed files, verification output and diff/branch/SHA; require PASS/FAIL with concrete findings; it records task_board action "record_verdict" with the head SHA - never the author. Fix FAIL findings, request one re-review; no reviewer hierarchy. Docs-only: a self-review may replace the independent reviewer.';

/**
 * Mode paragraphs. Each is one line, stays under MAX_PLAYBOOK, and names the
 * method the mode owes: unit before code, verification on the real surface, and
 * who may approve the work. The text is deliberately ASCII.
 */
const WORKFLOW_PLAYBOOKS = {
  quick: 'Quick workflow: small fix, docs, or one-file change. State the unit in three lines in your first message, implement, run the scoped checks, and verify on the real surface with the command and its output; one self-review. Do NOT spawn implementation subagents; for runtime code the only subagent allowed is the ONE fresh read-only reviewer in the review block; do NOT create worktrees, and do NOT run the full gate when the scoped check covers it; target roughly <= 15 tool calls. Do not load superagent-philosophy or poteto-mode.',
  standard: 'Standard workflow: normal feature or bugfix. Load the superagent-philosophy skill through Verify: Intake (read paths, run baseline), state the unit, smallest diff, verify on the real surface with command and output. Use todo_write when more than two steps. Get ONE independent verdict (the review block above); the author never approves their own work. Never bypass a failing gate.',
  deep: 'Deep workflow: multi-unit, migration, security, release or risky work. Load superagent-philosophy and poteto-mode, run the full program: Intake -> units -> independent critic -> implement unit by unit -> verify each on the real surface with command and output -> independent verdict bound to the SHA (mandatory) -> the full gate -> land only through the repo\'s land gate ("potato land") -> report merged PRs and escapes per hundred (potato status/quality). Isolate in a git worktree via create_worktree when parallel chats are possible, report its path, and write the next step to .poteto/task-<slug>.md.',
};

const HOW_TO_WORK = [
  'How to work here:',
  "- Read the project's AGENTS.md/instructions/skills before editing; its gates decide what ships.",
  '- State the unit before code: consumer, smallest observable change, done predicate, verify command.',
  '- Smallest correct diff: no drive-by refactors or speculative features.',
  '- Verify on the real surface and capture the command plus its output; a green unit list is not proof.',
];

/**
 * How the task chat is expected to spend its turns. It is short enough to fit
 * next to the protocol, and it names the one append action and its cadence so a
 * new chat does not need the user to explain the work-log habit again.
 */
const WORKING_AGREEMENT = [
  'Working agreement:',
  '- Start with one agent; delegate only genuinely independent work; no manager-of-managers hierarchy.',
  '- Keep a compact work log: after each meaningful decision or step, call task_board action "append_work_log" with one or two sentences (what/why/next), not a transcript.',
  "- Stop when the task's Definition of Done, verification and evidence are satisfied; no busywork.",
  '- Re-read the task work log after compaction or continuation.',
];

const TOKEN_DISCIPLINE = 'Token discipline (deepseek-flash): stop at the done predicate; keep output bounded; final report <= 10 lines.';

const HARNESS_LEVERAGE = "Harness leverage: todo_write, subagent, create_worktree, the repository's own check scripts, Computer Use.";

/** One interpolated value: single line, bounded, no interpolation markers. */
function safeLine(value, max) {
  const text = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ')
    .replace(/[{}]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/**
 * One multi-line block (the recorded plan): control characters are removed but
 * newlines stay meaningful; the block is bounded by the caller's budget.
 */
function safeBlock(value, max) {
  const text = String(value ?? '')
    .replace(/\r\n?/gu, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/gu, '')
    .trim();
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/** The plan-first instruction, scaled by workflow, plan presence and approval. */
function planGateText(workflow, hasPlan, approved) {
  if (workflow === 'quick') {
    return 'Quick plan: call task_board action "record_plan" with 3 bullets (goal, change, verify), then proceed.';
  }
  if (hasPlan && approved) return '';
  if (hasPlan) {
    return 'Plan gate: a plan is recorded but NOT approved. Do not edit. Ask the user to approve it; after approval call task_board action "record_plan" with the same plan and approved:true. The task board then arms the goal; work only after that.';
  }
  return 'Plan gate: this task must be planned before code. If plan mode is active: explore first, call exit_plan_mode with the plan, and do not edit until approved. If plan mode is not active: call task_board action "record_plan" with the plan and STOP; ask the user to approve; do not edit until they reply. After approval: call record_plan with the approved plan and approved:true; the task board arms the goal; then follow the workflow playbook.';
}

/** Render the bounded Definition-of-Done checklist for the brief. */
function dodBlock(raw, max) {
  const items = Array.isArray(raw)
    ? raw.filter(item => item !== null && typeof item === 'object' && typeof item.text === 'string')
    : [];
  if (items.length === 0) return ['Definition of Done: not set — add 2-4 items with set_dod.'];
  const done = items.filter(item => item.done === true).length;
  const lines = [`Definition of Done (${done}/${items.length}):`];
  let used = lines[0].length;
  for (const item of items.slice(0, 8)) {
    const text = safeLine(item.text, 120);
    if (text === '') continue;
    const line = `- [${item.done === true ? 'x' : ' '}] ${text}`;
    if (used + line.length + 1 > max) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines;
}

/**
 * The method paragraph for one workflow mode (DESIGN-V3-P2 §P2.2). Pure and
 * total: an unknown or stale value reads as `standard`, so a malformed stored
 * task still gets a usable prompt.
 *
 * @param {string} workflow `quick`, `standard` or `deep`
 * @returns {string} one bounded ASCII line
 */
export function buildWorkflowPlaybook(workflow) {
  const mode = WORKFLOWS.includes(workflow) ? workflow : DEFAULT_WORKFLOW;
  return safeLine(WORKFLOW_PLAYBOOKS[mode], MAX_PLAYBOOK);
}

function verificationLine(lastTest) {
  if (lastTest === null || typeof lastTest !== 'object') return 'none yet';
  const result = lastTest.result === 'fail' ? 'fail' : lastTest.result === 'pass' ? 'pass' : '';
  if (result === '') return 'none yet';
  const kind = TEST_KINDS.includes(lastTest.kind) ? lastTest.kind : 'automated';
  const at = safeLine(lastTest.at, 40);
  return at === '' ? `${result} · ${kind}` : `${result} · ${kind} · ${at}`;
}

/** One stored ISO timestamp as a compact `MM-DD HH:mm` label. */
function briefTimestamp(value) {
  const text = safeLine(value, 40);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/u.exec(text);
  return match === null ? text : `${match[2]}-${match[3]} ${match[4]}:${match[5]}`;
}

/** One compact log line, or '' for a malformed entry. */
function briefWorkLogEntry(entry) {
  if (entry === null || typeof entry !== 'object') return '';
  const text = safeLine(entry.text, MAX_BRIEF_LOG_TEXT);
  if (text === '') return '';
  const by = safeLine(entry.by, MAX_BRIEF_LOG_BY);
  return `- ${briefTimestamp(entry.at)}${by === '' ? '' : ` ${by}`}: ${text}`;
}

/**
 * The newest work-log entries, newest last like the stored log. The section is
 * bounded by MAX_BRIEF_WORK_LOG: it starts at the newest entry and stops at the
 * first line that would not fit, so the reader loses the oldest previews, never
 * the most recent decision.
 */
function recentWorkLog(raw) {
  const log = Array.isArray(raw) ? raw.slice(-MAX_BRIEF_LOG_ENTRIES) : [];
  const lines = [];
  let used = 0;
  for (let index = log.length - 1; index >= 0; index -= 1) {
    const line = briefWorkLogEntry(log[index]);
    if (line === '') continue;
    if (used + line.length + 1 > MAX_BRIEF_WORK_LOG) break;
    lines.unshift(line);
    used += line.length + 1;
  }
  return lines;
}

/**
 * Build the English prompt for a chat started from one task.
 *
 * @param {object} input
 * @param {object} input.task the stored task
 * @param {{ title?: string, path?: string|null } | null} [input.project] resolved project
 * @param {{ path?: string, branch?: string } | null} [input.worktree] isolation the chat starts in
 * @param {object} [input.state] the board state; its `autoComputerUse` setting decides whether the app check rides in the brief
 * @returns {string} bounded plain-text prompt
 */
export function buildTaskBrief({ task, project, worktree, state } = {}) {
  const source = task !== null && typeof task === 'object' ? task : {};
  const title = safeLine(source.title, MAX_BRIEF_TITLE) || '(untitled task)';
  const id = safeLine(source.id, MAX_BRIEF_ID) || '(unknown)';
  const status = typeof source.status === 'string' && source.status !== '' ? source.status : 'todo';
  const priority = typeof source.priority === 'string' && source.priority !== '' ? source.priority : 'normal';
  const workflow = WORKFLOWS.includes(source.workflow) ? source.workflow : DEFAULT_WORKFLOW;
  const lane = LANES.includes(source.lane) ? source.lane : DEFAULT_LANE;
  // A missing state reads as the settings defaults, which keep the check on.
  // The setting is the only switch; the task's lane and text decide nothing.
  const includeAppCheck = normalizeSettings(state?.settings).autoComputerUse === true;
  const projectTitle = safeLine(project?.title, MAX_BRIEF_PROJECT) || 'Unknown project';
  const projectPath = typeof project?.path === 'string' && project.path.trim() !== ''
    ? safeLine(project.path, MAX_BRIEF_PATH)
    : 'no project path';
  const notes = safeLine(source.notes, MAX_BRIEF_NOTES) || 'none';
  const details = typeof source.description === 'string'
    ? safeLine(source.description, MAX_BRIEF_DETAILS)
    : '';
  const verification = safeLine(verificationLine(source.lastTest), MAX_BRIEF_VERIFICATION);
  const isolationPath = typeof worktree?.path === 'string' && worktree.path.trim() !== ''
    ? safeLine(worktree.path, MAX_BRIEF_PATH)
    : '';
  const isolationBranch = typeof worktree?.branch === 'string' && worktree.branch.trim() !== ''
    ? safeLine(worktree.branch, MAX_BRIEF_BRANCH)
    : '(unknown)';
  const isolation = isolationPath === ''
    ? null
    : safeLine(`Isolation: worktree ${isolationPath} on branch ${isolationBranch}`, MAX_BRIEF_ISOLATION);
  const hasPlan = typeof source.plan === 'string' && source.plan.trim() !== '';
  const planApproved = source.planApproved === true;
  const planText = hasPlan ? safeBlock(source.plan, MAX_BRIEF_PLAN) : '';
  const planGate = safeLine(planGateText(workflow, hasPlan, planApproved), MAX_BRIEF_PLAN_GATE);
  const planLabel = planApproved
    ? 'Plan (approved; follow it and update at checkpoints):'
    : 'Plan (recorded but NOT approved; do not edit until approval):';
  const dodLines = dodBlock(source.dod, MAX_BRIEF_DOD);
  const workLog = recentWorkLog(source.workLog);
  // `newest last` matches the stored order; the hint keeps a new chat from
  // reading the tail as the oldest decision.
  const workLogBlock = workLog.length === 0
    ? ['Recent work log: none yet.']
    : ['Recent work log (newest last):', ...workLog];

  const lines = [
    "You are working on a task from the user's Task board.",
    `Task: ${title} (id: ${id}, status: ${status}, priority: ${priority}) | Workflow: ${workflow} | Lane: ${lane}`,
    `Project: ${projectTitle} (${projectPath})`,
    ...(isolation === null ? [] : [isolation]),
    ...(planGate === '' ? [] : [planGate, '']),
    ...(planText === '' ? [] : [planLabel, planText, '']),
    ...dodLines,
    '',
    `Notes: ${notes}`,
    ...(details === '' ? [] : [`Details: ${details}`]),
    `Last verification: ${verification}`,
    `Lane guard (${lane}): before done, ${laneGuard(lane)}.`,
    '',
    REVIEW_HEADER,
    REVIEW_INSTRUCTION,
    '',
    // Every task gets the app check: a backend or docs task may still touch a
    // control, and a frontend task may touch nothing a person can click.
    ...(includeAppCheck
      ? [APP_CHECK_HEADER, safeLine(APP_CHECK_INSTRUCTION, MAX_APP_CHECK), '']
      : []),
    ...WORKING_AGREEMENT,
    ...workLogBlock,
    '',
    'Before finishing:',
    "1. Run the relevant checks/tests (use the project's documented commands).",
    '2. Record the result with the task_board tool:',
    `   action "record_test", id "${id}", result "pass" | "fail", kind "automated" | "manual" | "visual", note "<what you ran / what you saw on screen>".`,
    `   Guard gate: action "record_guard" records the lane checks.`,
    `3. Update the task: task_board action "update", id "${id}", status "done" only if the work is complete and verification passed; otherwise keep "doing" and state what remains.`,
    `4. Optional: action "record_summary", id "${id}", what/why/touched/verify/risks/screenshot.`,
    'Do not invent a passing verification; if something cannot be run, record result "fail" with the reason.',
    'Done needs a complete DoD and a free WIP slot.',
    '',
    ...HOW_TO_WORK,
    '',
    buildWorkflowPlaybook(workflow),
    '',
    TOKEN_DISCIPLINE,
    HARNESS_LEVERAGE,
  ];

  const text = lines.join('\n');
  return text.length > MAX_BRIEF ? `${text.slice(0, MAX_BRIEF - 1)}…` : text;
}
