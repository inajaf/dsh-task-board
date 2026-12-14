window.__ModuleLoader__.load({
  id: '@inajaf/dsh-task-board',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'task-board';
    const CHANNEL = '/task-board';
    const PANEL_KEY = 'task-board';
    const POLL_INTERVAL_MS = 12000;
    const ALL_PROJECTS = 'all';
    const INBOX_ID = 'inbox';
    const MAX_ANALYSES = 8;
    // P0.1: the exact override reason the Tasks page sends for a forced done.
    const MANUAL_DONE_REASON = 'manual override from the Tasks page';
    // P0.2/P0.3 host endpoints accept at most 20 ids per call.
    const PR_IDS_MAX = 20;
    const CI_LABEL_KEYS = { success: 'ciSuccess', failure: 'ciFailure', pending: 'ciPending' };
    // P1.1: host caps a task's Definition-of-Done list at 10 items.
    const DOD_MAX = 10;
    // P5: the host bounds a task's context at 12000 characters; the client
    // clamps again so a hand-edited state file cannot grow a panel.
    const DESCRIPTION_MAX = 12000;
    // Plan gate: the host bounds an approved plan at 6000 characters; the
    // client clamps again so a hand-edited state file cannot grow the editor.
    const PLAN_MAX = 6000;
    // P6: the host keeps at most 30 work-log entries per task and bounds each
    // text at 300 characters; the client clamps again so a hand-edited state
    // file cannot grow a row, and so the input never sends more than the host
    // stores.
    const WORKLOG_MAX = 30;
    const WORKLOG_TEXT_MAX = 300;
    const WORKLOG_BY_MAX = 80;
    // P2.11: the picker lists recent sessions, capped like the host response.
    const SESSION_PICKER_MAX = 20;
    // Task-creation extras: at most twenty attachments per task, and images
    // follow the local attachment backend's source limit.
    const ATTACHMENT_MAX = 20;
    const ATTACHMENT_FILE_MAX_BYTES = 100 * 1024 * 1024;
    // Only these raster formats become model-visible image content; anything
    // else is attached as a generic file the agent can read by path.
    const IMAGE_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    const NO_MODEL_KEY = '';
    // P1.2: dueAt is a calendar date, never a timestamp.
    const DUE_AT_RE = /^\d{4}-\d{2}-\d{2}$/;
    // P1.3: priority filter values; 'all' is the default.
    const PRIORITY_FILTERS = ['all', 'high', 'normal', 'low'];

    const PRIORITY_KEYS = {
      low: 'priorityLow',
      normal: 'priorityNormal',
      high: 'priorityHigh',
    };
    // Suggestion kinds are a host enum; the badge renders localized labels.
    const KIND_KEYS = {
      missing: 'kindMissing',
      improve: 'kindImprove',
      next: 'kindNext',
    };
    // Priority chip cycles normal -> high -> low -> normal (DESIGN.md §5.3).
    const NEXT_PRIORITY = {
      normal: 'high',
      high: 'low',
      low: 'normal',
    };
    // P2: workflow is a host-normalized task field; an absent value reads as standard.
    const WORKFLOW_DEFAULT = 'standard';
    const WORKFLOW_ORDER = ['quick', 'standard', 'deep'];
    const WORKFLOW_KEYS = {
      quick: 'workflowQuick',
      standard: 'workflowStandard',
      deep: 'workflowDeep',
    };
    const NEXT_WORKFLOW = {
      quick: 'standard',
      standard: 'deep',
      deep: 'quick',
    };
    // P3.1: lane is a host-normalized task field. The row chip cycles this
    // order, and an absent/unknown value reads as general.
    const LANE_ORDER = ['general', 'backend', 'frontend', 'docs', 'security', 'data', 'infra'];
    const LANE_KEYS = {
      general: 'laneGeneral',
      backend: 'laneBackend',
      frontend: 'laneFrontend',
      docs: 'laneDocs',
      security: 'laneSecurity',
      data: 'laneData',
      infra: 'laneInfra',
    };
    const NEXT_LANE = {
      general: 'backend',
      backend: 'frontend',
      frontend: 'docs',
      docs: 'security',
      security: 'data',
      data: 'infra',
      infra: 'general',
    };
    // Plan gate: a task goal is host-recorded per linked session; the row chip
    // renders the phase and nothing in this client mutates the goal.
    const GOAL_PHASE_KEYS = {
      active: 'goalChipActive',
      paused: 'goalChipPaused',
      blocked: 'goalChipBlocked',
      complete: 'goalChipComplete',
    };
    const VERDICT_RESULT_KEYS = {
      pass: 'verdictPass',
      fail: 'verdictFail',
    };
    // P3.2: a guard record is the lane's recorded evidence. The host bounds it
    // (8 checks, 80-char names, 300-char notes); the client clamps again so a
    // hand-edited state file cannot grow the row or the panel without limit.
    const GUARD_RESULT_KEYS = {
      pass: 'guardPass',
      fail: 'guardFail',
    };
    const GUARD_MAX_CHECKS = 8;
    const GUARD_MAX_NAME = 80;
    const GUARD_MAX_NOTE = 300;
    // P3.3: readiness reasons are stable host codes; unknown codes stay
    // visible as the code rather than disappearing into an empty panel.
    const MERGE_REASON_KEYS = {
      not_done: 'mergeReasonNotDone',
      test_required: 'mergeReasonTestRequired',
      dod_incomplete: 'mergeReasonDodIncomplete',
      verdict_required: 'mergeReasonVerdictRequired',
      guard_required: 'mergeReasonGuardRequired',
      no_project_path: 'mergeReasonNoProjectPath',
      no_github: 'mergeReasonNoGithub',
      no_pr: 'mergeReasonNoPr',
      ci_not_green: 'mergeReasonCiNotGreen',
      // P4.2: the task itself is ready, but a member of its merge group is not.
      group_not_ready: 'mergeReasonGroupNotReady',
    };
    // P4.2: a group name is a short explicit label; the host trims to the same
    // bound, and the client clamps again so a hand-edited state file stays small.
    const MERGE_GROUP_MAX = 60;
    // Group members show the same status words the board's column headings use.
    const GROUP_STATUS_KEYS = {
      todo: 'groupTodo',
      doing: 'groupDoing',
      done: 'groupDone',
    };
    const MERGE_URL_RE = /^https?:\/\//iu;
    const EMPTY_LIST = [];
    const EMPTY_PROJECTS = [];
    // P2.10: the help card lists these eleven sections, in this order.
    const HELP_SECTIONS = [
      ['helpSec1Title', 'helpSec1Body'],
      ['helpSec2Title', 'helpSec2Body'],
      ['helpSec3Title', 'helpSec3Body'],
      ['helpSec4Title', 'helpSec4Body'],
      ['helpSec5Title', 'helpSec5Body'],
      ['helpSec6Title', 'helpSec6Body'],
      ['helpSec7Title', 'helpSec7Body'],
      ['helpSec8Title', 'helpSec8Body'],
      ['helpSec9Title', 'helpSec9Body'],
      ['helpSec10Title', 'helpSec10Body'],
      ['helpSec11Title', 'helpSec11Body'],
    ];

    // ---- Locale dictionaries (DESIGN.md §5.4) -------------------------------
    // en/zh are required baselines; zh ships English copy for v1 by contract.
    const en = {
      panel: 'Tasks',
      title: 'Task board',
      subtitle: '{open} open · {projects} projects',
      addPlaceholder: 'Add a task…',
      add: 'Add',
      project: 'Project',
      allProjects: 'All projects',
      inbox: 'Inbox',
      filterOpen: 'Open',
      filterDone: 'Done',
      filterAll: 'All',
      groupDoing: 'In progress',
      groupTodo: 'Next',
      groupDone: 'Done',
      emptyTitle: 'No tasks here yet',
      emptyBody: 'Capture what you need to do, or let the AI draft the scope of this project.',
      emptyCta: 'Draft with AI',
      audit: 'AI audit',
      auditRunning: 'AI is reviewing the board…',
      auditAll: 'Review all projects',
      auditProject: 'Review this project',
      auditHint: 'Reads the board, the project outline and recent Git activity (commits, merges, pushed branches).',
      refresh: 'Refresh',
      backToChat: 'Back to chat',
      priorityLow: 'Low',
      priorityNormal: 'Normal',
      priorityHigh: 'High',
      kindMissing: 'Missing',
      kindImprove: 'Improve',
      kindNext: 'Next',
      markDoing: 'Start task',
      markDone: 'Mark done',
      reopen: 'Reopen task',
      priorityAction: 'Change priority',
      delete: 'Delete task',
      edit: 'Edit title',
      suggestionAdd: 'Add task',
      suggestionDismiss: 'Dismiss',
      suggestionAdded: 'Added',
      suggestionDismissed: 'Dismissed',
      auditSummary: 'AI review',
      auditFailed: 'The AI review failed.',
      retry: 'Retry',
      loadFailed: 'Could not load the task board.',
      noModel: 'No default model is available for the AI review.',
      modelLine: 'model: {model}',
      statePathHint: 'Stored in {path}',
      hint: 'Ask the agent “what’s left?” — it reads this board.',
      doneSection: 'Done ({count})',
      unknownProject: 'Unknown project',
      errorUnknown: 'Something went wrong.',
      // V2 keys (DESIGN-V2.md §7.2); zh is an en copy, ru carries the contract copy.
      startChat: 'Start chat',
      openChat: 'Open chat',
      sessionRunning: 'running',
      sessionWaiting: 'waiting',
      sessionIdle: 'session',
      sessionUnknown: '—',
      testPass: 'Test passed',
      testFail: 'Test failed',
      verifiedPass: 'verified: {kind} · {time}',
      verifiedFail: 'failed: {kind} · {time}',
      kindAutomated: 'automated',
      kindManual: 'manual',
      kindVisual: 'visual (Computer Use)',
      testVisual: 'Visual pass',
      hintTestVisual: 'Record a pass after checking the real screen with Computer Use',
      issueCreate: 'Create issue',
      issueCreating: 'creating issue…',
      issueClosed: 'closed',
      issueError: 'issue error',
      autoIssues: 'Auto-issue',
      autoIssuesHint: 'Create GitHub issues for new tasks and close them when the work is done',
      pmAdvice: 'PM advice',
      analysisAudit: 'AI audit',
      analysisPm: 'PM advice',
      analysisRelease: 'Release review',
      releaseHint: 'Production-readiness review: can this ship, what blocks it, and which unfinished tasks lack evidence?',
      verdictReady: 'Ready to ship',
      verdictNearly: 'Almost ready',
      verdictNotReady: 'Not ready',
      verdictLabel: 'Release verdict',
      discussAnalysis: 'Discuss with agent',
      discussAnalysisHint: 'Open a chat with the reviewer context and turn this review into a production plan',
      chatUnavailable: 'Chat is unavailable in this window',
      chatOpenFailed: 'Chat was created (session {id}) but this window could not open it — find it in the left sidebar.',
      chatStartFailed: 'Could not start a chat',
      chatPromptFailed: 'The session was created, but the message was not sent',
      testRecorded: 'Verification recorded',
      issueSyncFailed: 'Could not update the issue',
      sessionLinkFailed: 'Could not link the task to the session',
      // P2.11 keys (DESIGN-V3-P2.md §P2.11): continue in a warmed chat.
      continueChat: 'Continue in chat',
      continueHint: 'Continue in an existing chat — reuses the project context already loaded there; use /compact in a long chat to compress history',
      continueTitle: 'Continue in an existing chat',
      continueLoading: 'Loading recent chats…',
      continueEmpty: 'No recent chats yet. Start a new chat below.',
      continueError: 'Could not continue in that chat.',
      continueNew: 'New chat',
      continueSearch: 'Search chats…',
      continueNoMatch: 'No chats match that search.',
      continueLinkedTo: 'Linked to {title}',
      continueMoved: 'Continued here; unlinked from {n} other task(s)',
      sessionUntitled: 'Untitled chat',
      // P0 keys (DESIGN-V3-P0.md §P0.5.5); zh is an en copy, ru carries the contract copy.
      recordPass: 'Record pass',
      markDoneAnyway: 'Mark done anyway',
      verificationRequired: 'A passed check is required before this task can be done',
      ciSuccess: 'CI passed',
      ciFailure: 'CI failed',
      ciPending: 'CI running',
      doneOverride: 'done with verification override',
      prChip: 'PR {number}',
      // P1 keys (DESIGN-V3-P1.md §P1.1–P1.5); zh is an en copy below.
      dodChip: 'DoD {done}/{total}',
      dodTitle: 'Definition of Done',
      dodAdd: 'Add item',
      dodRemove: 'Remove item',
      dodPlaceholder: 'New checklist item…',
      dodIncomplete: 'Definition of Done is incomplete',
      openDod: 'Open checklist',
      dueChip: 'Due {date}',
      dueDate: 'Due date',
      dueOverdue: 'overdue',
      sortDue: 'By due date',
      searchPlaceholder: 'Search tasks…',
      priorityFilter: 'Priority',
      priorityAll: 'All priorities',
      metrics: 'Metrics',
      metricsFailed: 'Could not load metrics.',
      close: 'Close',
      metricsCycle: 'Average cycle time',
      metricsDone7: 'Done (7 days)',
      metricsDone30: 'Done (30 days)',
      metricsWip: 'In progress / limit',
      metricsWipOff: 'off',
      metricsPassRate: 'Pass rate',
      metricsOverrides: '{n} overrides',
      metricsReopened: 'Reopened',
      metricsOverdue: 'Overdue',
      metricsWeek: 'Done per week',
      metricsProjects: 'By project',
      metricsNoData: 'No data yet',
      weeklyDone: '{n} done',
      weeklyDigest: 'Weekly digest',
      wipLimitLabel: 'WIP limit',
      autoCiTasks: 'Auto CI tasks',
      autoCiTasksHint: 'Create a high-priority task when a PR check fails',
      weeklyDigestHint: 'Run a board-wide PM review automatically once a week',
      runDigest: 'Run digest now',
      digestBadge: 'Weekly digest',
      digestRan: 'Weekly digest created',
      digestFailed: 'The weekly digest failed.',
      wipLimitReached: 'The WIP limit is reached',
      daysShort: 'd',
      // P2 keys (DESIGN-V3-P2.md §P2.5); zh is an en copy.
      workflowQuick: 'Quick',
      workflowStandard: 'Standard',
      workflowDeep: 'Deep',
      workflowLabel: 'Workflow',
      workflowHint: 'Process depth for the task chat: quick = no subagents, deep = full gate and independent verdict',
      // Task-creation extras: files and model/effort for the first task chat.
      attachFiles: 'Attach files',
      attachHint: 'Attach files to the first chat started from this task',
      attachRemove: 'Remove attachment',
      attachChip: 'Files {n}',
      attachFailed: 'Attachment upload failed',
      attachTooLarge: 'Image is larger than 20 MB',
      attachLimit: 'At most {max} attachments per task',
      modelLabel: 'Model',
      modelDefault: 'Default model',
      modelLoading: 'Loading models…',
      modelUnavailable: 'Models unavailable',
      modelHint: 'Model for the first chat started from this task; choosing one also sets the DSH default model',
      effortLabel: 'Effort',
      effortHint: 'Reasoning effort for the chosen model',
      effortDefault: 'Default effort',
      effortNoModelHint: 'Choose a model to pick its reasoning effort',
      effortNoneHint: 'This model has no reasoning effort levels',
      chatModelFailed: 'The chat started, but the chosen model could not be applied',
      chatAttachFailed: 'The chat started, but some attachments were not sent',
      // P2.8 keys (DESIGN-V3-P2.md §P2.8): in-plugin help and control hints.
      helpButton: 'How to use',
      helpTitle: 'How to use the board',
      helpIntro: 'Everything the board does, in short. Escape closes this panel.',
      helpClose: 'Close help',
      updateAvailable: 'Task Board {version} is available',
      updateReview: 'Review update',
      updateCheck: 'Check for updates',
      updateChecking: 'Checking for updates…',
      updateCurrent: 'Task Board {version} is up to date.',
      updateUnsupportedLink: 'This copy is linked from source and cannot update itself. Update the checkout and restart DSH.',
      updateUnsupportedGit: 'This copy was installed from Git. Update it from Discover.',
      updateUnsupported: 'Updates are not available for this installation. Open Plugins → Installed → Task Board to check.',
      updateFailed: 'Could not check for updates. Try again.',
      updateManualPath: 'Open Plugins → Installed → Task Board to update.',
      updateHelpTitle: 'Updates',
      updateHelpBody: 'Task Board checks for a newer published release and lets DSH install it after you confirm. It never installs updates silently.',
      helpSec1Title: 'Quick start',
      helpSec1Body: 'Create a task, choose a project, workflow, model and files; Enter adds it. Start chat runs it and sends the attachments.',
      helpSec2Title: 'Workflow modes',
      helpSec2Body: 'Quick: small fixes, no subagents. Standard: normal work, one review. Deep: full method, land gate. Git chats run in their own worktree/branch, so parallel tasks never edit the same files.',
      helpSec3Title: 'Verification and done',
      helpSec3Body: 'Done needs a recorded pass and all DoD items; override only with a written reason. Completed tasks also get an optional PM summary: what changed, why, and how to verify.',
      helpSec4Title: 'Definition of Done',
      helpSec4Body: 'Add up to 10 checks; done refuses while any item is still open.',
      helpSec5Title: 'Chat from a task',
      helpSec5Body: 'Start chat sends the brief; continue reuses a warmed chat. Context keeps details; the brief decides the app check after implementation; the work log keeps decisions. Details supports voice input.',
      helpSec6Title: 'GitHub',
      helpSec6Body: 'With github.com and gh authenticated each task gets an issue assigned to your gh user; PR/CI chips; issue close/reopen syncs the task; assign PRs too; auto-issues toggle in the header.',
      helpSec7Title: 'Planning',
      helpSec7Body: 'Set priority and due date; use search, filters and due sort; set a WIP limit (2-3 recommended). AI audit and PM advice skip tasks already on the board and earlier suggestions.',
      helpSec8Title: 'Metrics and weekly digest',
      helpSec8Body: 'Cycle time, done 7/30, pass rate, overrides, reopenings, projects; the weekly digest. Lanes, verdict and guard gates, Mesh and merge readiness. Explicit merge groups gate related tasks jointly.',
      helpSec9Title: 'Parallel work',
      helpSec9Body: 'Different projects run in parallel; one repo needs worktrees or sequential Deep tasks, one PR at a time. Visual verification follows the affected flow after implementation, not task type or lane.',
      helpSec10Title: 'Limits and tips',
      helpSec10Body: 'GitHub needs gh auth; the board is local JSON; keep WIP small; do not let the agent merge into main; refresh after a plugin update.',
      hintAdd: 'Type a task title and press Enter to add',
      hintProject: 'Choose the project this task belongs to',
      hintFilter: 'Show open, done or all tasks',
      hintSearch: 'Search tasks by title, notes or project',
      hintPriorityFilter: 'Filter tasks by priority',
      hintSortDue: 'Sort tasks by due date',
      hintMetrics: 'Show cycle time, completion and verification metrics',
      hintWipLimit: 'Limit tasks in progress; 2-3 recommended',
      hintRunDigest: 'Run the weekly PM review now',
      hintDone: 'Mark done after a recorded pass; click again to reopen',
      hintDoing: 'Move to in progress; click again to move back',
      hintTestPass: 'Record a passing test manually',
      hintTestFail: 'Record a failing test manually',
      hintGatePass: 'Record a pass to unlock done',
      hintGateForce: 'Mark done without a pass, with a recorded reason',
      hintOpenDod: 'Open the checklist and close its items',
      hintSessionChip: 'Linked chat session status',
      hintIssueChip: 'GitHub issue for this task',
      hintPrChip: 'Pull request linked to this task',
      hintProjectRail: 'Filter tasks by project',
      hintEmptyCta: 'Ask the AI to draft tasks from the project state',
      hintAddSuggestion: 'Create a task from this suggestion',
      hintDismissSuggestion: 'Hide this suggestion',
      hintAnalysisMode: 'AI audit, release review or PM advice for the selected project',
      // P2.9 keys (DESIGN-V3-P2.md §P2.9): hidden duplicate suggestions.
      analysisFiltered: '{n} suggestion(s) already in the backlog, on the board or done were hidden',
      backlog: 'AI backlog',
      backlogHint: 'Every suggestion from every AI review, reconciled with tasks: Ideas, On board, Archive',
      backlogIdeas: 'Ideas',
      backlogOnBoard: 'On board',
      backlogArchive: 'Archive',
      backlogEmptyIdeas: 'No new ideas — everything is on the board or done.',
      backlogEmptyOnBoard: 'No suggestions linked to tasks yet.',
      backlogEmptyArchive: 'Nothing completed or dismissed yet.',
      backlogAdd: 'Add task',
      backlogDismiss: 'Dismiss',
      backlogTask: 'Task: {status}',
      backlogSeen: 'seen {n}×',
      backlogDismissed: 'dismissed',
      backlogDeferred: 'deferred',
      backlogLimit: 'Limit',
      backlogLimitHint: 'Maximum active AI ideas per project, counting tasks generated from them',
      backlogProject: '{project}',
      analysisCapacity: '{n} suggestion(s) not added — the AI backlog limit is {limit} active. Finish or dismiss current ideas first.',
      analysisFilteredDone: '{n} of those matched completed tasks and were not repeated',
      hintBacklog: 'Open the AI backlog: suggestions from all reviews, deduplicated and reconciled',
      // P2.10 keys (DESIGN-V3-P2.md §P2.10): manual AI runs are project-scoped.
      selectProjectFirst: 'Choose a project first — AI audit, release review and PM advice work inside one project',
      scopeHint: 'AI audit, release review and PM advice work inside one project — pick it in the left column.',
      auditWhat: "Scans this project's board, outline and recent Git activity; proposes missing, improve and next tasks",
      pmHint: "Reviews this project's backlog as a PM: priority, scope risks, process and order",
      helpSec11Title: 'AI audit and PM advice',
      helpSec11Body: "AI audit: this project's board, outline and Git; proposes missing, improve and next tasks. PM advice: backlog priority, scope risks, order. Skip board and earlier suggestions; digest is board-wide.",
      // P2.12 keys (DESIGN-V3-P2.md §P2.12): PM completion summary.
      summaryChip: 'Summary',
      summaryWhat: 'What changed',
      summaryWhy: 'Why',
      summaryTouched: 'Touched',
      summaryVerify: 'Verify manually',
      summaryRisks: 'Risks',
      summaryScreenshot: 'Screenshot',
      autoSummary: 'PM summary',
      autoSummaryHint: 'Write a short PM summary when a task is completed',
      // P2.13 keys: on-demand summary for tasks finished before P2.12.
      generateSummary: 'Generate summary',
      generateSummaryHint: 'Ask the AI to write the PM completion note for this finished task',
      // P3.1 keys (DESIGN-V3-P3.md §P3.1): lanes, verifier verdict, mesh.
      mesh: 'Mesh',
      meshClose: 'Close mesh',
      meshLoading: 'Loading the mesh…',
      meshEmpty: 'No lane data yet',
      meshLanes: 'Lanes',
      meshWorkflowMix: 'Workflow mix',
      meshHealth: 'Verdict pass {pass}/{total} · guard pass {guardPass}/{guardTotal}',
      meshOutcome: 'Shipped {shipped} · escaped {escaped} · reviewed {reviewed}/{total} · guarded {guarded}/{guardTotal}',
      lane: 'Lane',
      laneAuto: 'Auto',
      laneGeneral: 'General',
      laneBackend: 'Backend',
      laneFrontend: 'Frontend',
      laneDocs: 'Docs',
      laneSecurity: 'Security',
      laneData: 'Data',
      laneInfra: 'Infra',
      laneHint: 'Task lane: click to cycle lanes; auto-triage picks it from the title and notes',
      laneUserHint: 'Lane set by hand: click to cycle lanes',
      verdictPass: 'Verified by reviewer',
      verdictFail: 'Review failed',
      verdictMissing: 'No verdict',
      verdictGate: 'Require verifier verdict',
      verdictGateHint: 'Block done until an independent reviewer records a pass',
      verdictRequired: 'An independent reviewer must record a pass before this task can be done',
      verdictNote: 'Note',
      verdictSha: 'SHA {sha}',
      verdictBy: 'By {name}',
      // P3.2 keys (DESIGN-V3-P3.md §P3.2): lane guard record and gate.
      guardPass: 'Pass',
      guardFail: 'Fail',
      guardMissing: 'No guard',
      guardGate: 'Require guard',
      guardGateHint: 'Block done until the lane guard is recorded as a pass',
      guardChecks: 'Checks',
      // P3.3 keys (DESIGN-V3-P3.md §P3.3): read-only merge readiness.
      mergeCheck: 'Check merge',
      mergeReady: 'Ready to merge',
      mergeNotReady: 'Not ready',
      mergeNoPr: 'No PR',
      mergeCheckFailed: 'Could not check merge readiness',
      mergeCi: 'CI',
      mergeRoutine: 'Routine',
      mergeReasons: 'Reasons',
      mergeReasonNotDone: 'The task is not done',
      mergeReasonTestRequired: 'A passing verification is required',
      mergeReasonDodIncomplete: 'The DoD checklist is incomplete',
      mergeReasonVerdictRequired: 'A passing verdict is required',
      mergeReasonGuardRequired: 'A passing guard is required',
      mergeReasonNoProjectPath: 'The project has no local path',
      mergeReasonNoGithub: 'GitHub is not available for this project',
      mergeReasonNoPr: 'No open pull request was found',
      mergeReasonCiNotGreen: 'CI is not green',
      // P4.2 keys (DESIGN-V3-P4.md §P4.2): explicit merge groups.
      mergeGroup: 'Merge group',
      mergeGroupPlaceholder: 'Merge group (optional)',
      mergeGroupChip: 'Group: {name}',
      mergeGroupAdd: 'Group',
      mergeGroupHint: 'Tasks in one explicit merge group merge together: every member must be ready before any of them merges',
      mergeGroupReady: 'Group ready',
      mergeGroupBlocked: 'Group blocked',
      mergeGroupTasks: 'Merge order',
      mergeGroupSave: 'Save group',
      mergeGroupClear: 'Clear',
      mergeGroupSaving: 'Saving…',
      mergeReasonGroupNotReady: 'Another task in the merge group is not ready',
      // P3.1/P3.2 mesh labels and coverage.
      meshVerdicts: 'Verdicts',
      meshGuards: 'Guards',
      // P4.1 keys (DESIGN-V3-P4.md §P4.1): worktree isolation per task chat.
      worktreeChip: 'Worktree',
      worktreeTitle: 'Branch {branch} · {path}',
      worktreeHint: 'This chat works in its own git worktree; commits stay on this branch until you open/merge a PR',
      workspaceIsolation: 'Shared checkout',
      workspaceIsolationHint: 'Not a git repository (or isolation is off): parallel tasks edit the same files',
      worktreeChats: 'Worktree per chat',
      worktreeChatsHint: 'Start task chats in a separate git worktree/branch when the project is a git repo',
      // CLIENT-TASK-TEAMWORK: Agent teamwork is enabled when a task chat starts.
      teamworkChats: 'Agent teamwork in task chats',
      teamworkChatsHint: 'Task chats start with Agent teamwork enabled; teammates and the shared board improve complex work but cost more tokens.',
      // CLIENT-POST-IMPLEMENTATION-APP-CHECK: the brief inspects the diff and
      // decides the app check after implementation; no task type predicts it.
      autoComputerUse: 'Computer Use after implementation',
      autoComputerUseHint: 'Task chats inspect the diff and use Computer Use only when the change affects buttons, forms, navigation or other in-app actions; otherwise they record the manual check.',
      // P5 keys: the Russian context generated for a task on demand.
      taskContext: 'Context',
      taskContextHint: 'Show or hide the AI context for this task',
      taskContextEmpty: 'No context yet. Add details or ask the AI to explain this task.',
      taskExplainRu: 'Explain with AI',
      taskRefreshContext: 'Refresh description',
      taskContextLoading: 'Writing the context…',
      taskContextFailed: 'Could not generate the context',
      taskContextAiNote: 'AI-generated context; may be incomplete',
      // CLIENT-DESCRIPTION-EDITOR: the task title is too short to hold the
      // scope, so the same description field is also editable by hand.
      details: 'Details',
      detailsPlaceholder: 'What exactly needs to be done…',
      detailsSave: 'Save details',
      detailsClear: 'Clear',
      detailsEdit: 'Edit details',
      detailsSaving: 'Saving…',
      detailsFailed: 'Could not save the details',
      // Plan gate keys: the approved markdown plan and the per-session goal.
      plan: 'Plan',
      planHint: 'Markdown plan for this task; the chat plans before code and approval arms the goal.',
      planEmpty: 'No plan yet. Start a plan chat, or write the plan here.',
      planSave: 'Save plan',
      planClear: 'Clear',
      planSaving: 'Saving…',
      planFailed: 'Could not save the plan',
      planChip: 'Plan',
      planApproved: 'Plan approved',
      planPending: 'Pending approval',
      planApprovedChip: 'Plan ✓',
      planApprovedHint: 'The plan is approved; the task goal can now run.',
      planApprove: 'Approve plan',
      planApproveHint: 'Approve the recorded plan; this arms the task goal.',
      goalChipActive: 'Goal',
      goalChipPaused: 'Goal paused',
      goalChipBlocked: 'Goal blocked',
      goalChipComplete: 'Goal done',
      planTask: 'Plan this task',
      replan: 'Re-plan',
      planTaskBusy: 'Starting…',
      planTaskError: 'Could not start the plan-mode chat',
      planModeFailed: 'The chat started, but plan mode could not be enabled.',
      goalFailed: 'The chat started, but the goal could not be created.',
      voiceHint: 'Dictate the details',
      voiceStarting: 'Requesting microphone…',
      voiceRecording: 'Recording… click the microphone to stop',
      voiceTranscribing: 'Transcribing…',
      voiceStop: 'Stop recording and transcribe',
      voiceCancel: 'Cancel recording',
      voiceDismiss: 'Dismiss the voice message',
      voicePermission: 'Microphone permission was denied. Allow it in the browser and try again.',
      voiceUnavailable: 'Voice input is unavailable. Enable the Voice input plugin in Plugins.',
      voiceNotReady: 'Voice recognition is not ready. Open Plugins → Voice input to prepare it.',
      voiceEmpty: 'No speech was recognized. Try again.',
      voiceTooLarge: 'The recording is too long for the voice input limit.',
      voiceFailed: 'Voice transcription failed. Try again.',
      voiceLanguageUnsupported: 'This voice provider does not support the current interface language.',
      voiceNoRussian: 'The built-in SenseVoice voice provider does not support Russian. Configure a Russian-capable speech provider in Plugins → Voice input.',
      voiceWrongLanguage: 'The voice provider returned Chinese/Japanese/Korean text for your speech. Configure a speech provider that supports the current interface language.',
      // P6 keys: a compact per-task work log (decisions and next actions),
      // not a chat transcript.
      workLog: 'Work log',
      workLogHint: 'Show or hide the compact work log: short decisions and next actions that survive compaction',
      workLogEmpty: 'No entries yet. Record the decision or the next step so it survives a fresh chat.',
      workLogPlaceholder: 'Decision or next step…',
      workLogAdd: 'Add',
      workLogSaving: 'Saving…',
      workLogFailed: 'Could not add the work log entry',
      workLogBy: 'by {name}',
      workLogCharLimit: 'Up to {n} characters',
    };
    const zh = Object.assign({}, en, {
      updateAvailable: 'Task Board {version} 已发布',
      updateReview: '查看更新',
      updateCheck: '检查更新',
      updateChecking: '正在检查更新…',
      updateCurrent: 'Task Board {version} 已是最新版本。',
      updateUnsupportedLink: '此副本从源代码链接，无法自行更新。请更新代码并重启 DSH。',
      updateUnsupportedGit: '此副本从 Git 安装。请在 Discover 中更新。',
      updateUnsupported: '此安装不支持检查更新。请打开 插件 → 已安装 → Task Board 检查。',
      updateFailed: '无法检查更新，请重试。',
      updateManualPath: '打开 插件 → 已安装 → Task Board 进行更新。',
      updateHelpTitle: '更新',
      updateHelpBody: 'Task Board 会检查已发布的新版本，并在你确认后由 DSH 安装。它不会静默安装更新。',
    });
    const ru = {
      panel: 'Задачи',
      title: 'Доска задач',
      subtitle: '{open} открыто · проектов: {projects}',
      addPlaceholder: 'Добавить задачу…',
      add: 'Добавить',
      project: 'Проект',
      allProjects: 'Все проекты',
      inbox: 'Входящие',
      filterOpen: 'Открытые',
      filterDone: 'Готовые',
      filterAll: 'Все',
      groupDoing: 'В работе',
      groupTodo: 'Дальше',
      groupDone: 'Готово',
      emptyTitle: 'Здесь пока пусто',
      emptyBody: 'Запишите, что нужно сделать, или попросите ИИ набросать план по проекту.',
      emptyCta: 'Собрать план с ИИ',
      audit: 'ИИ-аудит',
      auditRunning: 'ИИ изучает доску…',
      auditAll: 'Проверить все проекты',
      auditProject: 'Проверить этот проект',
      auditHint: 'Учитывает доску, контур проекта и свежую git-историю: коммиты, мерджи, запушенные ветки.',
      refresh: 'Обновить',
      backToChat: 'К чату',
      priorityLow: 'Низкий',
      priorityNormal: 'Обычный',
      priorityHigh: 'Высокий',
      kindMissing: 'Не хватает',
      kindImprove: 'Доработать',
      kindNext: 'Дальше',
      markDoing: 'Взять в работу',
      markDone: 'Отметить готовой',
      reopen: 'Вернуть в работу',
      priorityAction: 'Изменить приоритет',
      delete: 'Удалить задачу',
      edit: 'Изменить название',
      suggestionAdd: 'В задачи',
      suggestionDismiss: 'Скрыть',
      suggestionAdded: 'Добавлено',
      suggestionDismissed: 'Скрыто',
      auditSummary: 'ИИ-разбор',
      auditFailed: 'ИИ-аудит не удался.',
      retry: 'Повторить',
      loadFailed: 'Не удалось загрузить доску задач.',
      noModel: 'Нет модели по умолчанию для ИИ-аудита.',
      modelLine: 'модель: {model}',
      statePathHint: 'Файл: {path}',
      hint: 'Спросите агента «что осталось?» — он видит эту доску.',
      doneSection: 'Готово ({count})',
      unknownProject: 'Неизвестный проект',
      errorUnknown: 'Что-то пошло не так.',
      // V2 keys (DESIGN-V2.md §7.2), copy verbatim from the contract.
      startChat: 'В чат',
      openChat: 'Открыть чат',
      sessionRunning: 'работает',
      sessionWaiting: 'ждёт ответа',
      sessionIdle: 'сессия',
      sessionUnknown: '—',
      testPass: 'Тест пройден',
      testFail: 'Тест не пройден',
      verifiedPass: 'проверено: {kind} · {time}',
      verifiedFail: 'не прошло: {kind} · {time}',
      kindAutomated: 'авто',
      kindManual: 'вручную',
      kindVisual: 'визуально (Computer Use)',
      testVisual: 'Визуальная проверка',
      hintTestVisual: 'Записать проход после проверки реального экрана через Computer Use',
      issueCreate: 'Создать issue',
      issueCreating: 'создаём issue…',
      issueClosed: 'закрыт',
      issueError: 'ошибка issue',
      autoIssues: 'Авто-issue',
      autoIssuesHint: 'Создавать issue на GitHub для новых задач и закрывать их при завершении',
      pmAdvice: 'PM-совет',
      analysisAudit: 'AI-аудит',
      analysisPm: 'PM-совет',
      analysisRelease: 'Релиз-ревью',
      releaseHint: 'Проверка готовности к продакшену: можно ли выпускать, что мешает и каким незавершённым задачам не хватает доказательств?',
      verdictReady: 'Готово к релизу',
      verdictNearly: 'Почти готово',
      verdictNotReady: 'Не готово',
      verdictLabel: 'Вердикт релиза',
      discussAnalysis: 'Обсудить с агентом',
      discussAnalysisHint: 'Открыть чат с контекстом ревью и превратить его в план выхода в продакшен',
      chatUnavailable: 'Чат недоступен в этом окне',
      chatOpenFailed: 'Чат создан (сессия {id}), но окно не смогло его открыть — найдите сессию в левой панели.',
      chatStartFailed: 'Не удалось начать чат',
      chatPromptFailed: 'Сессия создана, но сообщение не отправлено',
      testRecorded: 'Проверка записана',
      issueSyncFailed: 'Не удалось обновить issue',
      sessionLinkFailed: 'Не удалось связать задачу с сессией.',
      // P2.11 keys (DESIGN-V3-P2.md §P2.11): continue in a warmed chat.
      continueChat: 'Продолжить в чате',
      continueHint: 'Продолжить в существующем чате — переиспользует уже загруженный контекст проекта; в длинном чате выполните /compact, чтобы сжать историю',
      continueTitle: 'Продолжить в существующем чате',
      continueLoading: 'Загружаем недавние чаты…',
      continueEmpty: 'Недавних чатов пока нет. Начните новый ниже.',
      continueError: 'Не удалось продолжить в этом чате.',
      continueNew: 'Новый чат',
      continueSearch: 'Поиск чатов…',
      continueNoMatch: 'По этому запросу чатов нет.',
      continueLinkedTo: 'Связан с «{title}»',
      continueMoved: 'Чат переиспользован; перенесён из других задач: {n}',
      sessionUntitled: 'Чат без названия',
      // P0 keys (DESIGN-V3-P0.md §P0.5.5), copy verbatim from the contract.
      recordPass: 'Прогнать проверку',
      markDoneAnyway: 'Готово без теста',
      verificationRequired: 'Для «готово» нужна пройденная проверка',
      ciSuccess: 'CI прошёл',
      ciFailure: 'CI упал',
      ciPending: 'CI идёт',
      doneOverride: 'выполнено с обходом проверки',
      prChip: 'PR {number}',
      // P1 keys (DESIGN-V3-P1.md §P1.1–P1.5).
      dodChip: 'Чек-лист {done}/{total}',
      dodTitle: 'Критерии готовности',
      dodAdd: 'Добавить пункт',
      dodRemove: 'Удалить пункт',
      dodPlaceholder: 'Новый пункт…',
      dodIncomplete: 'Не все пункты Definition of Done выполнены',
      openDod: 'Открыть чек-лист',
      dueChip: 'Срок {date}',
      dueDate: 'Срок',
      dueOverdue: 'просрочено',
      sortDue: 'По сроку',
      searchPlaceholder: 'Поиск задач…',
      priorityFilter: 'Приоритет',
      priorityAll: 'Все приоритеты',
      metrics: 'Метрики',
      metricsFailed: 'Не удалось загрузить метрики.',
      close: 'Закрыть',
      metricsCycle: 'Средний цикл',
      metricsDone7: 'Готово (7 дней)',
      metricsDone30: 'Готово (30 дней)',
      metricsWip: 'В работе / лимит',
      metricsWipOff: 'выкл.',
      metricsPassRate: 'Доля проверок',
      metricsOverrides: 'обходов: {n}',
      metricsReopened: 'Возвращено',
      metricsOverdue: 'Просрочено',
      metricsWeek: 'Готово по неделям',
      metricsProjects: 'По проектам',
      metricsNoData: 'Пока нет данных',
      weeklyDone: 'готово: {n}',
      weeklyDigest: 'Недельный дайджест',
      wipLimitLabel: 'WIP-лимит',
      autoCiTasks: 'Задачи из CI',
      autoCiTasksHint: 'Создавать задачу с высоким приоритетом при падении проверок PR',
      weeklyDigestHint: 'Раз в неделю автоматически запускать PM-обзор всей доски',
      runDigest: 'Запустить дайджест',
      digestBadge: 'Недельный дайджест',
      digestRan: 'Недельный дайджест создан',
      digestFailed: 'Не удалось создать недельный дайджест.',
      wipLimitReached: 'Достигнут лимит WIP',
      daysShort: 'дн.',
      // P2 keys (DESIGN-V3-P2.md §P2.5).
      workflowQuick: 'Быстро',
      workflowStandard: 'Стандарт',
      workflowDeep: 'Глубоко',
      workflowLabel: 'Процесс',
      workflowHint: 'Глубина процесса для чата по задаче: быстро — без субагентов, глубоко — полный гейт и независимое ревью',
      // Файлы и выбор модели/усилия для первого чата по задаче.
      attachFiles: 'Прикрепить файлы',
      attachHint: 'Прикрепить файлы к первому чату, запущенному из этой задачи',
      attachRemove: 'Убрать вложение',
      attachChip: 'Файлы: {n}',
      attachFailed: 'Не удалось загрузить вложение',
      attachTooLarge: 'Изображение больше 20 МБ',
      attachLimit: 'Не больше {max} вложений на задачу',
      modelLabel: 'Модель',
      modelDefault: 'Модель по умолчанию',
      modelLoading: 'Загружаем модели…',
      modelUnavailable: 'Модели недоступны',
      modelHint: 'Модель для первого чата из этой задачи; выбор также меняет модель DSH по умолчанию',
      effortLabel: 'Усилие',
      effortHint: 'Уровень рассуждений для выбранной модели',
      effortDefault: 'Усилие по умолчанию',
      effortNoModelHint: 'Сначала выберите модель, чтобы выбрать уровень рассуждений',
      effortNoneHint: 'У этой модели нет уровней рассуждений',
      chatModelFailed: 'Чат запущен, но выбранную модель применить не удалось',
      chatAttachFailed: 'Чат запущен, но часть вложений не отправилась',
      // P2.8 keys (DESIGN-V3-P2.md §P2.8).
      helpButton: 'Как пользоваться',
      helpTitle: 'Как пользоваться доской',
      helpIntro: 'Коротко обо всём, что умеет доска. Esc закрывает панель.',
      helpClose: 'Закрыть справку',
      updateAvailable: 'Доступна версия Task Board {version}',
      updateReview: 'Открыть обновление',
      updateCheck: 'Проверить обновления',
      updateChecking: 'Проверяем обновления…',
      updateCurrent: 'Task Board {version} — последняя версия.',
      updateUnsupportedLink: 'Эта копия подключена из исходников и не может обновиться сама. Обновите репозиторий и перезапустите DSH.',
      updateUnsupportedGit: 'Эта копия установлена из Git. Обновите её через Discover.',
      updateUnsupported: 'Для этой установки проверка обновлений недоступна. Откройте «Плагины → Установленные → Task Board».',
      updateFailed: 'Не удалось проверить обновления. Попробуйте ещё раз.',
      updateManualPath: 'Откройте «Плагины → Установленные → Task Board», чтобы обновить.',
      updateHelpTitle: 'Обновления',
      updateHelpBody: 'Task Board проверяет новые выпуски, а DSH устанавливает их после вашего подтверждения. Тихая установка не выполняется.',
      helpSec1Title: 'Быстрый старт',
      helpSec1Body: 'Создайте задачу, выберите проект, процесс, модель и файлы; Enter добавляет. «В чат» запускает работу и отправляет вложения.',
      helpSec2Title: 'Режимы процесса',
      helpSec2Body: 'Быстро — мелкие правки без субагентов. Стандарт — обычная работа, одно ревью. Глубоко — полный метод и гейт. В Git-проекте чат идёт в своём worktree и ветке; параллельные задачи не правят те же файлы.',
      helpSec3Title: 'Проверка и готово',
      helpSec3Body: 'Для «готово» нужны пройденная проверка и все пункты чек-листа; обход только с записанной причиной. У готовых задач есть необязательное PM-резюме: что изменилось, почему и как проверить.',
      helpSec4Title: 'Критерии готовности',
      helpSec4Body: 'До 10 пунктов; «готово» не сработает, пока хоть один открыт.',
      helpSec5Title: 'Чат из задачи',
      helpSec5Body: '«В чат» отправляет бриф; «Продолжить» переиспользует чат. «Контекст» хранит детали; бриф решает, нужна ли проверка приложения после реализации; журнал — решения. Голосовой ввод — в деталях.',
      helpSec6Title: 'GitHub',
      helpSec6Body: 'При github.com и авторизованном gh задача получает issue, назначенный вашему gh-пользователю; чипы PR/CI; закрытие или переоткрытие синхронизирует; PR назначайте так же; авто-issue в шапке.',
      helpSec7Title: 'Планирование',
      helpSec7Body: 'Задайте приоритет и срок; используйте поиск, фильтры и сортировку по сроку; WIP-лимит 2-3. ИИ-аудит и PM-совет не предлагают задачи, уже стоящие на доске, и прошлые предложения.',
      helpSec8Title: 'Метрики и дайджест',
      helpSec8Body: 'Цикл, готово 7/30, доля проверок, обходы, возвраты, проекты; дайджест по неделе. Направления, вердикт, гард, меш, готовность к мержу. Явные merge-группы контролируют связанные задачи вместе.',
      helpSec9Title: 'Параллельная работа',
      helpSec9Body: 'Проекты параллельны; в одном репозитории — worktree или последовательные задачи, мердж по одному PR. Визуальная проверка — после реализации по затронутому сценарию, а не по типу или направлению.',
      helpSec10Title: 'Ограничения и советы',
      helpSec10Body: 'GitHub требует gh auth; доска — локальный JSON; держите WIP малым; не давайте агенту мерджить в main; после обновления обновите страницу.',
      hintAdd: 'Введите название задачи и нажмите Enter',
      hintProject: 'Проект, к которому относится задача',
      hintFilter: 'Показать открытые, готовые или все задачи',
      hintSearch: 'Поиск по названию, заметкам и проекту',
      hintPriorityFilter: 'Фильтр задач по приоритету',
      hintSortDue: 'Сортировать задачи по сроку',
      hintMetrics: 'Показать метрики: цикл, готовность, проверки',
      hintWipLimit: 'Лимит задач в работе; рекомендуется 2-3',
      hintRunDigest: 'Запустить недельный PM-обзор сейчас',
      hintDone: 'Готово после записанной проверки; нажмите ещё раз, чтобы вернуть',
      hintDoing: 'Взять в работу; нажмите ещё раз, чтобы вернуть',
      hintTestPass: 'Записать пройденную проверку вручную',
      hintTestFail: 'Записать неудачную проверку вручную',
      hintGatePass: 'Записать проверку, чтобы открыть «готово»',
      hintGateForce: 'Отметить готовой без проверки, с записанной причиной',
      hintOpenDod: 'Открыть чек-лист и закрыть пункты',
      hintSessionChip: 'Статус связанной сессии',
      hintIssueChip: 'Issue на GitHub для этой задачи',
      hintPrChip: 'Pull request, связанный с задачей',
      hintProjectRail: 'Фильтр задач по проекту',
      hintEmptyCta: 'Попросить ИИ собрать задачи по состоянию проекта',
      hintAddSuggestion: 'Создать задачу из этой подсказки',
      hintDismissSuggestion: 'Скрыть эту подсказку',
      hintAnalysisMode: 'AI-аудит, релиз-ревью или PM-совет по выбранному проекту',
      // P2.9 keys (DESIGN-V3-P2.md §P2.9): hidden duplicate suggestions.
      analysisFiltered: '{n} предложений уже в бэклоге, на доске или сделаны — скрыто',
      backlog: 'AI-бэклог',
      backlogHint: 'Все предложения всех ИИ-ревью, сверенные с задачами: Идеи, На доске, Архив',
      backlogIdeas: 'Идеи',
      backlogOnBoard: 'На доске',
      backlogArchive: 'Архив',
      backlogEmptyIdeas: 'Новых идей нет — всё уже на доске или сделано.',
      backlogEmptyOnBoard: 'Пока нет предложений, связанных с задачами.',
      backlogEmptyArchive: 'Пока ничего не сделано и не скрыто.',
      backlogAdd: 'В задачи',
      backlogDismiss: 'Скрыть',
      backlogTask: 'Задача: {status}',
      backlogSeen: 'встречалось {n}×',
      backlogDismissed: 'скрыто',
      backlogDeferred: 'отложено',
      backlogLimit: 'Лимит',
      backlogLimitHint: 'Максимум активных AI-идей на проект, считая созданные из них задачи',
      backlogProject: '{project}',
      analysisCapacity: '{n} предложений не добавлено — лимит AI-бэклога {limit} активных. Сначала завершите или скройте текущие идеи.',
      analysisFilteredDone: '{n} из них совпали со сделанными задачами и не повторяются',
      hintBacklog: 'Открыть AI-бэклог: предложения всех ревью, без дублей и со сверкой с задачами',
      // P2.10 keys (DESIGN-V3-P2.md §P2.10): manual AI runs are project-scoped.
      selectProjectFirst: 'Сначала выберите проект — AI-аудит, релиз-ревью и PM-совет работают внутри одного проекта',
      scopeHint: 'AI-аудит, релиз-ревью и PM-совет работают внутри одного проекта — выберите его в левой колонке.',
      auditWhat: 'Читает доску проекта, контур и свежую git-историю; предлагает недостающие, доработки и следующие задачи',
      pmHint: 'Разбирает бэклог проекта как PM: приоритет, риски объёма, процесс и порядок',
      helpSec11Title: 'AI-аудит и PM-совет',
      helpSec11Body: 'AI-аудит читает доску, контур проекта и git-историю; PM-совет разбирает бэклог: приоритет, риски объёма, порядок. Оба пропускают задачи на доске и прошлые предложения; дайджест — по всей доске.',
      // P2.12 keys (DESIGN-V3-P2.md §P2.12): PM completion summary.
      summaryChip: 'Резюме',
      summaryWhat: 'Что изменилось',
      summaryWhy: 'Почему',
      summaryTouched: 'Затронуто',
      summaryVerify: 'Проверить вручную',
      summaryRisks: 'Риски',
      summaryScreenshot: 'Скриншот',
      autoSummary: 'PM-резюме',
      autoSummaryHint: 'Писать короткое PM-резюме при завершении задачи',
      // P2.13 keys: on-demand summary for tasks finished before P2.12.
      generateSummary: 'Сгенерировать саммари',
      generateSummaryHint: 'Попросить AI написать PM-саммари для завершённой задачи',
      // P3.1 keys (DESIGN-V3-P3.md §P3.1): lanes, verifier verdict, mesh.
      mesh: 'Меш',
      meshClose: 'Закрыть меш',
      meshLoading: 'Загружаем меш…',
      meshEmpty: 'Пока нет данных по направлениям',
      meshLanes: 'Направления',
      meshWorkflowMix: 'Процессы',
      meshHealth: 'Вердикт: {pass}/{total} · гард: {guardPass}/{guardTotal}',
      meshOutcome: 'Выпущено {shipped} · переоткрыто {escaped} · отревьюено {reviewed}/{total} · guard {guarded}/{guardTotal}',
      lane: 'Направление',
      laneAuto: 'Авто',
      laneGeneral: 'Общее',
      laneBackend: 'Бэкенд',
      laneFrontend: 'Фронтенд',
      laneDocs: 'Документация',
      laneSecurity: 'Безопасность',
      laneData: 'Данные',
      laneInfra: 'Инфраструктура',
      laneHint: 'Направление задачи: нажмите, чтобы переключить; авто-триаж ставит его по названию и заметкам',
      laneUserHint: 'Направление задано вручную: нажмите, чтобы переключить',
      verdictPass: 'Проверено ревьюером',
      verdictFail: 'Ревью не прошло',
      verdictMissing: 'Нет вердикта',
      verdictGate: 'Требовать вердикт ревьюера',
      verdictGateHint: 'Не закрывать задачу, пока независимый ревьюер не запишет пройденную проверку',
      verdictRequired: 'Для «готово» независимый ревьюер должен записать пройденный вердикт',
      verdictNote: 'Заметка',
      verdictSha: 'SHA {sha}',
      verdictBy: 'От {name}',
      // P3.2 keys (DESIGN-V3-P3.md §P3.2): lane guard record and gate.
      guardPass: 'Пройдено',
      guardFail: 'Не пройдено',
      guardMissing: 'Нет гарда',
      guardGate: 'Требовать гард',
      guardGateHint: 'Не закрывать задачу, пока гард направления не записан как пройденный',
      guardChecks: 'Проверки',
      // P3.3 keys (DESIGN-V3-P3.md §P3.3): read-only merge readiness.
      mergeCheck: 'Проверить мерж',
      mergeReady: 'Готово к мержу',
      mergeNotReady: 'Не готово',
      mergeNoPr: 'Нет PR',
      mergeCheckFailed: 'Не удалось проверить готовность к мержу',
      mergeCi: 'CI',
      mergeRoutine: 'Рутинная',
      mergeReasons: 'Причины',
      mergeReasonNotDone: 'Задача не закрыта',
      mergeReasonTestRequired: 'Нужна пройденная проверка',
      mergeReasonDodIncomplete: 'Чек-лист готовности не выполнен',
      mergeReasonVerdictRequired: 'Нужен пройденный вердикт',
      mergeReasonGuardRequired: 'Нужен пройденный гард',
      mergeReasonNoProjectPath: 'У проекта нет локального пути',
      mergeReasonNoGithub: 'GitHub недоступен для этого проекта',
      mergeReasonNoPr: 'Открытый pull request не найден',
      mergeReasonCiNotGreen: 'CI не зелёный',
      // P4.2 keys (DESIGN-V3-P4.md §P4.2): explicit merge groups.
      mergeGroup: 'Группа мерджа',
      mergeGroupPlaceholder: 'Группа мерджа (необязательно)',
      mergeGroupChip: 'Группа: {name}',
      mergeGroupAdd: 'Группа',
      mergeGroupHint: 'Задачи одной явной группы мерджа идут вместе: пока не готова хотя бы одна из них, не мерджится ни одна',
      mergeGroupReady: 'Группа готова',
      mergeGroupBlocked: 'Группа заблокирована',
      mergeGroupTasks: 'Порядок мерджа',
      mergeGroupSave: 'Сохранить группу',
      mergeGroupClear: 'Очистить',
      mergeGroupSaving: 'Сохраняем…',
      mergeReasonGroupNotReady: 'Другая задача группы мерджа ещё не готова',
      // P3.1/P3.2 mesh labels and coverage.
      meshVerdicts: 'Вердикты',
      meshGuards: 'Гарды',
      // P4.1 keys (DESIGN-V3-P4.md §P4.1): worktree isolation per task chat.
      worktreeChip: 'Worktree',
      worktreeTitle: 'Ветка {branch} · {path}',
      worktreeHint: 'Этот чат работает в своём git-worktree; коммиты остаются в этой ветке, пока вы не откроете или не смерджите PR',
      workspaceIsolation: 'Общий чекаут',
      workspaceIsolationHint: 'Не git-репозиторий (или изоляция выключена): параллельные задачи правят одни и те же файлы',
      worktreeChats: 'Worktree на чат',
      worktreeChatsHint: 'Запускать чаты задач в отдельном git-worktree и ветке, если проект — git-репозиторий',
      // CLIENT-TASK-TEAMWORK: Agent teamwork включён при старте чата задачи.
      teamworkChats: 'Agent teamwork в чатах задач',
      teamworkChatsHint: 'Чаты задач стартуют с включённым Agent teamwork; напарники и общая доска помогают в сложной работе, но расходуют больше токенов.',
      // CLIENT-POST-IMPLEMENTATION-APP-CHECK: бриф смотрит дифф и решает про
      // проверку приложения после реализации; тип задачи её не предсказывает.
      autoComputerUse: 'Computer Use после реализации',
      autoComputerUseHint: 'Чаты задач смотрят дифф и используют Computer Use, только если изменение затрагивает кнопки, формы, навигацию или другие действия в приложении; иначе они записывают ручную проверку.',
      // P5 keys: the Russian context generated for a task on demand.
      taskContext: 'Контекст',
      taskContextHint: 'Показать или скрыть контекст задачи по-русски',
      taskContextEmpty: 'Русского контекста пока нет. AI может объяснить задачу простыми словами.',
      taskExplainRu: 'Объяснить',
      taskRefreshContext: 'Обновить описание',
      taskContextLoading: 'Готовим контекст…',
      taskContextFailed: 'Не удалось сгенерировать контекст',
      taskContextAiNote: 'AI-контекст, может быть неполным',
      // CLIENT-DESCRIPTION-EDITOR: заголовок задачи слишком короткий для
      // объёма работ, поэтому то же поле description правится и вручную.
      details: 'Детали',
      detailsPlaceholder: 'Что именно нужно сделать…',
      detailsSave: 'Сохранить детали',
      detailsClear: 'Очистить',
      detailsEdit: 'Изменить детали',
      detailsSaving: 'Сохраняем…',
      detailsFailed: 'Не удалось сохранить детали',
      // Plan gate: утверждённый план в markdown и цель на сессию задачи.
      plan: 'План',
      planHint: 'План задачи в markdown; чат планирует до кода, утверждение включает цель.',
      planEmpty: 'Плана пока нет. Запустите чат планирования или запишите план здесь.',
      planSave: 'Сохранить план',
      planClear: 'Очистить',
      planSaving: 'Сохраняем…',
      planFailed: 'Не удалось сохранить план',
      planChip: 'План',
      planApproved: 'План утверждён',
      planPending: 'Ждёт утверждения',
      planApprovedChip: 'План ✓',
      planApprovedHint: 'План утверждён; цель задачи может работать.',
      planApprove: 'Утвердить план',
      planApproveHint: 'Утвердить записанный план — это включит цель задачи.',
      goalChipActive: 'Цель',
      goalChipPaused: 'Цель на паузе',
      goalChipBlocked: 'Цель заблокирована',
      goalChipComplete: 'Цель достигнута',
      planTask: 'Спланировать задачу',
      replan: 'Перепланировать',
      planTaskBusy: 'Запускаем…',
      planTaskError: 'Не удалось запустить чат планирования',
      planModeFailed: 'Чат запущен, но режим плана не включился.',
      goalFailed: 'Чат запущен, но цель не создалась.',
      voiceHint: 'Надиктовать детали',
      voiceStarting: 'Запрашиваем микрофон…',
      voiceRecording: 'Идёт запись… нажмите микрофон, чтобы остановить',
      voiceTranscribing: 'Распознаём речь…',
      voiceStop: 'Остановить запись и распознать',
      voiceCancel: 'Отменить запись',
      voiceDismiss: 'Скрыть сообщение',
      voicePermission: 'Доступ к микрофону запрещён. Разрешите его в браузере и попробуйте снова.',
      voiceUnavailable: 'Голосовой ввод недоступен. Включите плагин Voice input в Plugins.',
      voiceNotReady: 'Распознавание речи не готово. Откройте Plugins → Voice input и подготовьте его.',
      voiceEmpty: 'Речь не распознана. Попробуйте ещё раз.',
      voiceTooLarge: 'Запись слишком длинная для лимита голосового ввода.',
      voiceFailed: 'Не удалось распознать речь. Попробуйте ещё раз.',
      voiceLanguageUnsupported: 'Голосовой провайдер не поддерживает язык интерфейса.',
      voiceNoRussian: 'Встроенный провайдер SenseVoice не поддерживает русский язык. Настройте провайдера с поддержкой русского в Plugins → Voice input.',
      voiceWrongLanguage: 'Провайдер распознал речь как китайскую/японскую/корейскую. Настройте провайдера с поддержкой языка интерфейса.',
      // P6 keys: компактный журнал задачи (решения и следующие шаги),
      // а не расшифровка чата.
      workLog: 'Журнал',
      workLogHint: 'Показать или скрыть компактный журнал: короткие решения и следующие шаги, которые переживают сжатие контекста',
      workLogEmpty: 'Записей пока нет. Запишите решение или следующий шаг, чтобы они пережили новый чат.',
      workLogPlaceholder: 'Решение или следующий шаг…',
      workLogAdd: 'Добавить',
      workLogSaving: 'Сохраняем…',
      workLogFailed: 'Не удалось добавить запись в журнал',
      workLogBy: 'записал {name}',
      workLogCharLimit: 'До {n} символов',
    };

    // ---- Shared helpers -----------------------------------------------------
    function messageFor(error, t, fallbackKey) {
      const code = error && error.code;
      if (code === 'model_unavailable') return t('noModel');
      if (code === 'verification_required') return t('verificationRequired');
      if (code === 'verdict_required') return t('verdictRequired');
      if (code === 'dod_incomplete') return t('dodIncomplete');
      if (code === 'wip_limit') return t('wipLimitReached');
      if (code === 'analysis_failed' || code === 'analysis_empty' || code === 'analysis_aborted') {
        return t('auditFailed');
      }
      // P5: a description failure is explained inside the row's panel; the
      // host's English detail must never leak into a Russian interface.
      if (code === 'description_failed' || code === 'description_empty' || code === 'description_aborted') {
        return t('taskContextFailed');
      }
      const failure = error && error.rpcFailure;
      if (failure && typeof failure.message === 'string' && failure.message !== '') return failure.message;
      return t(fallbackKey || 'errorUnknown');
    }

    function relativeTime(iso, localeId) {
      const value = Date.parse(iso);
      if (!Number.isFinite(value)) return '';
      const diff = value - Date.now();
      const absolute = Math.abs(diff);
      const format = new Intl.RelativeTimeFormat(localeId || undefined, { numeric: 'auto' });
      if (absolute < 60000) return format.format(Math.round(diff / 1000), 'second');
      if (absolute < 3600000) return format.format(Math.round(diff / 60000), 'minute');
      if (absolute < 86400000) return format.format(Math.round(diff / 3600000), 'hour');
      return format.format(Math.round(diff / 86400000), 'day');
    }

    function mergeAnalysis(snapshot, analysis) {
      const existing = (snapshot.analyses || EMPTY_LIST).filter((item) => item.id !== analysis.id);
      return Object.assign({}, snapshot, {
        analyses: [analysis].concat(existing).slice(0, MAX_ANALYSES),
      });
    }

    function isKnownProject(snapshot, projectId) {
      return snapshot !== null && snapshot.projects.some((project) => project.id === projectId);
    }

    function newRequestId() {
      try {
        if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
          return globalThis.crypto.randomUUID();
        }
      } catch (error) {
        // Fall through to the timestamp id below; a prompt request id is opaque.
      }
      return 'task-board-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
    }

    function currentTimeZone() {
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return typeof zone === 'string' ? zone : '';
      } catch (error) {
        return '';
      }
    }

    // P2.11: the host reports updatedAt as epoch milliseconds while the shared
    // relativeTime helper reads ISO strings.
    function sessionUpdatedIso(value) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        const date = new Date(value);
        return Number.isFinite(date.getTime()) ? date.toISOString() : '';
      }
      if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
      return '';
    }

    // P2.11: session rows are untrusted host data; one malformed item must not
    // break the picker, and the client enforces the same 20-row bound.
    function normalizeSessionList(result) {
      if (!result || !Array.isArray(result.sessions)) return null;
      const raw = result.sessions;
      const list = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        if (id === '') continue;
        list.push({
          id,
          title: typeof item.title === 'string' ? item.title.trim() : '',
          updatedIso: sessionUpdatedIso(item.updatedAt),
          running: item.running === true,
          cwd: typeof item.cwd === 'string' ? item.cwd : '',
          linkedTaskTitle: typeof item.linkedTaskTitle === 'string' ? item.linkedTaskTitle : '',
        });
        if (list.length >= SESSION_PICKER_MAX) break;
      }
      return list;
    }

    // P2.11: a missing host endpoint arrives as an RPC failure whose message is
    // English; keep the localized sentence and append only a short detail.
    function continueErrorText(error, t) {
      const failure = error && error.rpcFailure;
      const raw = failure && typeof failure.message === 'string' && failure.message !== ''
        ? failure.message
        : (error && typeof error.message === 'string' ? error.message : '');
      const detail = raw.slice(0, 160);
      return t('continueError') + (detail !== '' ? ' — ' + detail : '');
    }

    // The host overview accepts at most 20 ids; dedupe here so a task with a
    // linked session is asked about once per refresh.
    function sessionIdsFor(snapshot) {
      const ids = [];
      const seen = {};
      const tasks = snapshot && Array.isArray(snapshot.tasks) ? snapshot.tasks : EMPTY_LIST;
      for (const task of tasks) {
        const id = task && task.sessionId;
        if (typeof id !== 'string' || id === '' || seen[id]) continue;
        seen[id] = true;
        ids.push(id);
        if (ids.length >= 20) break;
      }
      return ids;
    }

    // P0.1: only a recorded pass unlocks the normal done toggle.
    function hasPassTest(task) {
      return Boolean(task && task.lastTest && task.lastTest.result === 'pass');
    }

    // P0.2: prOverview takes at most 20 task ids and only for projects whose
    // GitHub detection succeeded in this snapshot.
    function prTaskIdsFor(snapshot) {
      const projects = snapshot && Array.isArray(snapshot.projects) ? snapshot.projects : EMPTY_PROJECTS;
      const tasks = snapshot && Array.isArray(snapshot.tasks) ? snapshot.tasks : EMPTY_LIST;
      const available = {};
      for (const project of projects) {
        if (project && project.id && project.github && project.github.available === true) {
          available[project.id] = true;
        }
      }
      const ids = [];
      for (const task of tasks) {
        if (!task || typeof task.id !== 'string' || task.id === '') continue;
        if (!available[task.projectId]) continue;
        ids.push(task.id);
        if (ids.length >= PR_IDS_MAX) break;
      }
      return ids;
    }

    function testSummary(lastTest, t, localeId) {
      if (!lastTest || typeof lastTest !== 'object') return null;
      const kind = lastTest.kind === 'visual' ? t('kindVisual') : lastTest.kind === 'manual' ? t('kindManual') : t('kindAutomated');
      const time = relativeTime(lastTest.at, localeId) || '';
      const failed = lastTest.result === 'fail';
      return {
        text: t(failed ? 'verifiedFail' : 'verifiedPass', { kind, time }),
        result: failed ? 'fail' : 'pass',
        title: typeof lastTest.note === 'string' && lastTest.note !== '' ? lastTest.note : undefined,
      };
    }

    // P1.2: today as the same UTC calendar date the host uses for its overdue
    // metric; a local-midnight difference would let the row chip and the
    // metrics card disagree about the same task.
    function todayIso() {
      return new Date().toISOString().slice(0, 10);
    }

    function normalizeDueAt(value) {
      return typeof value === 'string' && DUE_AT_RE.test(value) ? value : null;
    }

    // P2: an old snapshot or a hand-edited state file has no workflow; fall
    // back to standard rather than showing an empty chip.
    function normalizeWorkflow(value) {
      return WORKFLOW_ORDER.indexOf(value) === -1 ? WORKFLOW_DEFAULT : value;
    }

    // The Host model catalog is grouped by provider. The Add form renders one
    // flat list, so flatten it once and keep the reasoning metadata beside each
    // model; malformed groups are skipped rather than rendered.
    function flattenModelOptions(catalog) {
      const options = [];
      const groups = catalog && Array.isArray(catalog.groups) ? catalog.groups : EMPTY_LIST;
      for (const group of groups) {
        if (!group || typeof group.id !== 'string' || group.id === '' || !Array.isArray(group.models)) continue;
        const providerName = typeof group.name === 'string' && group.name !== '' ? group.name : group.id;
        for (const model of group.models) {
          if (!model || typeof model.id !== 'string' || model.id === '') continue;
          const reasoning = model.reasoning && typeof model.reasoning === 'object' ? model.reasoning : null;
          const efforts = [];
          if (reasoning && Array.isArray(reasoning.efforts)) {
            for (const effort of reasoning.efforts) {
              if (!effort || typeof effort.id !== 'string' || effort.id === '') continue;
              efforts.push({
                id: effort.id,
                name: typeof effort.name === 'string' && effort.name !== '' ? effort.name : effort.id,
              });
            }
          }
          options.push({
            key: group.id + '/' + model.id,
            provider: group.id,
            providerName,
            id: model.id,
            name: typeof model.name === 'string' && model.name !== '' ? model.name : model.id,
            efforts,
            defaultEffort: reasoning && typeof reasoning.defaultEffort === 'string' ? reasoning.defaultEffort : '',
          });
        }
      }
      return options;
    }

    // Only a supported raster image becomes image content; other images are
    // attached verbatim as files (the agent can still read them by path).
    function imageMediaType(file) {
      const type = file && typeof file.type === 'string' ? file.type.toLowerCase() : '';
      return IMAGE_MEDIA_TYPES.indexOf(type) === -1 ? null : type;
    }

    // Old snapshots and malformed host answers have no attachments; the row
    // chip reads nothing rather than rendering garbage.
    function taskAttachments(task) {
      return task && Array.isArray(task.attachments) ? task.attachments : EMPTY_LIST;
    }

    function attachmentNames(task) {
      const names = [];
      for (const attachment of taskAttachments(task)) {
        if (attachment && typeof attachment.name === 'string' && attachment.name !== '') names.push(attachment.name);
      }
      return names.join(', ');
    }

    function taskModelSelection(task) {
      const raw = task && task.modelSelection;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (typeof raw.provider !== 'string' || raw.provider === ''
        || typeof raw.model !== 'string' || raw.model === '') return null;
      return {
        provider: raw.provider,
        model: raw.model,
        reasoningEffort: typeof raw.reasoningEffort === 'string' ? raw.reasoningEffort : '',
      };
    }

    // P1.1: old snapshots have no dod; anything malformed is ignored rather
    // than rendered, so one bad item cannot break the checklist.
    function normalizeDod(task) {
      const raw = task && Array.isArray(task.dod) ? task.dod : EMPTY_LIST;
      const items = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;
        const text = item.text.trim();
        if (text === '') continue;
        items.push({
          id: typeof item.id === 'string' ? item.id : '',
          text,
          done: item.done === true,
        });
        if (items.length >= DOD_MAX) break;
      }
      return items;
    }

    function dodSummary(task) {
      const items = normalizeDod(task);
      let done = 0;
      for (const item of items) if (item.done) done += 1;
      return { items, done, total: items.length };
    }

    function hasOpenDod(task) {
      const summary = dodSummary(task);
      return summary.total > 0 && summary.done < summary.total;
    }

    // P2.12: a done row may carry an optional PM summary written when the task
    // was completed. Every field is guarded, because an old snapshot, a
    // hand-edited state file or a malformed host answer must render nothing
    // rather than break the row.
    const SUMMARY_URL_RE = /^https?:\/\//i;

    function summaryText(value) {
      return typeof value === 'string' ? value.trim() : '';
    }

    function summaryList(value) {
      const raw = Array.isArray(value) ? value : EMPTY_LIST;
      const items = [];
      for (const entry of raw) {
        const text = summaryText(entry);
        if (text !== '') items.push(text);
      }
      return items;
    }

    function normalizeSummary(task) {
      if (!task || task.status !== 'done') return null;
      const raw = task.summary;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const what = summaryText(raw.what);
      const why = summaryText(raw.why);
      const touched = summaryList(raw.touched);
      const verify = summaryList(raw.verify);
      const risks = summaryText(raw.risks);
      const screenshot = summaryText(raw.screenshot);
      if (what === '' && why === '' && touched.length === 0 && verify.length === 0
        && risks === '' && screenshot === '') return null;
      // Only an http(s) URL may ever become an href; any other value is shown
      // as plain text so a javascript: payload cannot be clicked.
      return {
        what,
        why,
        touched,
        verify,
        risks,
        screenshot,
        screenshotUrl: SUMMARY_URL_RE.test(screenshot),
      };
    }

    // P5: a task's Russian context is plain text generated by the host from the
    // task's own fields. Absent or malformed data renders the empty state, never
    // a broken panel, and the client repeats the host's 12000-char bound.
    function normalizeDescription(value) {
      if (typeof value !== 'string') return '';
      return value.trim().slice(0, DESCRIPTION_MAX);
    }

    // Plan gate: an approved plan is markdown, so newlines are meaningful;
    // only CRLF normalization and trimming apply, and empty clears the field.
    function normalizePlan(value) {
      if (typeof value !== 'string') return null;
      const plan = value.replace(/\r\n?/gu, '\n').trim().slice(0, PLAN_MAX);
      return plan === '' ? null : plan;
    }

    // Plan gate: a malformed goal renders no chip; only the four host phases
    // are accepted, and a missing activation reads as disarmed.
    function normalizeGoal(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      if (typeof GOAL_PHASE_KEYS[value.phase] !== 'string') return null;
      return {
        phase: value.phase,
        activation: value.activation === 'armed' ? 'armed' : 'disarmed',
      };
    }

    // P6: the work log is a short persistent journal (decisions and next
    // actions), not a transcript. The host may store it newest-first or
    // newest-last depending on the append implementation; the panel always
    // reads newest first, so the client detects the stored direction instead
    // of trusting it. An unreadable `at` keeps the host's own order.
    function workLogTime(iso) {
      const value = Date.parse(iso);
      return Number.isFinite(value) ? value : 0;
    }

    function normalizeWorkLog(value) {
      if (!Array.isArray(value)) return EMPTY_LIST;
      const entries = [];
      for (const item of value) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const text = typeof item.text === 'string' ? item.text.trim().slice(0, WORKLOG_TEXT_MAX) : '';
        if (text === '') continue;
        const at = typeof item.at === 'string' ? item.at.trim() : '';
        const by = typeof item.by === 'string' ? item.by.trim().slice(0, WORKLOG_BY_MAX) : '';
        entries.push({ at, text, by });
        if (entries.length >= WORKLOG_MAX) break;
      }
      if (entries.length > 1) {
        const first = workLogTime(entries[0].at);
        const last = workLogTime(entries[entries.length - 1].at);
        if (first > 0 && last > 0 && first < last) entries.reverse();
      }
      return entries;
    }

    function formatNumber(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      return Math.abs(value - Math.round(value)) < 0.05 ? String(Math.round(value)) : value.toFixed(1);
    }

    function countOrZero(value) {
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    }

    // ---- P3.1 lane, verdict and mesh helpers -------------------------------
    function normalizeLane(value) {
      return LANE_ORDER.includes(value) ? value : 'general';
    }

    // The add form sends no lane for Auto; the host then auto-triages.
    function normalizeLaneChoice(value) {
      return LANE_ORDER.includes(value) ? value : null;
    }

    // A verdict is absent unless both the object and its result survive the
    // host's shape; anything malformed renders no chip at all.
    function normalizeVerdict(task) {
      const raw = task && task.verdict;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (raw.result !== 'pass' && raw.result !== 'fail') return null;
      return {
        result: raw.result,
        note: typeof raw.note === 'string' ? raw.note.trim() : '',
        sha: typeof raw.sha === 'string' ? raw.sha.trim() : '',
        by: typeof raw.by === 'string' ? raw.by.trim() : '',
        at: typeof raw.at === 'string' && Number.isFinite(Date.parse(raw.at)) ? raw.at : '',
      };
    }

    function laneMetrics(metrics, lane) {
      const lanes = metrics && metrics.lanes && typeof metrics.lanes === 'object' ? metrics.lanes : null;
      const raw = lanes && lanes[lane] && typeof lanes[lane] === 'object' ? lanes[lane] : null;
      return {
        open: countOrZero(raw && raw.open),
        doing: countOrZero(raw && raw.doing),
        done: countOrZero(raw && raw.done),
      };
    }

    // P3.2: a guard is absent unless a complete result survives the host's
    // shape; malformed checks are dropped rather than rendered as blanks.
    function normalizeGuard(task) {
      const raw = task && task.guard;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (raw.result !== 'pass' && raw.result !== 'fail') return null;
      const checks = [];
      for (const entry of Array.isArray(raw.checks) ? raw.checks : EMPTY_LIST) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        if (entry.result !== 'pass' && entry.result !== 'fail') continue;
        const name = typeof entry.name === 'string' ? entry.name.trim() : '';
        if (name === '') continue;
        const check = { name: name.slice(0, GUARD_MAX_NAME), result: entry.result, note: '' };
        if (typeof entry.note === 'string' && entry.note.trim() !== '') {
          check.note = entry.note.trim().slice(0, GUARD_MAX_NOTE);
        }
        checks.push(check);
        if (checks.length >= GUARD_MAX_CHECKS) break;
      }
      return {
        result: raw.result,
        checks,
        note: typeof raw.note === 'string' ? raw.note.trim().slice(0, GUARD_MAX_NOTE) : '',
        by: typeof raw.by === 'string' ? raw.by.trim().slice(0, 120) : '',
        at: typeof raw.at === 'string' && Number.isFinite(Date.parse(raw.at)) ? raw.at : '',
      };
    }

    // P4.1: isolation is host-recorded. A worktree chip needs a path to show,
    // so a partial record renders nothing rather than an empty tooltip; the
    // workspace fallback is a muted, non-interactive note.
    function normalizeIsolation(task) {
      const mode = task && task.isolation;
      if (mode !== 'worktree' && mode !== 'workspace') return null;
      if (mode === 'workspace') return { mode, branch: '', path: '' };
      const path = task && typeof task.worktree === 'string' ? task.worktree.trim() : '';
      if (path === '') return null;
      return {
        mode,
        branch: task && typeof task.branch === 'string' ? task.branch.trim().slice(0, 120) : '',
        path: path.slice(0, 500),
      };
    }

    function guardTotals(tasks) {
      const totals = { pass: 0, fail: 0, without: 0 };
      for (const task of Array.isArray(tasks) ? tasks : EMPTY_LIST) {
        if (!task || task.status !== 'done') continue;
        const guard = normalizeGuard(task);
        if (guard === null) totals.without += 1;
        else if (guard.result === 'pass') totals.pass += 1;
        else totals.fail += 1;
      }
      return totals;
    }

    // Per-lane guard counts come from the snapshot; metrics.guard is
    // board-wide, so the lane rows stay truthful on their own.
    function laneGuardTotals(tasks) {
      const map = {};
      for (const lane of LANE_ORDER) map[lane] = { pass: 0, fail: 0, without: 0 };
      for (const task of Array.isArray(tasks) ? tasks : EMPTY_LIST) {
        if (!task || task.status !== 'done') continue;
        const lane = normalizeLane(task.lane);
        const guard = normalizeGuard(task);
        if (guard === null) map[lane].without += 1;
        else if (guard.result === 'pass') map[lane].pass += 1;
        else map[lane].fail += 1;
      }
      return map;
    }

    // P4.2: mergeGroup is an explicit host-normalized label. A blank or
    // non-string value means "no group": the row shows no chip and the add
    // form sends no field, so unrelated cards are never grouped by accident.
    function normalizeMergeGroup(value) {
      if (typeof value !== 'string') return '';
      return value.trim().slice(0, MERGE_GROUP_MAX);
    }

    // P3.3: readiness reasons are stable host codes; unknown codes stay visible
    // as the code rather than disappearing into an empty panel.
    function mergeReasonCodes(value, max) {
      const codes = [];
      for (const entry of Array.isArray(value) ? value : EMPTY_LIST) {
        if (typeof entry !== 'string') continue;
        const code = entry.trim();
        if (code === '' || codes.includes(code)) continue;
        codes.push(code.slice(0, 80));
        if (codes.length >= max) break;
      }
      return codes;
    }

    // P4.2: a group answer arrives in merge order (createdAt ascending). Every
    // member keeps its own state and reasons, so the panel can explain which
    // card blocks the group without another host call.
    function normalizeMergeGroupReadiness(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      const name = normalizeMergeGroup(value.name);
      if (name === '') return null;
      const tasks = [];
      for (const entry of Array.isArray(value.tasks) ? value.tasks : EMPTY_LIST) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, 300) : '';
        if (title === '') continue;
        tasks.push({
          id: typeof entry.id === 'string' ? entry.id.trim().slice(0, 200) : '',
          title,
          status: typeof entry.status === 'string' ? entry.status.trim().slice(0, 20) : '',
          ready: entry.ready === true,
          reasons: mergeReasonCodes(entry.reasons, 12),
        });
        if (tasks.length >= 50) break;
      }
      return { name, ready: value.ready === true, tasks };
    }

    // P3.3: readiness is read-only and always safe to render. Accept the
    // contract object directly, plus a `{ readiness }` wrapper defensively;
    // only an http(s) PR url may ever become an href.
    function normalizeMergeReadiness(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      const nested = value.readiness;
      const source = nested && typeof nested === 'object' && !Array.isArray(nested) ? nested : value;
      const reasons = mergeReasonCodes(source.reasons, 12);
      let pr = null;
      const rawPr = source.pr;
      if (rawPr && typeof rawPr === 'object' && !Array.isArray(rawPr)) {
        const number = Number.isInteger(rawPr.number) && rawPr.number > 0
          ? rawPr.number
          : (typeof rawPr.number === 'string' && /^\d+$/u.test(rawPr.number) ? Number(rawPr.number) : null);
        const title = typeof rawPr.title === 'string' ? rawPr.title.trim().slice(0, 300) : '';
        const urlText = typeof rawPr.url === 'string' ? rawPr.url.trim() : '';
        const url = MERGE_URL_RE.test(urlText) ? urlText : '';
        const ci = typeof rawPr.ci === 'string' ? rawPr.ci.trim().slice(0, 20) : '';
        if (number !== null || title !== '' || url !== '' || ci !== '') {
          pr = { number, title, url, ci };
        }
      }
      return {
        ready: source.ready === true,
        routine: source.routine === true,
        lane: normalizeLane(source.lane),
        workflow: normalizeWorkflow(source.workflow),
        reasons,
        pr,
        group: normalizeMergeGroupReadiness(source.group),
      };
    }

    function mergeStateOf(readiness) {
      if (readiness.ready) return 'ready';
      if (readiness.pr === null && readiness.reasons.includes('no_pr')) return 'no-pr';
      return 'not-ready';
    }

    function mergeStateLabel(state, t) {
      if (state === 'ready') return t('mergeReady');
      if (state === 'no-pr') return t('mergeNoPr');
      if (state === 'not-ready') return t('mergeNotReady');
      return t('mergeCheck');
    }

    function mergeReasonText(code, t) {
      const key = MERGE_REASON_KEYS[code];
      return key ? t(key) : code;
    }

    function verdictTotals(tasks) {
      const totals = { pass: 0, fail: 0, without: 0 };
      for (const task of Array.isArray(tasks) ? tasks : EMPTY_LIST) {
        if (!task || task.status !== 'done') continue;
        const verdict = normalizeVerdict(task);
        if (verdict === null) totals.without += 1;
        else if (verdict.result === 'pass') totals.pass += 1;
        else totals.fail += 1;
      }
      return totals;
    }

    // Per-lane verdict counts come from the snapshot because the host's
    // metrics.verdict block is board-wide; the lane rows stay truthful.
    function laneVerdictTotals(tasks) {
      const map = {};
      for (const lane of LANE_ORDER) map[lane] = { pass: 0, fail: 0, without: 0 };
      for (const task of Array.isArray(tasks) ? tasks : EMPTY_LIST) {
        if (!task || task.status !== 'done') continue;
        const lane = normalizeLane(task.lane);
        const verdict = normalizeVerdict(task);
        if (verdict === null) map[lane].without += 1;
        else if (verdict.result === 'pass') map[lane].pass += 1;
        else map[lane].fail += 1;
      }
      return map;
    }

    function workflowMix(tasks) {
      const counts = { quick: 0, standard: 0, deep: 0 };
      for (const task of Array.isArray(tasks) ? tasks : EMPTY_LIST) {
        if (!task) continue;
        counts[normalizeWorkflow(task.workflow)] += 1;
      }
      return counts;
    }

    function countCiFailures(prs) {
      const map = prs && typeof prs === 'object' ? prs : {};
      let failures = 0;
      for (const id of Object.keys(map)) {
        const pr = map[id];
        if (pr && typeof pr === 'object' && pr.ci === 'failure') failures += 1;
      }
      return failures;
    }

    // ---- Client transport (DESIGN.md §3.2 / §5.2) ---------------------------
    function createBoardSource(ctx, getSpeech = () => null, getSessionRemote = () => null) {
      function failureResult(result) {
        const failure = (result && result.error) || {};
        const error = new Error(failure.message || 'Request failed');
        error.code = failure.code;
        error.rpcFailure = failure;
        return error;
      }

      function taskBoardUrl(path) {
        // DSH 0.3 serves the renderer below `/api`, so the document-relative
        // `task-board/...` URL that worked on 0.2 reaches `/api/task-board`
        // and bypasses the Host route registered at `/task-board`. Use the
        // origin root explicitly, independent of the page's base path.
        const origin = globalThis.location && typeof globalThis.location.origin === 'string'
          ? globalThis.location.origin
          : '';
        return origin + CHANNEL + path;
      }

      async function fallbackCall(endpoint, payload, signal) {
        const rpcId = globalThis.crypto.randomUUID();
        const response = await globalThis.fetch(taskBoardUrl('/' + endpoint), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload }),
          signal,
        });
        if (!response.ok) throw new Error('task-board transport: HTTP ' + response.status);
        const body = await response.json();
        if (!body || body.type !== 'server-response' || body.rpcId !== rpcId) {
          throw new Error('task-board transport: unexpected response envelope');
        }
        const result = body.result;
        if (result && result.ok) return result.value;
        throw failureResult(result);
      }

      async function call(endpoint, payload, signal) {
        // Use the explicit root route. `connection.rpc.call` resolves its
        // channel against the renderer base (`/api` on DSH 0.3), which no
        // longer reaches the direct `/task-board` route. The envelope and
        // admission fence remain the same.
        return await fallbackCall(endpoint, payload, signal);
      }

      // The Host model catalog is the same one the main composer's model seat
      // uses; the Add form only reads it, it never changes the catalog.
      async function modelCatalog() {
        let remote = null;
        try {
          remote = getSessionRemote();
        } catch (error) {
          remote = null;
        }
        if (!remote) {
          try {
            remote = ctx.remote && ctx.remote.session ? ctx.remote.session : null;
          } catch (error) {
            remote = null;
          }
        }
        if (!remote) {
          try {
            remote = ctx.get('remote.session') || null;
          } catch (error) {
            remote = null;
          }
        }
        if (!remote || typeof remote.modelCatalog !== 'function') {
          throw new Error('model catalog is unavailable');
        }
        const result = await remote.modelCatalog();
        if (!result || result.ok !== true) {
          const failure = result && result.error ? result.error : {};
          throw new Error(typeof failure.message === 'string' ? failure.message : 'model catalog is unavailable');
        }
        return result.value;
      }

      // A raw byte upload keeps large files out of the JSON RPC envelope; the
      // route shares the board's admission fence and returns the durable
      // attachment reference the task stores.
      async function uploadAttachment(file, meta, signal) {
        const kind = meta && meta.kind === 'image' ? 'image' : 'file';
        const params = new URLSearchParams();
        params.set('kind', kind);
        if (file && typeof file.name === 'string' && file.name !== '') params.set('name', file.name);
        if (kind === 'image' && meta && typeof meta.mediaType === 'string') {
          params.set('mediaType', meta.mediaType);
        }
        const response = await globalThis.fetch(taskBoardUrl('/uploadAttachment?' + params.toString()), {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
          signal,
        });
        if (!response.ok) throw new Error('attachment upload failed: HTTP ' + response.status);
        let body = null;
        try {
          body = await response.json();
        } catch (error) {
          body = null;
        }
        if (!body || body.ok !== true) {
          const failure = body && body.error ? body.error : {};
          const error = new Error(typeof failure.message === 'string' ? failure.message : 'attachment upload failed');
          error.code = typeof failure.code === 'string' ? failure.code : 'upload_failed';
          throw error;
        }
        const attachment = body.value && body.value.attachment ? body.value.attachment : null;
        if (!attachment) throw new Error('attachment upload returned no reference');
        return attachment;
      }

      function openSession(sessionId) {
        try {
          const workspace = ctx.get('uiWorkspace');
          if (workspace?.openSession) {
            workspace.openSession(sessionId);
            return true;
          }
        } catch (error) {
          // A missing or failing workspace service must never crash a click.
        }
        return false;
      }

      // The chat-start flow is host-owned: one RPC creates the session, links
      // the task and prompts the brief, so the browser only has to open the
      // returned session id. This keeps the whole sequence testable on the Host
      // and avoids depending on the browser Remote namespaces in the page.
      async function startChat(task) {
        let started;
        try {
          started = await call('startSession', { id: task.id, timeZone: currentTimeZone() });
        } catch (error) {
          const detail = typeof error?.message === 'string' && error.message !== ''
            ? error.message.slice(0, 160)
            : '';
          return { ok: false, errorKey: 'chatStartFailed', detail };
        }
        const sessionId = started && typeof started.sessionId === 'string' ? started.sessionId : '';
        if (sessionId === '') return { ok: false, errorKey: 'chatStartFailed', detail: '' };
        return {
          ok: true,
          sessionId,
          promptFailed: started.promptFailed === true,
          linkFailed: started.linkFailed === true,
          modelFailed: started.modelFailed === true,
          attachmentsFailed: started.attachmentsFailed === true,
          planModeFailed: started.planModeFailed === true,
          goalFailed: started.goalFailed === true,
        };
      }

      return {
        snapshot: (signal) => call('snapshot', {}, signal),
        createTask: (payload, signal) => call('createTask', payload, signal),
        updateTask: (payload, signal) => call('updateTask', payload, signal),
        deleteTask: (payload, signal) => call('deleteTask', payload, signal),
        analyze: (payload, signal) => call('analyze', payload, signal),
        saveUi: (payload, signal) => call('setUi', payload, signal),
        startAnalysisChat: (payload, signal) => call('startAnalysisSession', payload, signal),
        resolveSuggestion: (payload, signal) => call('resolveSuggestion', payload, signal),
        taskBrief: (payload, signal) => call('taskBrief', payload, signal),
        linkSession: (payload, signal) => call('linkSession', payload, signal),
        recordTest: (payload, signal) => call('recordTest', payload, signal),
        sessionsOverview: (payload, signal) => call('sessionsOverview', payload, signal),
        sessionsList: (payload, signal) => call('sessionsList', payload || {}, signal),
        setSettings: (payload, signal) => call('setSettings', payload, signal),
        syncIssue: (payload, signal) => call('syncIssue', payload, signal),
        prOverview: (payload, signal) => call('prOverview', payload, signal),
        syncIssues: (payload, signal) => call('syncIssues', payload, signal),
        setDod: (payload, signal) => call('setDod', payload, signal),
        generateSummary: (payload, signal) => call('generateSummary', payload, signal),
        // P5: the one new endpoint in this unit; it returns { task } with the
        // written Russian context, and `force` regenerates an existing one.
        generateDescription: (payload, signal) => call('generateDescription', payload, signal),
        // P6: append one journal entry; the host owns `at` and the 30-entry
        // cap, and answers { task } with the normalized work log.
        appendWorkLog: (payload, signal) => call('appendWorkLog', payload, signal),
        // P3.3: read-only merge readiness; the host owns every gate and there
        // is deliberately no merge/mutation endpoint in this client.
        mergeReadiness: (payload, signal) => call('mergeReadiness', payload, signal),
        metrics: (payload, signal) => call('metrics', payload || {}, signal),
        runDigest: (payload, signal) => call('runDigest', payload || {}, signal),
        checkUpdate: force => call('checkUpdate', { force: force === true }),
        startSession: (payload, signal) => call('startSession', payload, signal),
        continueSession: (payload, signal) => call('continueSession', payload, signal),
        uploadAttachment,
        modelCatalog,
        startChat,
        // Plan gate: host-owned plan-mode chat for one task; the client only
        // opens the returned session and surfaces the outcome flags.
        planTask: (payload, signal) => call('planTask', payload, signal),
        openSession,
        canOpenPluginUpdate() {
          try {
            const navigation = ctx.get('pluginNavigation');
            return Boolean(navigation && typeof navigation.openBundle === 'function');
          } catch (error) {
            return false;
          }
        },
        openPluginUpdate(packageName) {
          if (typeof packageName !== 'string' || packageName === '') return false;
          try {
            const navigation = ctx.get('pluginNavigation');
            if (!navigation || typeof navigation.openBundle !== 'function') return false;
            navigation.openBundle(packageName);
            return true;
          } catch (error) {
            return false;
          }
        },
        backToChat() {
          const layout = ctx.get('layout');
          if (!layout || typeof layout.selectPanel !== 'function') return;
          try {
            // `null` is the layout's reserved "no global panel" state, which
            // renders the conversation; a main-panel id here would throw.
            layout.selectPanel(null);
          } catch (error) {
            // A transient layout gap must not break the click handler.
          }
        },
        // Read lazily: the optional Voice input bundle may mount its Remote
        // after this source object is created.
        get speech() {
          try { return getSpeech(); } catch (error) { return null; }
        },
        localeId() {
          try {
            const locale = ctx.locale;
            const current = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : null;
            return (current && current.active) || 'en';
          } catch (error) {
            return 'en';
          }
        },
      };
    }

    // ---- Data hook ----------------------------------------------------------
    function useBoard(source, t) {
      const [snapshot, setSnapshot] = React.useState(null);
      const [status, setStatus] = React.useState('loading');
      const [loadError, setLoadError] = React.useState(null);
      const [actionError, setActionError] = React.useState(null);
      const [auditError, setAuditError] = React.useState(null);
      const [analyzing, setAnalyzing] = React.useState(false);
      const [resolvingItem, setResolvingItem] = React.useState(null);
      const [refreshing, setRefreshing] = React.useState(false);
      const [filter, setFilter] = React.useState('open');
      const [projectId, setProjectId] = React.useState(ALL_PROJECTS);
      const [showDone, setShowDone] = React.useState(false);
      const [addTitle, setAddTitle] = React.useState('');
      const [addProject, setAddProject] = React.useState(INBOX_ID);
      const [addWorkflow, setAddWorkflow] = React.useState(WORKFLOW_DEFAULT);
      // P3.1: Auto is the default lane; only an explicit choice is sent.
      const [addLane, setAddLane] = React.useState('auto');
      // P4.2: empty means no group; only a typed label is sent.
      const [addMergeGroup, setAddMergeGroup] = React.useState('');
      // CLIENT-DESCRIPTION-EDITOR: the optional details field on the add form.
      const [addDescription, setAddDescription] = React.useState('');
      // Task-creation extras: files upload as soon as they are chosen, so the
      // form can show a per-file state before the task exists; model + effort
      // stay optional and fall back to the DSH default.
      const [addFiles, setAddFiles] = React.useState([]);
      const [uploadError, setUploadError] = React.useState(null);
      const [addModel, setAddModel] = React.useState(NO_MODEL_KEY);
      const [addEffort, setAddEffort] = React.useState('');
      const [modelOptions, setModelOptions] = React.useState(EMPTY_LIST);
      const [modelStatus, setModelStatus] = React.useState('idle');
      const [modelError, setModelError] = React.useState(null);
      const [adding, setAdding] = React.useState(false);
      const [sessions, setSessions] = React.useState({});
      const [prs, setPrs] = React.useState({});
      const [notice, setNotice] = React.useState(null);
      const [startingChat, setStartingChat] = React.useState(null);
      // Plan gate: the id of the task whose plan-mode chat is starting.
      const [planningTask, setPlanningTask] = React.useState(null);
      // P2.11: the page-level session picker and the session continue in flight.
      const [continuePicker, setContinuePicker] = React.useState(null);
      const [continuingSession, setContinuingSession] = React.useState(null);
      const [recordingTest, setRecordingTest] = React.useState(null);
      const [syncingIssue, setSyncingIssue] = React.useState(null);
      const [settingsBusy, setSettingsBusy] = React.useState(false);
      // P1 client-only filters and panels.
      const [search, setSearch] = React.useState('');
      const [priority, setPriority] = React.useState('all');
      const [sortDue, setSortDue] = React.useState(false);
      const [showMetrics, setShowMetrics] = React.useState(false);
      // P3.1: the mesh card shares the one metrics fetch with the metrics card.
      const [showMesh, setShowMesh] = React.useState(false);
      const [metrics, setMetrics] = React.useState(null);
      const [metricsLoading, setMetricsLoading] = React.useState(false);
      const [metricsError, setMetricsError] = React.useState(null);
      const [digestBusy, setDigestBusy] = React.useState(false);
      const [savingDod, setSavingDod] = React.useState(null);
      const [savingWorkflow, setSavingWorkflow] = React.useState(null);
      const [savingLane, setSavingLane] = React.useState(null);
      // P2.13: the id of the done task whose summary is being generated.
      const [generatingSummary, setGeneratingSummary] = React.useState(null);
      // P5: the id of the task whose Russian context is being written.
      const [generatingDescription, setGeneratingDescription] = React.useState(null);
      // P6: the id of the task whose work-log entry is being appended. The
      // host appends one entry per call, so the client allows one call at a
      // time board-wide and disables every Add button while it runs.
      const [appendingWorkLog, setAppendingWorkLog] = React.useState(null);

      const aliveRef = React.useRef(true);
      const snapshotRef = React.useRef(null);
      const refreshRef = React.useRef(null);
      const fetchSnapshotRef = React.useRef(null);
      const mutationsRef = React.useRef(new Set());
      const analyzingRef = React.useRef(false);
      const uiAppliedRef = React.useRef(false);
      const lastAuditModeRef = React.useRef('audit');
      const addingRef = React.useRef(false);
      // The attachment set is read by an async submit, so a ref mirrors it.
      const addFilesRef = React.useRef(EMPTY_LIST);
      const uploadSeqRef = React.useRef(0);
      const modelLoadedRef = React.useRef(false);
      const resolvingRef = React.useRef(null);
      const refreshingRef = React.useRef(false);
      const startingChatRef = React.useRef(null);
      // Plan gate: one plan-mode start at a time, mirrored so a double click
      // is stopped before React re-renders the disabled button.
      const planningTaskRef = React.useRef(null);
      // P2.11: refs mirror the picker because async responses must not write a
      // stale task's sessions into a panel that has closed or changed task.
      const continuePickerRef = React.useRef(null);
      const continueLoadRef = React.useRef(0);
      const continuingSessionRef = React.useRef(null);
      const recordingTestRef = React.useRef(null);
      const syncingIssueRef = React.useRef(null);
      const settingsBusyRef = React.useRef(false);
      const noticeTimerRef = React.useRef(null);
      // P1: metrics refresh follows the snapshot refresh, never the other way
      // around, so the chain cannot loop. P3.1: either card keeps it visible.
      const metricsVisibleRef = React.useRef(false);
      const meshVisibleRef = React.useRef(false);
      const metricsRef = React.useRef(null);
      const digestRef = React.useRef(false);
      const savingDodRef = React.useRef(null);
      const savingWorkflowRef = React.useRef(null);
      const savingLaneRef = React.useRef(null);
      // CLIENT-DESCRIPTION-EDITOR: one manual details write at a time, so two
      // rows cannot race for the same description field.
      const savingDetailsRef = React.useRef(null);
      // Plan gate: one approved-plan write at a time, like the details editor.
      const savingPlanRef = React.useRef(null);
      // P2.13: the ref mirrors the state so two fast clicks cannot start two
      // generations and the guard is correct before React re-renders.
      const generatingSummaryRef = React.useRef(null);
      // P5: the ref mirrors the state so a double click cannot start two
      // context generations before React re-renders the disabled button.
      const generatingDescriptionRef = React.useRef(null);
      // P6: the ref mirrors the append state for the same reason; it also
      // keeps a second row from sending an entry while the first is waiting.
      const appendingWorkLogRef = React.useRef(null);
      // P3.3: one read-only readiness request per task; a second click joins
      // the running promise instead of starting a duplicate RPC.
      const mergeRequestsRef = React.useRef(new Map());

      const applyLocal = React.useCallback((mutate) => {
        if (!aliveRef.current) return;
        const current = snapshotRef.current;
        if (!current) return;
        const next = mutate(current);
        snapshotRef.current = next;
        setSnapshot(next);
      }, []);

      const commitSnapshot = React.useCallback((value) => {
        if (!aliveRef.current) return;
        snapshotRef.current = value;
        setSnapshot(value);
        setStatus('ready');
        setLoadError(null);
      }, []);

      // The model catalog is one Host-generation read, shared by every new
      // task in this page mount. A missing catalog leaves the form usable with
      // the DSH default instead of blocking task creation.
      React.useEffect(() => {
        if (modelLoadedRef.current) return;
        modelLoadedRef.current = true;
        let closed = false;
        setModelStatus('loading');
        const pending = typeof source.modelCatalog === 'function'
          ? source.modelCatalog()
          : Promise.reject(new Error('model catalog is unavailable'));
        pending.then((catalog) => {
          if (closed || !aliveRef.current) return;
          setModelOptions(flattenModelOptions(catalog));
          setModelStatus('ready');
          setModelError(null);
        }).catch((error) => {
          if (closed || !aliveRef.current) return;
          setModelOptions(EMPTY_LIST);
          setModelStatus('error');
          setModelError(error instanceof Error ? error.message : String(error));
        });
        return () => { closed = true; };
      }, [source]);

      // A ref mirrors the attachment list for the async submit path; React
      // state alone would be one render behind the click that reads it.
      React.useEffect(() => {
        addFilesRef.current = addFiles;
      }, [addFiles]);

      const attachFiles = React.useCallback((list) => {
        const incoming = Array.from(list || []);
        if (incoming.length === 0 || !aliveRef.current) return;
        setUploadError(null);
        const room = Math.max(0, ATTACHMENT_MAX - addFilesRef.current.length);
        const accepted = incoming.slice(0, room);
        if (accepted.length < incoming.length) {
          setUploadError(t('attachLimit', { max: ATTACHMENT_MAX }));
        }
        for (const file of accepted) {
          uploadSeqRef.current += 1;
          const id = 'attachment-' + String(uploadSeqRef.current);
          if (typeof file.size === 'number' && file.size > ATTACHMENT_FILE_MAX_BYTES) {
            setAddFiles(current => [...current, {
              id,
              name: typeof file.name === 'string' && file.name !== '' ? file.name : 'file',
              status: 'error',
              attachment: null,
              error: t('attachTooLarge'),
            }]);
            continue;
          }
          const mediaType = imageMediaType(file);
          setAddFiles(current => [...current, {
            id,
            name: typeof file.name === 'string' && file.name !== '' ? file.name : 'file',
            status: 'uploading',
            attachment: null,
            error: null,
          }]);
          void (async () => {
            try {
              const attachment = await source.uploadAttachment(
                file,
                mediaType === null ? { kind: 'file' } : { kind: 'image', mediaType },
              );
              if (!aliveRef.current) return;
              setAddFiles(current => current.map(entry => (
                entry.id === id ? Object.assign({}, entry, { status: 'ready', attachment, error: null }) : entry
              )));
            } catch (error) {
              if (!aliveRef.current) return;
              setAddFiles(current => current.map(entry => (
                entry.id === id
                  ? Object.assign({}, entry, {
                    status: 'error',
                    attachment: null,
                    error: error instanceof Error && error.message !== '' ? error.message : t('attachFailed'),
                  })
                  : entry
              )));
            }
          })();
        }
      }, [source, t]);

      const removeAddFile = React.useCallback((id) => {
        if (!aliveRef.current) return;
        setAddFiles(current => current.filter(entry => entry.id !== id));
      }, []);

      const chooseAddModel = React.useCallback((key) => {
        const selected = modelOptions.find(item => item.key === key) || null;
        setAddModel(selected === null ? NO_MODEL_KEY : selected.key);
        setAddEffort(selected !== null && selected.defaultEffort !== '' ? selected.defaultEffort : '');
      }, [modelOptions]);

      // P1.4: one metrics request per explicit load or snapshot refresh. Its
      // own controller is aborted by the next metrics call and by unmount.
      const fetchMetrics = React.useCallback(async (outerSignal) => {
        if (!aliveRef.current || !(metricsVisibleRef.current || meshVisibleRef.current)) return;
        if (metricsRef.current) metricsRef.current.abort();
        const controller = new AbortController();
        metricsRef.current = controller;
        const forwardAbort = () => controller.abort();
        if (outerSignal) {
          if (outerSignal.aborted) {
            controller.abort();
            return;
          }
          outerSignal.addEventListener('abort', forwardAbort);
        }
        setMetricsLoading(true);
        setMetricsError(null);
        try {
          const value = await source.metrics({}, controller.signal);
          if (!aliveRef.current || controller.signal.aborted) return;
          const result = value && value.metrics && typeof value.metrics === 'object' ? value.metrics : value;
          setMetrics(result && typeof result === 'object' ? result : null);
        } catch (error) {
          if (!aliveRef.current || controller.signal.aborted) return;
          setMetricsError(messageFor(error, t, 'metricsFailed'));
        } finally {
          if (outerSignal) outerSignal.removeEventListener('abort', forwardAbort);
          if (metricsRef.current === controller) metricsRef.current = null;
          if (aliveRef.current && !controller.signal.aborted) setMetricsLoading(false);
        }
      }, [source, t]);

      const fetchSnapshot = React.useCallback(async (options) => {
        if (!aliveRef.current) return;
        const quiet = Boolean(options && options.quiet);
        // A snapshot refetched because prOverview created tasks or syncIssues
        // changed tasks must not run the P0 chain again: that is the loop guard.
        const chained = !options || options.chained !== false;
        if (refreshRef.current) refreshRef.current.abort();
        const controller = new AbortController();
        refreshRef.current = controller;
        try {
          const value = await source.snapshot(controller.signal);
          if (!aliveRef.current || controller.signal.aborted) return;
          let overview = {};
          const ids = sessionIdsFor(value);
          if (ids.length > 0) {
            try {
              const result = await source.sessionsOverview({ ids }, controller.signal);
              if (!aliveRef.current || controller.signal.aborted) return;
              overview = result && result.sessions && typeof result.sessions === 'object' ? result.sessions : {};
            } catch (error) {
              // A missing/cold session must not turn a board refresh into an
              // error: the chip simply reads as unknown for that session.
              if (!aliveRef.current || controller.signal.aborted) return;
              overview = {};
            }
          }
          if (!aliveRef.current || controller.signal.aborted) return;
          setSessions(overview);
          commitSnapshot(value);
          // P1.4: metrics ride the same refresh cycle, bounded to one call per
          // snapshot (the metrics call never triggers another snapshot).
          const metricsPromise = (metricsVisibleRef.current || meshVisibleRef.current)
            ? fetchMetrics(controller.signal)
            : Promise.resolve();
          if (!chained) {
            await metricsPromise;
            return;
          }

          let needsRefresh = false;
          const prIds = prTaskIdsFor(value);
          if (prIds.length === 0) {
            setPrs({});
          }
          const prPromise = prIds.length === 0
            ? Promise.resolve()
            : source.prOverview({ ids: prIds }, controller.signal).then((result) => {
              if (!aliveRef.current || controller.signal.aborted) return;
              const prsValue = result && result.prs && typeof result.prs === 'object' ? result.prs : {};
              setPrs(prsValue);
              // P0.2: an auto task for a failing PR means the board changed, so
              // take exactly one more snapshot.
              if (result && Array.isArray(result.created) && result.created.length > 0) needsRefresh = true;
            }).catch(() => {
              // P0.2: PR/CI is best-effort; leave the board without a chip.
              if (aliveRef.current && !controller.signal.aborted) setPrs({});
            });
          const syncPromise = source.syncIssues({}, controller.signal).then((result) => {
            if (!aliveRef.current || controller.signal.aborted) return;
            // P0.3: reconciliation changed a task status, so take one more
            // snapshot; the flags below cap the chain to a single refetch.
            if (result && result.changed === true) needsRefresh = true;
          }).catch(() => {
            // P0.3: issue sync is best-effort and never surfaces an error.
          });
          await Promise.all([prPromise, syncPromise, metricsPromise]);
          if (!aliveRef.current || controller.signal.aborted || !needsRefresh) return;
          if (refreshRef.current !== controller) return;
          const again = fetchSnapshotRef.current;
          if (again) await again({ quiet: true, chained: false });
        } catch (error) {
          if (!aliveRef.current || controller.signal.aborted || quiet) return;
          const message = messageFor(error, t, 'loadFailed');
          if (snapshotRef.current === null) {
            setStatus('error');
            setLoadError(message);
          } else {
            setActionError({
              message,
              retry: () => { void fetchSnapshot({ quiet: true }); },
            });
          }
        } finally {
          if (refreshRef.current === controller) refreshRef.current = null;
        }
      }, [commitSnapshot, fetchMetrics, source, t]);

      // Keep the latest refresh function reachable from its own follow-up path
      // without re-creating the callback for each render.
      React.useEffect(() => {
        fetchSnapshotRef.current = fetchSnapshot;
      }, [fetchSnapshot]);

      const runMutation = React.useCallback(async (operation, options) => {
        if (!aliveRef.current) return false;
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        setActionError(null);
        try {
          await operation(controller.signal);
          if (!aliveRef.current) return false;
          await fetchSnapshot({ quiet: true });
          return true;
        } catch (error) {
          if (!aliveRef.current || controller.signal.aborted) return false;
          await fetchSnapshot({ quiet: true });
          if (!aliveRef.current) return false;
          // A caller may consume a specific business error itself (the done
          // gate turns verification_required into its inline actions instead of
          // a generic banner).
          const handled = Boolean(
            options && typeof options.onError === 'function' && options.onError(error) === true,
          );
          if (!handled) {
            setActionError({
              message: messageFor(error, t, 'errorUnknown'),
              retry: () => { void runMutation(operation); },
            });
          }
          return false;
        } finally {
          mutationsRef.current.delete(controller);
        }
      }, [fetchSnapshot, t]);

      const refresh = React.useCallback(async () => {
        if (refreshingRef.current) return;
        refreshingRef.current = true;
        setRefreshing(true);
        await fetchSnapshot({});
        refreshingRef.current = false;
        if (aliveRef.current) setRefreshing(false);
      }, [fetchSnapshot]);

      const patchTask = React.useCallback(async (id, patch, extra) => {
        const payload = { id, patch };
        // P0.1/P0.5.4: force/reason are only sent when the caller supplies them.
        if (extra && extra.force === true) payload.force = true;
        if (extra && typeof extra.reason === 'string' && extra.reason !== '') payload.reason = extra.reason;
        // CLIENT-DESCRIPTION-EDITOR: a details save reports its failure inside
        // the open context panel, so it hands runMutation its own onError and
        // the page-level banner stays free for board-level problems.
        const options = extra && typeof extra.onError === 'function' ? { onError: extra.onError } : undefined;
        applyLocal((current) => ({
          ...current,
          tasks: current.tasks.map((task) => (
            task.id === id ? Object.assign({}, task, patch) : task
          )),
        }));
        return await runMutation((signal) => source.updateTask(payload, signal), options);
      }, [applyLocal, runMutation, source]);

      // P0.1: the done control never asks the host to mark done without a
      // recorded pass. It either reopens (unchanged), toggles normally with a
      // pass, or returns an outcome that opens the inline gate bar.
      const attemptDone = React.useCallback(async (task) => {
        if (!task || !aliveRef.current) return { ok: false };
        if (task.status === 'done') {
          const reopened = await patchTask(task.id, { status: 'todo' });
          return { ok: reopened, reopened: true };
        }
        if (!hasPassTest(task)) return { ok: false, needsTest: true };
        let refusedCode = null;
        const ok = await runMutation(
          (signal) => source.updateTask({ id: task.id, patch: { status: 'done' } }, signal),
          {
            onError: (error) => {
              // P1.1: the host checks the verification gate first, then DoD.
              // Either refusal opens the same inline bar with its own actions.
              if (error && (error.code === 'verification_required' || error.code === 'dod_incomplete')) {
                refusedCode = error.code;
                return true;
              }
              return false;
            },
          },
        );
        if (refusedCode === 'verification_required') {
          return { ok: false, needsTest: true, verificationRequired: true, refusedCode };
        }
        if (refusedCode === 'dod_incomplete') {
          return { ok: false, dodIncomplete: true, refusedCode };
        }
        return { ok, refusedCode };
      }, [patchTask, runMutation, source]);

      // P0.1 override: the only client path that marks done without a pass.
      const markDoneAnyway = React.useCallback(async (task) => {
        if (!task) return false;
        return await patchTask(task.id, { status: 'done' }, {
          force: true,
          reason: MANUAL_DONE_REASON,
        });
      }, [patchTask]);

      const deleteTask = React.useCallback(async (id) => {
        applyLocal((current) => ({
          ...current,
          tasks: current.tasks.filter((task) => task.id !== id),
        }));
        return await runMutation((signal) => source.deleteTask({ id }, signal));
      }, [applyLocal, runMutation, source]);

      const addTask = React.useCallback(async () => {
        const title = addTitle.trim();
        if (title === '' || addingRef.current) return false;
        const files = addFilesRef.current;
        if (files.some(entry => entry.status === 'uploading')) return false;
        addingRef.current = true;
        setAdding(true);
        const target = isKnownProject(snapshotRef.current, addProject) ? addProject : INBOX_ID;
        const lane = normalizeLaneChoice(addLane);
        const payload = {
          title,
          projectId: target,
          workflow: normalizeWorkflow(addWorkflow),
        };
        // P3.1: Auto sends no lane so the host can auto-triage the task.
        if (lane !== null) payload.lane = lane;
        // P4.2: an empty group is not a group; omit the field entirely.
        const mergeGroup = normalizeMergeGroup(addMergeGroup);
        if (mergeGroup !== '') payload.mergeGroup = mergeGroup;
        // CLIENT-DESCRIPTION-EDITOR: details are optional; an empty field omits
        // the key so the host stores no description at all.
        const description = normalizeDescription(addDescription);
        if (description !== '') payload.description = description;
        const attachments = files
          .filter(entry => entry.status === 'ready' && entry.attachment !== null)
          .map(entry => entry.attachment);
        if (attachments.length > 0) payload.attachments = attachments;
        const selectedModel = modelOptions.find(item => item.key === addModel) || null;
        if (selectedModel !== null) {
          const effort = addEffort || selectedModel.defaultEffort || '';
          payload.modelSelection = {
            provider: selectedModel.provider,
            model: selectedModel.id,
            ...(effort === '' ? {} : { reasoningEffort: effort }),
          };
        }
        const added = await runMutation((signal) => source.createTask(payload, signal));
        addingRef.current = false;
        if (aliveRef.current) setAdding(false);
        if (added) {
          setAddTitle('');
          setAddDescription('');
          setAddFiles([]);
          setUploadError(null);
          setAddModel(NO_MODEL_KEY);
          setAddEffort('');
        }
        return added;
      }, [addDescription, addEffort, addFiles, addLane, addMergeGroup, addModel, addProject, addTitle, addWorkflow, modelOptions, runMutation, source]);

      const runAnalysis = React.useCallback(async (mode) => {
        if (analyzingRef.current) return false;
        const runMode = mode === 'pm' ? 'pm' : mode === 'release' ? 'release' : 'audit';
        lastAuditModeRef.current = runMode;
        // P2.10: a manual run always belongs to one selected project.
        if (projectId === ALL_PROJECTS || !isKnownProject(snapshotRef.current, projectId)) {
          if (aliveRef.current) setAuditError(t('selectProjectFirst'));
          return false;
        }
        analyzingRef.current = true;
        setAnalyzing(runMode);
        setAuditError(null);
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        try {
          // Host value is `{ analysis }`; accept a bare analysis defensively too.
          const value = await source.analyze(
            { projectId, mode: runMode, locale: source.localeId() },
            controller.signal,
          );
          const analysis = value && value.analysis ? value.analysis : value;
          if (aliveRef.current && analysis && analysis.id) {
            applyLocal((current) => mergeAnalysis(current, analysis));
          }
          await fetchSnapshot({ quiet: true });
          return true;
        } catch (error) {
          if (aliveRef.current && !controller.signal.aborted) {
            setAuditError(messageFor(error, t, 'auditFailed'));
          }
          return false;
        } finally {
          mutationsRef.current.delete(controller);
          analyzingRef.current = false;
          if (aliveRef.current) setAnalyzing(null);
        }
      }, [applyLocal, fetchSnapshot, projectId, source, t]);

      const resolveSuggestion = React.useCallback(async (analysisId, itemId, action) => {
        if (resolvingRef.current !== null) return false;
        resolvingRef.current = itemId;
        setResolvingItem(itemId);
        setAuditError(null);
        applyLocal((current) => ({
          ...current,
          analyses: current.analyses.map((analysis) => (
            analysis.id === analysisId
              ? Object.assign({}, analysis, {
                items: analysis.items.map((item) => (
                  item.id === itemId
                    ? Object.assign({}, item, { status: action === 'accept' ? 'accepted' : 'dismissed' })
                    : item
                )),
              })
              : analysis
          )),
        }));
        const done = await runMutation((signal) => (
          source.resolveSuggestion({ analysisId, itemId, action }, signal)
        ));
        resolvingRef.current = null;
        if (aliveRef.current) setResolvingItem(null);
        return done;
      }, [applyLocal, runMutation, source]);

      const showNotice = React.useCallback((key, params) => {
        if (!aliveRef.current) return;
        if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
        // P2.11: continueMoved carries {n}; keep the key and params so a locale
        // switch during the four-second notice still renders the right words.
        setNotice(params ? { key, params } : key);
        noticeTimerRef.current = window.setTimeout(() => {
          noticeTimerRef.current = null;
          if (aliveRef.current) setNotice(null);
        }, 4000);
      }, []);

      const startTaskChat = React.useCallback(async (task) => {
        if (!task || startingChatRef.current !== null) return false;
        startingChatRef.current = task.id;
        setStartingChat(task.id);
        setActionError(null);
        setNotice(null);
        let outcome;
        try {
          outcome = await source.startChat(task);
        } catch (error) {
          // startChat is written to return an outcome, but the click handler
          // still must not throw if a window service misbehaves.
          outcome = { ok: false, errorKey: 'chatStartFailed' };
        }
        startingChatRef.current = null;
        if (!aliveRef.current) return false;
        setStartingChat(null);
        if (!outcome || !outcome.ok) {
          const key = outcome && outcome.errorKey ? outcome.errorKey : 'chatStartFailed';
          const suffix = typeof outcome?.detail === 'string' && outcome.detail !== ''
            ? ` — ${outcome.detail}`
            : '';
          setActionError({ message: t(key) + suffix });
          return false;
        }
        await fetchSnapshot({ quiet: true });
        if (!aliveRef.current) return false;
        // Plan gate: the chat can start even when plan mode or the goal is
        // refused. Those are compact warnings, not fatal errors, so keep the
        // other start failures first and append the plan-gate ones.
        const startWarnings = [];
        if (outcome.linkFailed) {
          startWarnings.push(t('sessionLinkFailed'));
        } else if (outcome.promptFailed) {
          startWarnings.push(t('chatPromptFailed'));
        } else if (outcome.modelFailed) {
          startWarnings.push(t('chatModelFailed'));
        } else if (outcome.attachmentsFailed) {
          startWarnings.push(t('chatAttachFailed'));
        }
        if (outcome.planModeFailed) startWarnings.push(t('planModeFailed'));
        if (outcome.goalFailed) startWarnings.push(t('goalFailed'));
        if (startWarnings.length > 0) setActionError({ message: startWarnings.join(' · ') });
        const opened = source.openSession(outcome.sessionId);
        if (!opened) {
          setActionError({ message: t('chatOpenFailed', { id: outcome.sessionId }) });
        }
        return true;
      }, [fetchSnapshot, source, t]);

      // Plan gate: starting the plan-mode chat is host-owned, like startChat.
      // The client opens the returned session and reports the degraded outcome
      // flags so the row can show them inline beside its button.
      const planTask = React.useCallback(async (id) => {
        if (typeof id !== 'string' || id === '') return { ok: false, message: t('planTaskError') };
        if (planningTaskRef.current !== null) return { ok: false, busy: true };
        planningTaskRef.current = id;
        setPlanningTask(id);
        try {
          let outcome;
          try {
            outcome = await source.planTask({ id });
          } catch (error) {
            const detail = typeof error?.message === 'string' && error.message !== ''
              ? error.message.slice(0, 160)
              : '';
            return { ok: false, message: detail === '' ? t('planTaskError') : t('planTaskError') + ' — ' + detail };
          }
          const sessionId = outcome && typeof outcome.sessionId === 'string' ? outcome.sessionId : '';
          if (sessionId === '') return { ok: false, message: t('planTaskError') };
          await fetchSnapshot({ quiet: true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          const flags = {
            // The host also reports a failed prompt; the chat still exists, so
            // treat it like startChat: open it and warn beside the button.
            promptFailed: outcome.promptFailed === true,
            planModeFailed: outcome.planModeFailed === true,
            goalFailed: outcome.goalFailed === true,
          };
          if (!source.openSession(sessionId)) {
            return { ok: false, message: t('chatOpenFailed', { id: sessionId }) };
          }
          return { ok: true, sessionId, ...flags };
        } finally {
          planningTaskRef.current = null;
          if (aliveRef.current) setPlanningTask(null);
        }
      }, [fetchSnapshot, source, t]);

      const startAnalysisChat = React.useCallback(async (analysis) => {
        if (!analysis || startingChatRef.current !== null) return false;
        startingChatRef.current = analysis.id;
        setStartingChat(analysis.id);
        setActionError(null);
        setNotice(null);
        let outcome;
        try {
          outcome = await source.startAnalysisChat({ id: analysis.id, timeZone: currentTimeZone() });
        } catch (error) {
          outcome = { ok: false, errorKey: 'chatStartFailed' };
        }
        startingChatRef.current = null;
        if (!aliveRef.current) return false;
        setStartingChat(null);
        if (!outcome || !outcome.ok) {
          const key = outcome && outcome.errorKey ? outcome.errorKey : 'chatStartFailed';
          const suffix = typeof outcome?.detail === 'string' && outcome.detail !== ''
            ? ` — ${outcome.detail}`
            : '';
          setActionError({ message: t(key) + suffix });
          return false;
        }
        if (outcome.promptFailed) setActionError({ message: t('chatPromptFailed') });
        const opened = source.openSession(outcome.sessionId);
        if (!opened) setActionError({ message: t('chatOpenFailed', { id: outcome.sessionId }) });
        return true;
      }, [source, t]);

      const openTaskChat = React.useCallback((sessionId) => {
        try {
          source.openSession(sessionId);
        } catch (error) {
          // A window without a workspace service is a no-op, never a crash.
        }
      }, [source]);

      // P2.11: the picker is page-level because the row unmounts on refresh;
      // its async list load is discarded when the panel closes or switches task.
      const loadContinueSessions = React.useCallback(async (picker) => {
        continueLoadRef.current += 1;
        const request = continueLoadRef.current;
        try {
          const result = await source.sessionsList(picker.projectId === '' ? {} : { projectId: picker.projectId });
          const current = continuePickerRef.current;
          if (!aliveRef.current || request !== continueLoadRef.current) return;
          if (!current || current.taskId !== picker.taskId) return;
          const sessions = normalizeSessionList(result);
          // A host without the endpoint can answer with an empty envelope; that
          // is an error state, not "no chats", so the person knows to update.
          if (sessions === null) throw new Error('task-board: sessionsList returned no session list');
          const next = Object.assign({}, current, {
            status: 'ready',
            sessions,
            error: null,
          });
          continuePickerRef.current = next;
          setContinuePicker(next);
        } catch (error) {
          const current = continuePickerRef.current;
          if (!aliveRef.current || request !== continueLoadRef.current) return;
          if (!current || current.taskId !== picker.taskId) return;
          const next = Object.assign({}, current, {
            status: 'error',
            sessions: EMPTY_LIST,
            error: continueErrorText(error, t),
          });
          continuePickerRef.current = next;
          setContinuePicker(next);
        }
      }, [source, t]);

      const openContinuePicker = React.useCallback((task) => {
        if (!task || typeof task.id !== 'string' || task.id === '') return;
        // A continue already in flight owns the chat transition; a second panel
        // would let two tasks race for the same session.
        if (continuingSessionRef.current !== null) return;
        const picker = {
          taskId: task.id,
          taskTitle: typeof task.title === 'string' ? task.title : '',
          projectId: typeof task.projectId === 'string' ? task.projectId : '',
          status: 'loading',
          sessions: EMPTY_LIST,
          error: null,
          actionError: null,
        };
        continuePickerRef.current = picker;
        setContinuePicker(picker);
        void loadContinueSessions(picker);
      }, [loadContinueSessions]);

      const retryContinueSessions = React.useCallback(() => {
        const current = continuePickerRef.current;
        if (!current || current.status === 'loading') return;
        const next = Object.assign({}, current, {
          status: 'loading',
          sessions: EMPTY_LIST,
          error: null,
          actionError: null,
        });
        continuePickerRef.current = next;
        setContinuePicker(next);
        void loadContinueSessions(next);
      }, [loadContinueSessions]);

      const closeContinuePicker = React.useCallback(() => {
        continueLoadRef.current += 1;
        continuePickerRef.current = null;
        setContinuePicker(null);
      }, []);

      const continueTaskSession = React.useCallback(async (session) => {
        if (!session || typeof session.id !== 'string' || session.id === '') return false;
        const picker = continuePickerRef.current;
        if (!picker || continuingSessionRef.current !== null || !aliveRef.current) return false;
        continuingSessionRef.current = session.id;
        setContinuingSession(session.id);
        const pending = Object.assign({}, picker, { actionError: null });
        continuePickerRef.current = pending;
        setContinuePicker(pending);
        let result;
        try {
          result = await source.continueSession({
            id: picker.taskId,
            sessionId: session.id,
            timeZone: currentTimeZone(),
          });
        } catch (error) {
          continuingSessionRef.current = null;
          if (!aliveRef.current) return false;
          setContinuingSession(null);
          const message = continueErrorText(error, t);
          const current = continuePickerRef.current;
          if (current) {
            const next = Object.assign({}, current, { actionError: message });
            continuePickerRef.current = next;
            setContinuePicker(next);
          } else {
            setActionError({ message });
          }
          return false;
        }
        continuingSessionRef.current = null;
        if (!aliveRef.current) return false;
        setContinuingSession(null);
        const sessionId = result && typeof result.sessionId === 'string' && result.sessionId !== ''
          ? result.sessionId
          : session.id;
        closeContinuePicker();
        await fetchSnapshot({ quiet: true });
        if (!aliveRef.current) return false;
        const opened = source.openSession(sessionId);
        if (!opened) {
          setActionError({ message: t('chatOpenFailed', { id: sessionId }) });
        } else {
          // A new chat is auto-opened by session creation; reusing a session
          // does not switch the layout, so the Tasks panel would stay on screen
          // and the continued chat would look like it did nothing.
          try {
            source.backToChat();
          } catch (error) {
            // A window without a layout service still has the session linked.
          }
        }
        if (result && result.promptFailed === true) {
          setActionError({ message: t('chatPromptFailed') });
        }
        const movedFrom = result && Array.isArray(result.movedFrom) ? result.movedFrom : EMPTY_LIST;
        if (movedFrom.length > 0) showNotice('continueMoved', { n: movedFrom.length });
        return true;
      }, [closeContinuePicker, fetchSnapshot, showNotice, source, t]);

      const newChatFromContinue = React.useCallback(async () => {
        const picker = continuePickerRef.current;
        if (!picker || continuingSessionRef.current !== null || !aliveRef.current) return false;
        const current = snapshotRef.current;
        const task = current && Array.isArray(current.tasks)
          ? current.tasks.find((item) => item.id === picker.taskId)
          : null;
        const started = await startTaskChat(task || { id: picker.taskId, title: picker.taskTitle });
        if (started && aliveRef.current) closeContinuePicker();
        return started;
      }, [closeContinuePicker, startTaskChat]);

      const recordTaskTest = React.useCallback(async (id, result, kind = 'manual') => {
        if (recordingTestRef.current !== null) return false;
        recordingTestRef.current = id;
        setRecordingTest(id);
        setNotice(null);
        applyLocal((current) => ({
          ...current,
          tasks: current.tasks.map((task) => (
            task.id === id
              ? Object.assign({}, task, {
                lastTest: { at: new Date().toISOString(), result, kind },
              })
              : task
          )),
        }));
        const done = await runMutation((signal) => source.recordTest({ id, result, kind }, signal));
        recordingTestRef.current = null;
        if (!aliveRef.current) return done;
        setRecordingTest(null);
        if (done) showNotice('testRecorded');
        return done;
      }, [applyLocal, runMutation, showNotice, source]);

      const syncTaskIssue = React.useCallback(async (id, action) => {
        if (syncingIssueRef.current !== null) return false;
        syncingIssueRef.current = id;
        setSyncingIssue(id);
        setNotice(null);
        if (action === 'create') {
          applyLocal((current) => ({
            ...current,
            tasks: current.tasks.map((task) => (
              task.id === id ? Object.assign({}, task, { issue: { status: 'creating' } }) : task
            )),
          }));
        }
        const done = await runMutation((signal) => source.syncIssue({ id, action }, signal));
        syncingIssueRef.current = null;
        if (!aliveRef.current) return done;
        setSyncingIssue(null);
        if (done) {
          const current = snapshotRef.current;
          const task = current && Array.isArray(current.tasks)
            ? current.tasks.find((item) => item.id === id)
            : null;
          if (task && task.issue && task.issue.status === 'error') {
            setActionError({ message: t('issueSyncFailed') });
          }
        }
        return done;
      }, [applyLocal, runMutation, source, t]);

      const toggleAutoIssues = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.autoIssues !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { autoIssues: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ autoIssues: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      const toggleAutoCiTasks = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.autoCiTasks !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { autoCiTasks: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ autoCiTasks: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P2.12: the metrics card exposes the PM summary setting. Same guarded
      // settings path as the other toggles, one settings write at a time.
      const toggleAutoSummary = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.autoSummary !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { autoSummary: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ autoSummary: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P3.1: the verifier gate defaults off, unlike the other board settings.
      const toggleVerdictGate = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = Boolean(current && current.settings && current.settings.verdictGate === true);
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { verdictGate: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ verdictGate: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P3.2: the lane guard gate defaults off, like the verifier gate.
      const toggleGuardGate = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = Boolean(current && current.settings && current.settings.guardGate === true);
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { guardGate: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ guardGate: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P4.1: worktree isolation defaults on, unlike the two gates; an absent
      // setting (old snapshot) reads as enabled and the toggle flips it off.
      const toggleWorktreeChats = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.worktreeChats !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { worktreeChats: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ worktreeChats: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // CLIENT-TASK-TEAMWORK: Agent teamwork defaults on, like worktree
      // isolation; an absent setting (old snapshot) reads as enabled.
      const toggleTeamworkChats = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.teamworkChats !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { teamworkChats: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ teamworkChats: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // CLIENT-POST-IMPLEMENTATION-APP-CHECK: the post-implementation app check
      // defaults on, like teamwork; an absent setting (old snapshot) reads as enabled.
      const toggleAutoComputerUse = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.autoComputerUse !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { autoComputerUse: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ autoComputerUse: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      const setWipLimit = React.useCallback(async (value) => {
        if (settingsBusyRef.current) return false;
        const next = value === null || value === undefined ? null : value;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((current) => Object.assign({}, current, {
          settings: Object.assign({}, current.settings, { wipLimit: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ wipLimit: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      const setAiBacklogLimit = React.useCallback(async (value) => {
        if (settingsBusyRef.current) return false;
        const next = Number(value);
        if (!Number.isInteger(next) || next < 1 || next > 20) return false;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((current) => Object.assign({}, current, {
          settings: Object.assign({}, current.settings, { aiBacklogLimit: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ aiBacklogLimit: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P1.5: the metrics card exposes the weekly digest setting. Same guarded
      // settings path as autoIssues, one settings write at a time.
      const toggleWeeklyDigest = React.useCallback(async () => {
        if (settingsBusyRef.current) return false;
        const current = snapshotRef.current;
        const enabled = !current || !current.settings || current.settings.weeklyDigest !== false;
        const next = !enabled;
        settingsBusyRef.current = true;
        setSettingsBusy(true);
        setNotice(null);
        applyLocal((value) => Object.assign({}, value, {
          settings: Object.assign({}, value.settings, { weeklyDigest: next }),
        }));
        const done = await runMutation((signal) => source.setSettings({ weeklyDigest: next }, signal));
        settingsBusyRef.current = false;
        if (aliveRef.current) setSettingsBusy(false);
        return done;
      }, [applyLocal, runMutation, source]);

      // P1.5: manual "run digest now". It ignores the 7-day window server-side
      // and stamps on success; the client refreshes the snapshot and metrics.
      const runDigest = React.useCallback(async () => {
        if (digestRef.current || !aliveRef.current) return false;
        digestRef.current = true;
        setDigestBusy(true);
        setMetricsError(null);
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        try {
          await source.runDigest({}, controller.signal);
          if (!aliveRef.current || controller.signal.aborted) return false;
          showNotice('digestRan');
          await fetchSnapshot({ quiet: true });
          return true;
        } catch (error) {
          if (aliveRef.current && !controller.signal.aborted) {
            const code = error && error.code;
            let message;
            if (code === 'model_unavailable') {
              message = t('noModel');
            } else if (code === 'analysis_failed' || code === 'analysis_empty' || code === 'analysis_aborted') {
              message = t('digestFailed');
            } else {
              message = messageFor(error, t, 'digestFailed');
            }
            setMetricsError(message);
          }
          return false;
        } finally {
          mutationsRef.current.delete(controller);
          digestRef.current = false;
          if (aliveRef.current) setDigestBusy(false);
        }
      }, [fetchSnapshot, showNotice, source, t]);

      // P1.4: showing the card loads metrics at once; hiding it aborts the
      // in-flight load so a late answer cannot paint a hidden panel. P3.1: the
      // mesh card shares the same data, so the load stays alive while it is open.
      const toggleMetrics = React.useCallback(() => {
        const next = !metricsVisibleRef.current;
        metricsVisibleRef.current = next;
        if (!aliveRef.current) return;
        setShowMetrics(next);
        if (!next) {
          if (!meshVisibleRef.current) {
            if (metricsRef.current) {
              metricsRef.current.abort();
              metricsRef.current = null;
            }
            setMetricsLoading(false);
          }
          return;
        }
        setMetricsError(null);
        const pending = fetchMetrics(null);
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }, [fetchMetrics]);

      // P3.1: the mesh overview reads snapshot lanes/workflow and the same
      // metrics answer; opening it triggers exactly one metrics fetch.
      const toggleMesh = React.useCallback(() => {
        const next = !meshVisibleRef.current;
        meshVisibleRef.current = next;
        if (!aliveRef.current) return;
        setShowMesh(next);
        if (!next) {
          if (!metricsVisibleRef.current) {
            if (metricsRef.current) {
              metricsRef.current.abort();
              metricsRef.current = null;
            }
            setMetricsLoading(false);
          }
          return;
        }
        setMetricsError(null);
        const pending = fetchMetrics(null);
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      }, [fetchMetrics]);

      // P1.1: every checklist edit sends the full replacement list to setDod.
      // The local task is updated first so a checkbox flips at click time; the
      // mutation's refresh then supplies the server's generated ids.
      const saveTaskDod = React.useCallback(async (task, items) => {
        if (!task || !aliveRef.current || savingDodRef.current !== null) return false;
        const clean = [];
        for (const item of Array.isArray(items) ? items : EMPTY_LIST) {
          if (!item || typeof item !== 'object') continue;
          const text = typeof item.text === 'string' ? item.text.trim() : '';
          if (text === '') continue;
          const next = { text, done: item.done === true };
          if (typeof item.id === 'string' && item.id !== '') next.id = item.id;
          clean.push(next);
          if (clean.length >= DOD_MAX) break;
        }
        savingDodRef.current = task.id;
        setSavingDod(task.id);
        applyLocal((current) => ({
          ...current,
          tasks: current.tasks.map((item) => (
            item.id === task.id ? Object.assign({}, item, { dod: clean }) : item
          )),
        }));
        let done = false;
        try {
          done = await runMutation((signal) => source.setDod({ id: task.id, items: clean }, signal));
        } finally {
          savingDodRef.current = null;
          if (aliveRef.current) setSavingDod(null);
        }
        return done;
      }, [applyLocal, runMutation, source]);

      // P2.13: a done task completed before summaries existed can ask the host
      // for one on demand. runMutation refreshes the snapshot afterwards, so the
      // chip and the panel come from the host's answer, never from a local guess.
      const generateTaskSummary = React.useCallback(async (id) => {
        if (!aliveRef.current || generatingSummaryRef.current !== null) return false;
        generatingSummaryRef.current = id;
        setGeneratingSummary(id);
        try {
          return await runMutation((signal) => source.generateSummary({ id }, signal));
        } finally {
          generatingSummaryRef.current = null;
          if (aliveRef.current) setGeneratingSummary(null);
        }
      }, [runMutation, source]);

      // P5: the row asks for a Russian context of the task's own fields. This
      // is intentionally not runMutation: its failures belong inside the open
      // panel (with retry), not in the page-level banner, and a successful
      // answer updates the row before the quiet snapshot refresh confirms it.
      // The panel state lives in the row, so a refresh never closes it.
      const generateTaskDescription = React.useCallback(async (id, force) => {
        if (!aliveRef.current || typeof id !== 'string' || id === '') {
          return { ok: false, message: t('taskContextFailed') };
        }
        if (generatingDescriptionRef.current !== null) {
          return { ok: false, busy: true };
        }
        generatingDescriptionRef.current = id;
        setGeneratingDescription(id);
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        try {
          const payload = force === true
            ? { id, force: true, language: source.localeId() === 'ru' ? 'ru' : 'en' }
            : { id, language: source.localeId() === 'ru' ? 'ru' : 'en' };
          const value = await source.generateDescription(payload, controller.signal);
          if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
          const task = value && value.task && typeof value.task === 'object' && !Array.isArray(value.task)
            ? value.task
            : value;
          const description = normalizeDescription(task && task.description);
          if (description === '') return { ok: false, message: t('taskContextFailed') };
          applyLocal((current) => ({
            ...current,
            tasks: current.tasks.map((item) => (
              item.id === id ? Object.assign({}, item, { description }) : item
            )),
          }));
          await fetchSnapshot({ quiet: true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          return { ok: true, description };
        } catch (error) {
          if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
          return { ok: false, message: messageFor(error, t, 'taskContextFailed') };
        } finally {
          mutationsRef.current.delete(controller);
          generatingDescriptionRef.current = null;
          if (aliveRef.current) setGeneratingDescription(null);
        }
      }, [applyLocal, fetchSnapshot, source, t]);

      // P6: a row appends one short journal entry. This is not runMutation:
      // its failures belong inside the open panel (with retry), not in the
      // page-level banner. The host's answer is authoritative, so the row is
      // repainted from the returned task before a quiet refresh confirms it,
      // and the panel stays open so the entry is visible immediately.
      const appendTaskWorkLog = React.useCallback(async (id, text) => {
        const value = typeof text === 'string' ? text.trim().slice(0, WORKLOG_TEXT_MAX) : '';
        if (!aliveRef.current || typeof id !== 'string' || id === '' || value === '') {
          return { ok: false, message: t('workLogFailed') };
        }
        if (appendingWorkLogRef.current !== null) return { ok: false, busy: true };
        appendingWorkLogRef.current = id;
        setAppendingWorkLog(id);
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        try {
          const result = await source.appendWorkLog({ id, text: value }, controller.signal);
          if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
          const task = result && result.task && typeof result.task === 'object' && !Array.isArray(result.task)
            ? result.task
            : result;
          // A host that answers without the field (or with malformed data)
          // must not erase entries the row already shows.
          if (task && Array.isArray(task.workLog)) {
            const workLog = normalizeWorkLog(task.workLog);
            applyLocal((current) => ({
              ...current,
              tasks: current.tasks.map((item) => (
                item.id === id ? Object.assign({}, item, { workLog }) : item
              )),
            }));
          }
          await fetchSnapshot({ quiet: true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          return { ok: true };
        } catch (error) {
          if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
          // An older host has no appendWorkLog endpoint and answers
          // unknown_method; that is a missing feature, not a transport
          // failure, so the panel explains it in the interface language.
          const code = error && error.code;
          return {
            ok: false,
            message: code === 'unknown_method'
              ? t('workLogFailed')
              : messageFor(error, t, 'workLogFailed'),
          };
        } finally {
          mutationsRef.current.delete(controller);
          appendingWorkLogRef.current = null;
          if (aliveRef.current) setAppendingWorkLog(null);
        }
      }, [applyLocal, fetchSnapshot, source, t]);

      // P3.3: readiness is read-only, so it must never throw at the click and
      // one task never runs two requests at once. The caller renders the
      // result; failures come back as a mergeCheckFailed outcome instead of a
      // banner, because the panel is the right place to explain the check.
      const checkMergeReadiness = React.useCallback((id) => {
        if (!aliveRef.current || typeof id !== 'string' || id === '') {
          return Promise.resolve({ ok: false, errorKey: 'mergeCheckFailed' });
        }
        const existing = mergeRequestsRef.current.get(id);
        if (existing) return existing.promise;
        const controller = new AbortController();
        mutationsRef.current.add(controller);
        const entry = { controller, promise: null };
        mergeRequestsRef.current.set(id, entry);
        entry.promise = (async () => {
          try {
            const value = await source.mergeReadiness({ id }, controller.signal);
            if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
            const readiness = normalizeMergeReadiness(value);
            if (readiness === null) return { ok: false, errorKey: 'mergeCheckFailed' };
            return { ok: true, readiness };
          } catch (error) {
            if (!aliveRef.current || controller.signal.aborted) return { ok: false, aborted: true };
            return { ok: false, errorKey: 'mergeCheckFailed' };
          } finally {
            mutationsRef.current.delete(controller);
            if (mergeRequestsRef.current.get(id) === entry) mergeRequestsRef.current.delete(id);
          }
        })();
        return entry.promise;
      }, [source]);

      // P1.2: empty clears the date (host normalizes absent/empty to null).
      const setTaskDue = React.useCallback(async (id, value) => {
        const dueAt = typeof value === 'string' && value !== '' ? value : null;
        const current = snapshotRef.current;
        const task = current && Array.isArray(current.tasks)
          ? current.tasks.find((item) => item.id === id)
          : null;
        if (task && normalizeDueAt(task.dueAt) === dueAt) return true;
        return await patchTask(id, { dueAt });
      }, [patchTask]);

      // P4.2 edit: a card can join or leave a group. Empty and whitespace mean
      // "no group", sent as null so the host's normalizer is the only clearing
      // path; patchTask applies the value locally and refreshes afterwards.
      const setTaskMergeGroup = React.useCallback(async (id, value) => {
        const mergeGroup = normalizeMergeGroup(value);
        return await patchTask(id, { mergeGroup: mergeGroup === '' ? null : mergeGroup });
      }, [patchTask]);

      // CLIENT-DESCRIPTION-EDITOR: a manual details save uses the same
      // patchTask path as every other task field, so the refreshed snapshot is
      // authoritative. Empty and whitespace clear the field with description:''.
      // The open context panel owns the failure message; a suppressed page
      // banner keeps a board-level error distinct from a details save failure.
      const saveTaskDetails = React.useCallback(async (id, value) => {
        if (!aliveRef.current || typeof id !== 'string' || id === '') {
          return { ok: false, message: t('detailsFailed') };
        }
        if (savingDetailsRef.current !== null) return { ok: false, busy: true };
        const description = normalizeDescription(value);
        savingDetailsRef.current = id;
        try {
          const ok = await patchTask(id, { description }, { onError: () => true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          return ok ? { ok: true, description } : { ok: false, message: t('detailsFailed') };
        } catch (error) {
          return { ok: false, message: t('detailsFailed') };
        } finally {
          savingDetailsRef.current = null;
        }
      }, [patchTask, t]);

      // Plan gate: an approved plan write uses the same patchTask path as the
      // details editor, so the refreshed snapshot is authoritative and the
      // open editor owns its inline failure. An empty plan clears the field.
      const saveTaskPlan = React.useCallback(async (id, value) => {
        if (!aliveRef.current || typeof id !== 'string' || id === '') {
          return { ok: false, message: t('planFailed') };
        }
        if (savingPlanRef.current !== null) return { ok: false, busy: true };
        const plan = normalizePlan(value);
        savingPlanRef.current = id;
        try {
          const ok = await patchTask(id, { plan }, { onError: () => true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          return ok ? { ok: true, plan } : { ok: false, message: t('planFailed') };
        } catch (error) {
          return { ok: false, message: t('planFailed') };
        } finally {
          savingPlanRef.current = null;
        }
      }, [patchTask, t]);

      // Plan gate: approval is a separate, deliberate action. Saving a plan
      // resets approval in the host; the user approves the refreshed plan here.
      const approveTaskPlan = React.useCallback(async (id) => {
        if (!aliveRef.current || typeof id !== 'string' || id === '') {
          return { ok: false, message: t('planFailed') };
        }
        try {
          const ok = await patchTask(id, { planApproved: true }, { onError: () => true });
          if (!aliveRef.current) return { ok: false, aborted: true };
          return ok ? { ok: true } : { ok: false, message: t('planFailed') };
        } catch (error) {
          return { ok: false, message: t('planFailed') };
        }
      }, [patchTask, t]);

      // P2: the row chip cycles quick -> standard -> deep; patchTask applies the
      // new mode locally before the mutation and refreshes after it.
      const cycleTaskWorkflow = React.useCallback(async (task) => {
        if (!task || !aliveRef.current || savingWorkflowRef.current !== null) return false;
        const next = NEXT_WORKFLOW[normalizeWorkflow(task.workflow)];
        savingWorkflowRef.current = task.id;
        setSavingWorkflow(task.id);
        try {
          return await patchTask(task.id, { workflow: next });
        } finally {
          savingWorkflowRef.current = null;
          if (aliveRef.current) setSavingWorkflow(null);
        }
      }, [patchTask]);

      // P3.1: the lane chip cycles general -> backend -> ... -> general. One
      // lane write at a time, optimistic like the workflow chip.
      const cycleTaskLane = React.useCallback(async (task) => {
        if (!task || !aliveRef.current || savingLaneRef.current !== null) return false;
        const next = NEXT_LANE[normalizeLane(task.lane)];
        savingLaneRef.current = task.id;
        setSavingLane(task.id);
        try {
          return await patchTask(task.id, { lane: next });
        } finally {
          savingLaneRef.current = null;
          if (aliveRef.current) setSavingLane(null);
        }
      }, [patchTask]);

      // Persisting the selection is best-effort: a failed write must not break
      // the click, and the in-memory selection still works for this visit.
      const persistUi = React.useCallback((patch) => {
        try {
          const pending = source.saveUi(patch);
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (error) {
          // The board remains usable; the next visit restores the older value.
        }
      }, [source]);

      const selectProject = React.useCallback((id) => {
        setProjectId(id);
        setAddProject(id === ALL_PROJECTS ? INBOX_ID : id);
        setShowDone(false);
        setAuditError(null);
        persistUi({ projectId: id });
      }, [persistUi]);

      const selectFilter = React.useCallback((value) => {
        setFilter(value);
        persistUi({ filter: value });
      }, [persistUi]);

      const updateShowDone = React.useCallback((value) => {
        setShowDone(value);
        persistUi({ showDone: Boolean(value) });
      }, [persistUi]);

      // Restore the Tasks page selection once, after the first snapshot. It is
      // persisted in the board state rather than this browser's storage, so it
      // survives a reload and a DSH restart (the Web UI port can change).
      React.useEffect(() => {
        if (snapshot === null || uiAppliedRef.current) return;
        uiAppliedRef.current = true;
        const ui = snapshot.ui;
        if (!ui) return;
        const project = typeof ui.projectId === 'string' ? ui.projectId : ALL_PROJECTS;
        if (project === ALL_PROJECTS) {
          setProjectId(ALL_PROJECTS);
          setAddProject(INBOX_ID);
        } else if (project === INBOX_ID || isKnownProject(snapshot, project)) {
          setProjectId(project);
          setAddProject(project);
        } else {
          // The saved project was removed from the workspace registry: drop the
          // stale preference instead of leaving the board scoped to nothing.
          persistUi({ projectId: ALL_PROJECTS });
        }
        if (ui.filter === 'open' || ui.filter === 'done' || ui.filter === 'all') setFilter(ui.filter);
        if (typeof ui.showDone === 'boolean') setShowDone(ui.showDone);
      }, [snapshot, persistUi]);

      React.useEffect(() => {
        aliveRef.current = true;
        void fetchSnapshot({});
        const handleFocus = () => { void fetchSnapshot({ quiet: true }); };
        const handleVisibility = () => {
          if (document.visibilityState === 'visible') void fetchSnapshot({ quiet: true });
        };
        window.addEventListener('focus', handleFocus);
        document.addEventListener('visibilitychange', handleVisibility);
        const timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') void fetchSnapshot({ quiet: true });
        }, POLL_INTERVAL_MS);
        return () => {
          aliveRef.current = false;
          continueLoadRef.current += 1;
          window.removeEventListener('focus', handleFocus);
          document.removeEventListener('visibilitychange', handleVisibility);
          window.clearInterval(timer);
          if (noticeTimerRef.current !== null) {
            window.clearTimeout(noticeTimerRef.current);
            noticeTimerRef.current = null;
          }
          if (refreshRef.current) refreshRef.current.abort();
          if (metricsRef.current) metricsRef.current.abort();
          mergeRequestsRef.current.forEach((entry) => entry.controller.abort());
          mergeRequestsRef.current.clear();
          mutationsRef.current.forEach((controller) => controller.abort());
          mutationsRef.current.clear();
        };
      }, [fetchSnapshot]);

      return {
        snapshot,
        sessions,
        prs,
        notice,
        status,
        loadError,
        actionError,
        auditError,
        analyzing,
        resolvingItem,
        refreshing,
        startingChat,
        planningTask,
        continuePicker,
        continuingSession,
        recordingTest,
        syncingIssue,
        settingsBusy,
        // P3.2: the page reads the gate from here and passes it to the row and
        // the metrics card; the toggle below writes the same setting.
        guardGate: Boolean(snapshot && snapshot.settings && snapshot.settings.guardGate === true),
        // P4.1: worktree isolation is on unless the host snapshot says false.
        worktreeChats: !snapshot || !snapshot.settings || snapshot.settings.worktreeChats !== false,
        // CLIENT-TASK-TEAMWORK: Agent teamwork is on unless the snapshot says false.
        teamworkChats: !snapshot || !snapshot.settings || snapshot.settings.teamworkChats !== false,
        // CLIENT-POST-IMPLEMENTATION-APP-CHECK: the post-implementation app check is on unless false.
        autoComputerUse: !snapshot || !snapshot.settings || snapshot.settings.autoComputerUse !== false,
        search,
        priority,
        sortDue,
        showMetrics,
        showMesh,
        metrics,
        metricsLoading,
        metricsError,
        digestBusy,
        savingDod,
        savingWorkflow,
        savingLane,
        generatingSummary,
        generatingDescription,
        appendingWorkLog,
        filter,
        projectId,
        showDone,
        addTitle,
        addProject,
        addWorkflow,
        addLane,
        addMergeGroup,
        addDescription,
        addFiles,
        addModel,
        addEffort,
        modelOptions,
        modelStatus,
        modelError,
        uploadError,
        uploadingFiles: addFiles.some(entry => entry.status === 'uploading'),
        attachFiles,
        removeAddFile,
        chooseAddModel,
        setAddEffort,
        adding,
        setFilter: selectFilter,
        selectProject,
        setShowDone: updateShowDone,
        setAddTitle,
        setAddProject,
        setAddWorkflow,
        setAddLane,
        setAddMergeGroup,
        setAddDescription,
        setSearch,
        setPriority,
        setSortDue,
        addTask,
        refresh,
        patchTask,
        cycleTaskWorkflow,
        cycleTaskLane,
        attemptDone,
        markDoneAnyway,
        deleteTask,
        runAnalysis,
        retryAudit: () => { void runAnalysis(lastAuditModeRef.current); },
        resolveSuggestion,
        startTaskChat,
        startAnalysisChat,
        openTaskChat,
        openContinuePicker,
        closeContinuePicker,
        retryContinueSessions,
        continueTaskSession,
        newChatFromContinue,
        recordTaskTest,
        syncTaskIssue,
        toggleAutoIssues,
        toggleAutoCiTasks,
        toggleAutoSummary,
        toggleVerdictGate,
        toggleGuardGate,
        toggleWorktreeChats,
        toggleTeamworkChats,
        toggleAutoComputerUse,
        setWipLimit,
        setAiBacklogLimit,
        toggleWeeklyDigest,
        runDigest,
        toggleMetrics,
        toggleMesh,
        saveTaskDod,
        setTaskDue,
        setTaskMergeGroup,
        saveTaskDetails,
        saveTaskPlan,
        approveTaskPlan,
        planTask,
        generateTaskSummary,
        generateTaskDescription,
        appendTaskWorkLog,
        checkMergeReadiness,
      };
    }

    // ---- Icons (inline SVG, currentColor; artwork may carry its own colors) --
    function SvgIcon(props) {
      return h('svg', {
        width: props.size,
        height: props.size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      }, props.children);
    }

    function IconArrowLeft(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M14.5 6.5 9 12l5.5 5.5',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('path', { d: 'M9.5 12H19', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      );
    }

    function IconRefresh(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M19 12a7 7 0 1 1-2.05-4.95',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        }),
        h('path', {
          d: 'M19 4.5V9h-4.5',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      );
    }

    function IconSpark(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M11 3.5l1.6 4.4 4.4 1.6-4.4 1.6L11 15.5l-1.6-4.4L5 9.5l4.4-1.6L11 3.5z',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M17.8 14.2l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6z',
          fill: 'currentColor', opacity: 0.55,
        }),
      );
    }

    function IconChart(props) {
      return h(SvgIcon, { size: props.size },
        h('path', { d: 'M5 19v-6M10 19V7M15 19v-9M20 19V4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      );
    }

    // P3.1: the mesh toggle's icon is a three-node graph, not a chart.
    function IconMesh(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M8 7.5 12 16l4-8.5M8 7.5h8',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('circle', { cx: 8, cy: 6.5, r: 2.1, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('circle', { cx: 16, cy: 6.5, r: 2.1, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('circle', { cx: 12, cy: 17, r: 2.1, stroke: 'currentColor', strokeWidth: 1.5 }),
      );
    }

    function IconHelp(props) {
      return h(SvgIcon, { size: props.size },
        h('circle', { cx: 12, cy: 12, r: 8.2, stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', {
          d: 'M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 1.9-2.4 3.4',
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('circle', { cx: 12, cy: 16.6, r: 0.9, fill: 'currentColor' }),
      );
    }

    function IconPlay(props) {
      return h(SvgIcon, { size: props.size },
        h('path', { d: 'M8 5.5 18 12 8 18.5z', fill: 'currentColor', opacity: 0.85 }),
      );
    }

    function IconPause(props) {
      return h(SvgIcon, { size: props.size },
        h('rect', { x: 7, y: 5, width: 3.2, height: 14, rx: 1, fill: 'currentColor', opacity: 0.85 }),
        h('rect', { x: 13.8, y: 5, width: 3.2, height: 14, rx: 1, fill: 'currentColor', opacity: 0.85 }),
      );
    }

    function IconPencil(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M4.5 19.5h4L19.5 8.5l-4-4L4.5 15.5v4z',
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
        }),
        h('path', { d: 'M13.5 6.5l4 4', stroke: 'currentColor', strokeWidth: 1.6 }),
      );
    }

    function IconTrash(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M5 7h14M9.5 7V4.8h5V7M7.5 7l.9 12.2h7.2L16.5 7',
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      );
    }

    function IconChevron(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M9.5 6.5 15 12l-5.5 5.5',
          stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      );
    }

    function TaskBoardIcon(props) {
      const size = props.size || 18;
      const active = props.active === true;
      const stroke = active ? 1.9 : 1.5;
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
        h('rect', {
          x: 4, y: 3, width: 16, height: 18, rx: 3.5,
          stroke: 'currentColor', strokeWidth: stroke, opacity: active ? 1 : 0.8,
        }),
        h('path', {
          d: 'M8.2 9.1l1.7 1.7 3-3',
          stroke: 'currentColor', strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M8.2 15l1.7 1.7 3-3',
          stroke: 'currentColor', strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M17 6.6l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9z',
          fill: '#ffb020',
          opacity: active ? 1 : 0.7,
        }),
      );
    }

    function Spinner() {
      return h('span', { className: 'tb-spinner', 'aria-hidden': 'true' });
    }

    function IconChat(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M4.5 5.5h15v10h-9L6 19v-3.5H4.5z',
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
        }),
        h('path', { d: 'M8.5 9.5h7M8.5 12.2h4.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
      );
    }

    // P2.11: a chat bubble with a forward arrow reads as "continue this chat".
    function IconContinue(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M4.5 5.5h15v10h-9L6 19v-3.5H4.5z',
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M8.5 10.5h7M12.5 7.5l3 3-3 3',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      );
    }

    function IconCheck(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M5 12.6l4.2 4.2L19 6.8',
          stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
      );
    }

    function IconCross(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
          stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
        }),
      );
    }

    function IconEye(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12Z',
          stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinejoin: 'round',
        }),
        h('circle', {
          cx: 12, cy: 12, r: 2.6, stroke: 'currentColor', strokeWidth: 1.6, fill: 'none',
        }),
      );
    }

    // ---- Voice details ------------------------------------------------------
    // The Task Board does not ship a transcription service. It uses the
    // installed DSH Voice input Remote for the catalog and transcription, and
    // only owns the browser microphone capture and the WAV encoding around it.
    function encodeVoiceWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2);
      const view = new DataView(bytes.buffer);
      const text = (at, value) => { for (let i = 0; i < value.length; i += 1) bytes[at + i] = value.charCodeAt(i); };
      text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      for (let i = 0; i < samples.length; i += 1) {
        const value = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      }
      return bytes;
    }

    function voiceAudioBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      return btoa(text);
    }

    class VoiceRecorder {
      constructor() {
        this.stream = null;
        this.recorder = null;
        this.context = null;
        this.chunks = [];
        this.disposal = null;
      }

      async start() {
        const media = typeof navigator === 'object' ? navigator.mediaDevices : null;
        if (!media || typeof media.getUserMedia !== 'function' || typeof MediaRecorder === 'undefined') {
          throw new Error('voiceUnavailable');
        }
        try {
          this.stream = await media.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
        } catch (error) {
          if (error && error.name === 'NotAllowedError') throw new Error('voicePermission');
          if (error && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) throw new Error('voiceUnavailable');
          throw new Error('voiceFailed');
        }
        try {
          this.recorder = new MediaRecorder(this.stream);
          this.recorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) this.chunks.push(event.data);
          };
          this.recorder.start();
        } catch (error) {
          await this.dispose();
          throw new Error('voiceUnavailable');
        }
      }

      async stop(maxDurationSeconds) {
        const recorder = this.recorder;
        if (!recorder || recorder.state !== 'recording') {
          await this.dispose();
          throw new Error('voiceFailed');
        }
        try {
          await new Promise((resolve, reject) => {
            recorder.onstop = () => resolve();
            recorder.onerror = () => reject(new Error('voiceFailed'));
            recorder.stop();
          });
          if (this.stream) this.stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(this.chunks, { type: recorder.mimeType });
          if (blob.size === 0) throw new Error('voiceEmpty');
          const AudioCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
          if (!AudioCtor) throw new Error('voiceUnavailable');
          this.context = new AudioCtor();
          const decoded = await this.context.decodeAudioData(await blob.arrayBuffer());
          const seconds = Math.max(1, Math.min(decoded.duration, maxDurationSeconds || 120));
          const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(seconds * 16000)), 16000);
          const source = offline.createBufferSource();
          source.buffer = decoded;
          source.connect(offline.destination);
          source.start();
          const rendered = await offline.startRendering();
          return encodeVoiceWave(rendered.getChannelData(0));
        } finally {
          await this.dispose();
        }
      }

      dispose() {
        if (this.disposal === null) {
          this.disposal = (async () => {
            if (this.recorder && this.recorder.state === 'recording') {
              try { this.recorder.stop(); } catch (error) { /* already stopped */ }
            }
            if (this.stream) this.stream.getTracks().forEach((track) => track.stop());
            this.stream = null;
            this.chunks = [];
            if (this.context) {
              try { await this.context.close(); } catch (error) { /* context already closed */ }
              this.context = null;
            }
          })();
        }
        return this.disposal;
      }
    }

    function voiceResultValue(result) {
      if (result && result.ok === true && Object.prototype.hasOwnProperty.call(result, 'value')) return result.value;
      if (result && result.ok === false) {
        const failure = result.error || {};
        throw new Error(failure.message || failure.code || 'voiceFailed');
      }
      return result;
    }

    function voiceLanguageFor(provider, catalog, localeId) {
      const display = String(localeId || 'en').toLowerCase().split(/[-_]/)[0];
      const languages = provider && Array.isArray(provider.languages) ? provider.languages : [];
      // Prefer the interface language when the provider supports it; fall
      // back to provider-side detection before a manually selected language.
      if (languages.includes(display)) return display;
      if (languages.includes('auto')) return 'auto';
      return catalog && catalog.selection ? catalog.selection.language : 'auto';
    }

    function looksLikeCjk(text) {
      return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(text || ''));
    }

    function VoiceDetailsButton(props) {
      const { t, speech, localeId, disabled, onText } = props;
      const [phase, setPhase] = React.useState('idle');
      const [message, setMessage] = React.useState('');
      const recorderRef = React.useRef(null);
      const abortRef = React.useRef(null);
      const timerRef = React.useRef(null);
      const aliveRef = React.useRef(true);

      const clearTimer = () => {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      };
      const release = () => {
        clearTimer();
        if (abortRef.current) {
          abortRef.current.abort();
          abortRef.current = null;
        }
        if (recorderRef.current) {
          const recorder = recorderRef.current;
          recorderRef.current = null;
          void recorder.dispose();
        }
      };
      React.useEffect(() => () => {
        aliveRef.current = false;
        release();
      }, []);

      const fail = (error) => {
        if (!aliveRef.current) return;
        release();
        setPhase('error');
        const key = error && typeof error.message === 'string' && error.message.indexOf('voice') === 0
          ? error.message
          : 'voiceFailed';
        setMessage(t(key) || t('voiceFailed'));
      };

      const stop = async () => {
        const recorder = recorderRef.current;
        if (!recorder || phase !== 'recording') return;
        clearTimer();
        if (aliveRef.current) {
          setPhase('transcribing');
          setMessage(t('voiceTranscribing'));
        }
        try {
          const catalog = voiceResultValue(await speech.catalog());
          const providers = Array.isArray(catalog.providers) ? catalog.providers : [];
          const provider = providers.find((item) => item && item.id === catalog.selection.providerId) || null;
          const maxBytes = Number.isFinite(catalog.maxAudioBytes) ? catalog.maxAudioBytes : 4 * 1024 * 1024;
          const bytes = await recorder.stop(catalog.maxDurationSeconds);
          if (bytes.length > maxBytes) throw new Error('voiceTooLarge');
          const language = voiceLanguageFor(provider, catalog, localeId);
          abortRef.current = new AbortController();
          const result = await speech.transcribe({
            audioBase64: voiceAudioBase64(bytes),
            providerId: catalog.selection.providerId,
            language,
          }, abortRef.current.signal);
          const transcript = voiceResultValue(result);
          const text = transcript && typeof transcript.text === 'string' ? transcript.text.trim() : '';
          if (text === '') throw new Error('voiceEmpty');
          const display = String(localeId || 'en').toLowerCase().split(/[-_]/)[0];
          if (display !== 'zh' && display !== 'ja' && display !== 'ko' && looksLikeCjk(text)) {
            throw new Error('voiceWrongLanguage');
          }
          if (!aliveRef.current) return;
          onText(text);
          setPhase('idle');
          setMessage('');
        } catch (error) {
          fail(error);
        } finally {
          recorderRef.current = null;
          if (abortRef.current) abortRef.current = null;
        }
      };

      const start = async () => {
        if (!speech || disabled || phase === 'requesting' || phase === 'recording' || phase === 'transcribing') return;
        setPhase('requesting');
        setMessage(t('voiceStarting'));
        try {
          const catalog = voiceResultValue(await speech.catalog());
          const providers = Array.isArray(catalog.providers) ? catalog.providers : [];
          const provider = providers.find((item) => item && item.id === catalog.selection.providerId);
          if (!provider) throw new Error('voiceUnavailable');
          const display = String(localeId || 'en').toLowerCase().split(/[-_]/)[0];
          const languages = Array.isArray(provider.languages) ? provider.languages : [];
          if (!languages.includes(display) && !languages.includes('auto')) {
            throw new Error('voiceLanguageUnsupported');
          }
          if (display === 'ru' && !languages.includes('ru')) {
            throw new Error('voiceNoRussian');
          }
          const preparation = provider.preparation && provider.preparation.phase;
          if (preparation !== 'ready' && preparation !== 'standby' && preparation !== 'waking') {
            throw new Error('voiceNotReady');
          }
          const recorder = new VoiceRecorder();
          recorderRef.current = recorder;
          await recorder.start();
          if (!aliveRef.current) { release(); return; }
          setPhase('recording');
          setMessage(t('voiceRecording'));
          const limit = Number.isFinite(catalog.maxDurationSeconds) ? catalog.maxDurationSeconds : 120;
          timerRef.current = setTimeout(() => { void stop(); }, limit * 1000);
        } catch (error) {
          fail(error);
        }
      };

      const cancel = () => {
        release();
        if (aliveRef.current) { setPhase('idle'); setMessage(''); }
      };

      if (!speech) {
        return h('button', {
          type: 'button',
          className: 'tb-mic-btn',
          disabled: true,
          title: t('voiceUnavailable'),
          'aria-label': t('voiceUnavailable'),
        }, h(IconMicrophone, { size: 16 }));
      }

      const busy = phase === 'requesting' || phase === 'transcribing';
      const buttonTitle = phase === 'recording' ? t('voiceStop')
        : phase === 'idle' ? t('voiceHint')
          : phase === 'error' ? t('voiceDismiss')
            : phase === 'requesting' ? t('voiceStarting')
              : t('voiceTranscribing');
      return h('div', { className: 'tb-voice-wrap' }, [
        h('button', {
          key: 'mic',
          type: 'button',
          className: phase === 'recording' ? 'tb-mic-btn tb-mic-active' : 'tb-mic-btn',
          'data-voice-phase': phase,
          disabled: disabled || busy,
          title: buttonTitle,
          'aria-label': buttonTitle,
          onClick: phase === 'recording' ? () => { void stop(); } : phase === 'idle' ? () => { void start(); } : cancel,
        }, phase === 'requesting' || phase === 'transcribing' ? h(Spinner) : h(IconMicrophone, { size: 16 })),
        message !== '' ? h('span', {
          key: 'status',
          className: 'tb-voice-status',
          role: 'status',
          'aria-live': 'polite',
        }, message) : null,
      ]);
    }

    function IconMicrophone(props) {
      return h(SvgIcon, { size: props.size },
        h('path', {
          d: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3Z',
          stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M6.5 11.5v.5a5.5 5.5 0 0 0 11 0v-.5M12 17.5v3M9 20.5h6',
          stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round',
        }),
      );
    }

    // ---- Sub-components -----------------------------------------------------
    function ProjectRail(props) {
      const { t, projects, counts, selected, onSelect, scopeHint } = props;
      const rows = [
        { id: ALL_PROJECTS, title: t('allProjects'), count: counts.totalOpen, path: null },
        { id: INBOX_ID, title: t('inbox'), count: counts.inboxOpen, path: null },
      ];
      for (const project of projects) {
        if (project.id === INBOX_ID) continue;
        rows.push({
          id: project.id,
          title: project.title,
          count: (counts.byProject[project.id] || {}).open || 0,
          path: project.path,
        });
      }
      const items = rows.map((row) => (
        h('button', {
          key: row.id,
          type: 'button',
          className: row.id === selected ? 'tb-rail-item tb-rail-item-active' : 'tb-rail-item',
          'aria-pressed': row.id === selected,
          title: row.path ? t('hintProjectRail') + ' · ' + row.path : t('hintProjectRail'),
          onClick: () => onSelect(row.id),
        },
          h('span', { className: 'tb-rail-label' }, row.title),
          h('span', { className: 'tb-count' }, String(row.count)),
        )
      ));
      if (scopeHint) {
        items.push(h('p', { key: 'scope-hint', className: 'tb-scope-hint', role: 'note' }, scopeHint));
      }
      return h('nav', { className: 'tb-rail', 'aria-label': t('allProjects') }, items);
    }

    function AddTaskForm(props) {
      const {
        t, projects, value, onValue, project, onProject, workflow, onWorkflow, lane, onLane,
        mergeGroup, onMergeGroup, details, onDetails, onSubmit, disabled, inputRef, speech,
        localeId, files, onAttachFiles, onRemoveFile, models, modelStatus, modelError, model,
        onModel, effort, onEffort, uploadError, uploading,
      } = props;
      const fileInputRef = React.useRef(null);
      const selectedModel = models.find(item => item.key === model) || null;
      // A stale effort from a previously selected model falls back to that
      // model's default instead of rendering an unmatched <option>.
      const effortValue = selectedModel === null
        ? ''
        : (selectedModel.efforts.some(item => item.id === effort) ? effort : selectedModel.defaultEffort);
      const failedFile = files.find(entry => entry.status === 'error') || null;
      const attachmentError = failedFile !== null
        ? (typeof failedFile.error === 'string' && failedFile.error !== '' ? failedFile.error : t('attachFailed'))
        : uploadError;
      const pickFiles = (event) => {
        const list = event.target.files;
        if (list && list.length > 0) onAttachFiles(list);
        // Clear the input so choosing the same file again still fires change.
        event.target.value = '';
      };
      const options = [{ id: INBOX_ID, title: t('inbox') }];
      for (const item of projects) {
        if (item.id === INBOX_ID) continue;
        options.push({ id: item.id, title: item.title });
      }
      return h('form', { className: 'tb-add', onSubmit }, [
        h('input', {
          key: 'title',
          ref: inputRef,
          className: 'tb-input',
          type: 'text',
          maxLength: 500,
          value,
          placeholder: t('addPlaceholder'),
          'aria-label': t('addPlaceholder'),
          title: t('hintAdd'),
          onChange: (event) => onValue(event.target.value),
        }),
        // CLIENT-DESCRIPTION-EDITOR: the title is too short for the scope, so
        // the add form takes an optional multiline details field directly under
        // it. It spans its own row and never blocks adding a task.
        h('div', { key: 'details-row', className: 'tb-details-row' }, [
          h('textarea', {
            key: 'details',
            name: 'addDescription',
            className: 'tb-input tb-details-input',
            rows: 5,
            maxLength: DESCRIPTION_MAX,
            value: details,
            placeholder: t('detailsPlaceholder'),
            'aria-label': t('details'),
            title: t('detailsPlaceholder'),
            disabled,
            onChange: (event) => onDetails(event.target.value),
          }),
          h(VoiceDetailsButton, {
            key: 'voice',
            t,
            speech,
            localeId,
            disabled,
            onText: (text) => {
              const current = details.trim();
              const next = current === '' ? text : current + ' ' + text;
              onDetails(next.slice(0, DESCRIPTION_MAX));
            },
          }),
        ]),
        // File chips are uploaded before the task exists, so a slow or refused
        // upload is visible and removable without blocking the title.
        h('div', { key: 'attachments-row', className: 'tb-attach-row' }, [
          h('input', {
            key: 'file-input',
            ref: fileInputRef,
            type: 'file',
            multiple: true,
            className: 'tb-file-input',
            tabIndex: -1,
            'aria-hidden': 'true',
            onChange: pickFiles,
          }),
          h('button', {
            key: 'attach',
            type: 'button',
            className: 'tb-btn tb-btn-ghost tb-btn-sm tb-attach-btn',
            title: t('attachHint'),
            'aria-label': t('attachFiles'),
            disabled: disabled || uploading,
            onClick: () => {
              if (fileInputRef.current) fileInputRef.current.click();
            },
          }, t('attachFiles')),
          files.length === 0 ? null : h('ul', { key: 'files', className: 'tb-attach-list' }, files.map(entry => (
            h('li', {
              key: entry.id,
              className: 'tb-attach-chip',
              'data-status': entry.status,
              title: entry.error || entry.name,
            }, [
              h('span', { key: 'name', className: 'tb-attach-name' }, entry.name),
              entry.status === 'uploading' ? h(Spinner, { key: 'spinner' }) : null,
              h('button', {
                key: 'remove',
                type: 'button',
                className: 'tb-attach-remove',
                title: t('attachRemove'),
                'aria-label': t('attachRemove') + ' — ' + entry.name,
                disabled,
                onClick: () => onRemoveFile(entry.id),
              }, '×'),
            ])
          ))),
        ]),
        attachmentError ? h('p', {
          key: 'attach-error',
          className: 'tb-attach-note',
          role: 'note',
        }, attachmentError) : null,
        h('select', {
          key: 'project',
          className: 'tb-select',
          value: project,
          'aria-label': t('project'),
          title: t('hintProject'),
          onChange: (event) => onProject(event.target.value),
        }, options.map((option) => (
          h('option', { key: option.id, value: option.id }, option.title)
        ))),
        h('select', {
          key: 'workflow',
          className: 'tb-select tb-workflow-select',
          value: normalizeWorkflow(workflow),
          'aria-label': t('workflowLabel'),
          title: t('workflowHint'),
          onChange: (event) => onWorkflow(normalizeWorkflow(event.target.value)),
        }, WORKFLOW_ORDER.map((mode) => (
          h('option', { key: mode, value: mode }, t(WORKFLOW_KEYS[mode]))
        ))),
        // P3.1: Auto sends no lane so the host auto-triages; a specific lane
        // is an explicit user override.
        h('select', {
          key: 'lane',
          className: 'tb-select tb-lane-select',
          value: normalizeLaneChoice(lane) || 'auto',
          'aria-label': t('lane'),
          title: t('laneHint'),
          onChange: (event) => onLane(event.target.value),
        }, [h('option', { key: 'auto', value: 'auto' }, t('laneAuto'))].concat(
          LANE_ORDER.map((value) => (
            h('option', { key: value, value }, t(LANE_KEYS[value]))
          )),
        )),
        // The model/effort pair is optional: leaving the default keeps the
        // Host's current selection and spends no extra selectModel call. Both
        // stay in one row group so Effort is always visibly next to Model.
        h('div', { key: 'model-group', className: 'tb-model-group' }, [
          h('select', {
            key: 'model',
            className: 'tb-select tb-model-select',
            value: model,
            'aria-label': t('modelLabel'),
            title: modelStatus === 'error' && typeof modelError === 'string' && modelError !== ''
              ? modelError
              : t('modelHint'),
            disabled: disabled || modelStatus === 'loading' || modelStatus === 'error',
            onChange: (event) => onModel(event.target.value),
          }, [h('option', { key: 'default', value: NO_MODEL_KEY }, modelStatus === 'loading'
            ? t('modelLoading')
            : modelStatus === 'error' ? t('modelUnavailable') : t('modelDefault'))].concat(
            models.map(item => h('option', {
              key: item.key,
              value: item.key,
            }, item.providerName + ' — ' + item.name)),
          )),
          // Effort stays visible next to Model before a model is chosen: a
          // control that appears only for some models is easy to miss entirely.
          h('select', {
            key: 'effort',
            className: 'tb-select tb-effort-select',
            value: effortValue,
            'aria-label': t('effortLabel'),
            title: selectedModel === null
              ? t('effortNoModelHint')
              : (selectedModel.efforts.length === 0 ? t('effortNoneHint') : t('effortHint')),
            disabled: disabled || selectedModel === null || selectedModel.efforts.length === 0,
            onChange: (event) => onEffort(event.target.value),
          }, [h('option', { key: 'default', value: '' }, t('effortDefault'))].concat(
            (selectedModel === null ? [] : selectedModel.efforts).map(item => h('option', {
              key: item.id,
              value: item.id,
            }, item.name)),
          )),
        ]),
        // P4.2: explicit membership only — an empty field sends no group, so
        // unrelated cards are never grouped by inference.
        h('input', {
          key: 'merge-group',
          className: 'tb-input tb-merge-group-input',
          type: 'text',
          maxLength: MERGE_GROUP_MAX,
          value: mergeGroup,
          placeholder: t('mergeGroupPlaceholder'),
          'aria-label': t('mergeGroup'),
          title: t('mergeGroupHint'),
          onChange: (event) => onMergeGroup(event.target.value),
        }),
        h('button', {
          key: 'submit',
          type: 'submit',
          className: 'tb-btn tb-btn-primary',
          title: t('hintAdd'),
          disabled: disabled || uploading || value.trim() === '',
        }, t('add')),
      ]);
    }

    function Filters(props) {
      const { t, value, onChange } = props;
      const items = [
        ['open', 'filterOpen'],
        ['done', 'filterDone'],
        ['all', 'filterAll'],
      ];
      return h('div', { className: 'tb-filters' }, items.map((item) => (
        h('button', {
          key: item[0],
          type: 'button',
          className: value === item[0] ? 'tb-filter tb-filter-active' : 'tb-filter',
          'aria-pressed': value === item[0],
          title: t('hintFilter'),
          onClick: () => onChange(item[0]),
        }, t(item[1]))
      )));
    }

    function SessionStatusChip(props) {
      const { t, session } = props;
      let state = 'unknown';
      let label = t('sessionUnknown');
      if (session && typeof session === 'object') {
        if (session.running === true) {
          state = 'running';
          label = t('sessionRunning');
        } else if (Array.isArray(session.pendingInput) && session.pendingInput.length > 0) {
          state = 'waiting';
          label = t('sessionWaiting');
        } else {
          state = 'idle';
          label = t('sessionIdle');
        }
      }
      return h('span', {
        className: 'tb-session-chip',
        'data-state': state,
        title: label + ' · ' + t('hintSessionChip'),
      }, [
        h('span', { key: 'dot', className: 'tb-session-dot', 'aria-hidden': 'true' }),
        h('span', { key: 'label', className: 'tb-session-label' }, label),
      ]);
    }

    function IssueChip(props) {
      const { t, task, githubAvailable, syncing, onSync } = props;
      const issue = task && task.issue && typeof task.issue === 'object' ? task.issue : null;
      if (!issue) {
        if (!githubAvailable) return null;
        return h('button', {
          type: 'button',
          className: 'tb-issue tb-issue-create',
          title: t('issueCreate') + ' · ' + t('hintIssueChip'),
          'aria-label': t('issueCreate'),
          disabled: syncing,
          onClick: () => onSync(task.id, 'create'),
        }, [
          syncing ? h(Spinner, { key: 'spinner' }) : null,
          h('span', { key: 'label' }, syncing ? t('issueCreating') : t('issueCreate')),
        ]);
      }
      if (syncing || issue.status === 'creating') {
        // A create interrupted by a crash stays visible as a clickable retry.
        return h('button', {
          type: 'button',
          className: 'tb-issue tb-issue-creating',
          title: t('issueCreating') + ' · ' + t('hintIssueChip'),
          'aria-label': t('retry'),
          disabled: syncing,
          onClick: () => onSync(task.id, 'create'),
        }, [
          h(Spinner, { key: 'spinner' }),
          h('span', { key: 'label' }, t('issueCreating')),
        ]);
      }
      if (issue.status === 'error') {
        return h('button', {
          type: 'button',
          className: 'tb-issue tb-issue-error',
          title: (typeof issue.error === 'string' && issue.error !== '' ? issue.error : t('issueError'))
            + ' · ' + t('hintIssueChip'),
          'aria-label': t('retry'),
          disabled: syncing,
          onClick: () => onSync(task.id, 'create'),
        }, t('issueError'));
      }
      if (issue.status === 'open' || issue.status === 'closed') {
        const number = issue.number !== null && issue.number !== undefined ? '#' + String(issue.number) : '#?';
        const link = typeof issue.url === 'string' && issue.url !== ''
          ? h('a', {
            key: 'link',
            className: 'tb-issue-link',
            href: issue.url,
            target: '_blank',
            rel: 'noreferrer',
            title: number + ' · ' + t('hintIssueChip'),
          }, number)
          : h('span', { key: 'link', className: 'tb-issue-link', title: number + ' · ' + t('hintIssueChip') }, number);
        const closed = issue.status === 'closed';
        return h('span', {
          className: closed ? 'tb-issue tb-issue-closed' : 'tb-issue',
          title: (closed ? t('issueClosed') + ' · ' : '') + t('hintIssueChip'),
        }, closed
          ? [link, h('span', { key: 'state', className: 'tb-issue-state' }, ' · ' + t('issueClosed'))]
          : [link]);
      }
      return null;
    }

    // P0.2: a matched open PR renders as `#N` plus a CI marker; without CI
    // info the chip is just the issue-style link.
    function PrChip(props) {
      const { t, pr } = props;
      if (!pr || typeof pr !== 'object') return null;
      const number = pr.number !== null && pr.number !== undefined ? '#' + String(pr.number) : '#?';
      const label = t('prChip', { number });
      const hint = label + ' · ' + t('hintPrChip');
      const ciKey = CI_LABEL_KEYS[pr.ci] || null;
      const link = typeof pr.url === 'string' && pr.url !== ''
        ? h('a', {
          key: 'link',
          className: 'tb-pr-link',
          href: pr.url,
          target: '_blank',
          rel: 'noreferrer',
          title: hint,
          'aria-label': label,
        }, number)
        : h('span', { key: 'link', className: 'tb-pr-link', title: hint }, number);
      return h('span', { className: 'tb-pr', title: hint }, [
        link,
        ciKey ? h('span', {
          key: 'ci',
          className: 'tb-pr-ci',
          'data-ci': pr.ci,
          title: t(ciKey),
        }, t(ciKey)) : null,
      ]);
    }

    // P2.12: the completion summary folds out under a done row, in the same
    // pattern as the checklist. Content is never truncated; CSS wraps it.
    function SummaryPanel(props) {
      const { t, summary, id } = props;
      const textSection = (key, label, value) => (
        value === '' ? null : h('div', { key, className: 'tb-summary-section' }, [
          h('span', { key: 'label', className: 'tb-summary-label' }, label),
          h('p', { key: 'text', className: 'tb-summary-text' }, value),
        ])
      );
      const listSection = (key, label, items, ordered) => (
        items.length === 0 ? null : h('div', { key, className: 'tb-summary-section' }, [
          h('span', { key: 'label', className: 'tb-summary-label' }, label),
          h(ordered ? 'ol' : 'ul', {
            key: 'list',
            className: ordered ? 'tb-summary-list tb-summary-list-ordered' : 'tb-summary-list',
          }, items.map((item, index) => h('li', {
            key: 'item-' + String(index),
            className: 'tb-summary-item',
          }, item))),
        ])
      );
      const shot = summary.screenshot === '' ? null : h('div', {
        key: 'screenshot',
        className: 'tb-summary-section tb-summary-shot-row',
      }, (
        summary.screenshotUrl
          ? h('a', {
            key: 'link',
            className: 'tb-summary-shot',
            href: summary.screenshot,
            target: '_blank',
            rel: 'noopener noreferrer',
            title: summary.screenshot,
          }, t('summaryScreenshot'))
          : h('span', {
            key: 'text',
            className: 'tb-summary-shot-text',
            title: summary.screenshot,
          }, t('summaryScreenshot'))
      ));
      return h('div', {
        id,
        className: 'tb-summary',
        role: 'group',
        'aria-label': t('summaryChip'),
      }, [
        textSection('what', t('summaryWhat'), summary.what),
        textSection('why', t('summaryWhy'), summary.why),
        listSection('touched', t('summaryTouched'), summary.touched, false),
        listSection('verify', t('summaryVerify'), summary.verify, true),
        textSection('risks', t('summaryRisks'), summary.risks),
        shot,
      ]);
    }

    function TaskRow(props) {
      const {
        task, t, session, pr, localeId, githubAvailable, startingChat, recordingTest, syncingIssue,
        savingDod, savingWorkflow, savingLane, verdictGate, guardGate, generatingSummary,
        generatingDescription, appendingWorkLog,
        onToggleDone, onToggleDoing, onCyclePriority, onCycleWorkflow, onCycleLane,
        onRename, onDelete, onStartChat, onOpenChat, onContinueChat, onRecordTest,
        onSyncIssue, onMarkDoneAnyway, onSaveDod, onDueChange, onGenerateSummary,
        onGenerateDescription, onAppendWorkLog, onMergeReadiness, onSetMergeGroup,
        onSaveDetails, onSavePlan, onApprovePlan, onPlanTask, planningTask,
      } = props;
      const [editing, setEditing] = React.useState(false);
      const [draft, setDraft] = React.useState(task.title);
      // P0.1/P1.1: the inline gate bar is per row and only appears when a done
      // attempt needs a passed verification or a complete DoD checklist.
      const [gateReason, setGateReason] = React.useState(null);
      // P1.1: the checklist folds out under the row.
      const [dodOpen, setDodOpen] = React.useState(false);
      const [dodDraft, setDodDraft] = React.useState('');
      // P2.12: the PM summary folds out under a done row, like the checklist.
      const [summaryOpen, setSummaryOpen] = React.useState(false);
      // P3.1: the verifier record folds out under the row.
      const [verdictOpen, setVerdictOpen] = React.useState(false);
      // P3.2: the guard record folds out under the row too.
      const [guardOpen, setGuardOpen] = React.useState(false);
      // P3.3: readiness starts unknown; the chip stays t('mergeCheck') until
      // the first explicit click, and a failed check opens its error panel.
      const [mergeOpen, setMergeOpen] = React.useState(false);
      const [mergeChecking, setMergeChecking] = React.useState(false);
      const [mergeError, setMergeError] = React.useState(false);
      // P4.2a: group membership is editable on every row, not only from the
      // readiness panel (a todo card has no Merge panel yet).
      const [groupOpen, setGroupOpen] = React.useState(false);
      const [mergeReadiness, setMergeReadiness] = React.useState(null);
      // P4.1: the isolation record folds out a small read-only panel.
      const [worktreeOpen, setWorktreeOpen] = React.useState(false);
      // P5: the Russian context panel is per row; its failure is inline so the
      // page banner stays free for board-level problems.
      const [contextOpen, setContextOpen] = React.useState(false);
      const [contextError, setContextError] = React.useState('');
      // CLIENT-DESCRIPTION-EDITOR: the manual details editor lives inside the
      // context panel and closes with it, so a reopen starts from the snapshot.
      const [detailsOpen, setDetailsOpen] = React.useState(false);
      // Plan gate: the plan editor shares the context panel with the details
      // editor, and a plan-mode start failure stays inline beside the button.
      const [planOpen, setPlanOpen] = React.useState(false);
      const [planTaskError, setPlanTaskError] = React.useState('');
      // P6: the work log is a per-row journal. Its panel and input survive a
      // board refresh, and an append failure is inline with a retry.
      const [workLogOpen, setWorkLogOpen] = React.useState(false);
      const [workLogDraft, setWorkLogDraft] = React.useState('');
      const [workLogError, setWorkLogError] = React.useState('');
      const mergeBusyRef = React.useRef(false);
      const mountedRef = React.useRef(true);
      const cancelledRef = React.useRef(false);
      const done = task.status === 'done';
      const doing = task.status === 'doing';
      const priority = task.priority || 'normal';
      const priorityLabel = t(PRIORITY_KEYS[priority] || 'priorityNormal');
      const workflow = normalizeWorkflow(task.workflow);
      const workflowLabel = t(WORKFLOW_KEYS[workflow]);
      const workflowSaving = savingWorkflow === task.id;
      const workflowBusy = workflowSaving || Boolean(savingWorkflow);
      // Task-creation extras: a malformed stored selection renders nothing; a
      // real one is a read-only chip so the chosen model is visible later.
      const modelSelection = taskModelSelection(task);
      const attachments = taskAttachments(task);
      const attachmentTitle = attachmentNames(task);
      // P4.2: group membership is host-recorded; the row only displays it,
      // because group edits go through the task tool in this unit.
      const mergeGroupName = normalizeMergeGroup(task.mergeGroup);
      // P3.1: the lane chip is always present; an unknown lane reads as general.
      const lane = normalizeLane(task.lane);
      const laneLabel = t(LANE_KEYS[lane]);
      const laneSaving = savingLane === task.id;
      const laneBusy = laneSaving || Boolean(savingLane);
      const laneByUser = task.laneSource === 'user';
      // P3.1: a malformed verdict renders nothing; the gate only adds a muted
      // "No verdict" chip, never a recording control.
      const verdict = normalizeVerdict(task);
      const hasVerdict = verdict !== null;
      const verdictLabel = hasVerdict ? t(VERDICT_RESULT_KEYS[verdict.result]) : t('verdictMissing');
      const verdictId = 'tb-verdict-' + task.id;
      // P3.2: same defensive treatment as the verdict: a malformed guard
      // renders nothing, while the gate adds a muted missing chip.
      const guard = normalizeGuard(task);
      const hasGuard = guard !== null;
      const guardLabel = hasGuard ? t(GUARD_RESULT_KEYS[guard.result]) : t('guardMissing');
      const guardId = 'tb-guard-' + task.id;
      // P3.3: the chip state is derived from the last successful answer. A
      // refresh keeps the previous state visible while the next check runs.
      const mergeChipState = mergeReadiness !== null
        ? mergeStateOf(mergeReadiness)
        : (mergeError ? 'error' : (mergeChecking ? 'checking' : 'unknown'));
      const mergeLabel = mergeReadiness !== null ? mergeStateLabel(mergeChipState, t) : t('mergeCheck');
      const mergeId = 'tb-merge-' + task.id;
      const groupPanelId = 'tb-group-' + task.id;
      const sessionId = typeof task.sessionId === 'string' && task.sessionId !== '' ? task.sessionId : null;
      const starting = startingChat === task.id;
      const recording = recordingTest === task.id;
      const syncing = syncingIssue === task.id;
      const test = testSummary(task.lastTest, t, localeId);
      const testBusy = recordingTest !== null;
      const dod = dodSummary(task);
      const dodComplete = dod.total > 0 && dod.done === dod.total;
      const dodSaving = savingDod === task.id;
      const dodBusy = savingDod !== null;
      const dodId = 'tb-dod-' + task.id;
      // P2.12: absent or malformed summary data renders no chip at all.
      const summary = normalizeSummary(task);
      const summaryId = 'tb-summary-' + task.id;
      // P2.13: the on-demand control is per task, while its disabled state is
      // board-wide because only one generation is allowed to run at a time.
      const summaryGenerating = generatingSummary === task.id;
      const summaryBusy = generatingSummary !== null;
      // P4.1: isolation is host-recorded; a worktree needs a path, and the
      // title uses the same localized sentence the tooltip shows.
      const isolation = normalizeIsolation(task);
      const isolationMode = isolation === null ? '' : isolation.mode;
      const worktreeId = 'tb-worktree-' + task.id;
      let worktreeTitle = '';
      if (isolation !== null && isolation.mode === 'worktree') {
        worktreeTitle = isolation.branch !== ''
          ? t('worktreeTitle', { branch: isolation.branch, path: isolation.path })
          : isolation.path;
      }
      const dueAt = normalizeDueAt(task.dueAt);
      const dueOverdue = dueAt !== null && !done && dueAt < todayIso();
      const gateOpen = gateReason !== null;
      // P5: the Russian context is optional on every task. The chip is always
      // present; a generation in flight disables the controls board-wide, so
      // two model calls cannot race for one row.
      const description = normalizeDescription(task.description);
      const contextId = 'tb-task-context-' + task.id;
      const contextLoading = generatingDescription === task.id;
      const contextBusy = generatingDescription !== null;
      // Plan gate: the approved plan and the linked session's goal are
      // host-recorded; a malformed value renders nothing, never a broken chip.
      const plan = normalizePlan(task.plan);
      const hasPlan = plan !== null;
      const planApproved = plan !== null && task.planApproved === true;
      const goal = normalizeGoal(task.goal);
      const goalLabel = goal === null ? '' : t(GOAL_PHASE_KEYS[goal.phase]);
      const planTaskBusy = planningTask !== null;
      const planTaskRunning = planningTask === task.id;
      // P6: the journal is optional on every task. Entries are normalized
      // newest-first; the chip is always present so the panel is discoverable
      // before the first entry, and a dashed chip marks the empty state.
      const workLogEntries = normalizeWorkLog(task.workLog);
      const workLogId = 'tb-worklog-' + task.id;
      const workLogSaving = appendingWorkLog === task.id;
      const workLogBusy = Boolean(appendingWorkLog);
      React.useEffect(() => () => { mountedRef.current = false; }, []);
      // A row can become done through another path (issue sync, another
      // window); a stale gate bar must never linger on a finished task.
      React.useEffect(() => { if (done) setGateReason(null); }, [done]);
      // A summary belongs to a done task; reopening it must close the panel.
      React.useEffect(() => { if (!done) setSummaryOpen(false); }, [done]);
      // A verdict panel without a verdict (host refresh) must close itself.
      React.useEffect(() => { if (!hasVerdict) setVerdictOpen(false); }, [hasVerdict]);
      // A guard panel without a guard (host refresh) must close itself.
      React.useEffect(() => { if (!hasGuard) setGuardOpen(false); }, [hasGuard]);
      // A worktree panel without a worktree record must close itself.
      React.useEffect(() => { if (isolationMode !== 'worktree') setWorktreeOpen(false); }, [isolationMode]);
      // Readiness belongs to a done task; reopening it clears the chip.
      React.useEffect(() => {
        if (done) return;
        setMergeOpen(false);
        setMergeChecking(false);
        setMergeError(false);
        setMergeReadiness(null);
      }, [done]);

      const startEditing = () => {
        setDraft(task.title);
        cancelledRef.current = false;
        setEditing(true);
      };
      const commit = () => {
        if (cancelledRef.current) {
          cancelledRef.current = false;
          return;
        }
        const value = draft.trim();
        setEditing(false);
        if (value !== '' && value !== task.title) onRename(task.id, value);
      };
      const handleKeyDown = (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelledRef.current = true;
          setEditing(false);
        }
      };

      // P0.1/P1.1: a done click is refused client-side when there is no passed
      // test or the checklist is open, and the host's verification_required /
      // dod_incomplete answers open the same bar.
      const handleToggleDone = () => {
        if (!done) {
          if (!hasPassTest(task)) {
            setGateReason('verification');
            return;
          }
          if (hasOpenDod(task)) {
            setGateReason('dod');
            return;
          }
        }
        let outcome;
        try {
          outcome = onToggleDone(task);
        } catch (error) {
          return;
        }
        if (done) {
          Promise.resolve(outcome).catch(() => {});
          return;
        }
        Promise.resolve(outcome).then((result) => {
          if (!mountedRef.current) return;
          if (result && (result.dodIncomplete === true || result.refusedCode === 'dod_incomplete')) {
            setGateReason('dod');
          } else if (result && (result.needsTest === true || result.verificationRequired === true)) {
            setGateReason('verification');
          } else if (result && result.ok === true) {
            setGateReason(null);
          }
        }, () => {
          // attemptDone reports its failures through the page-level banner.
        });
      };
      const recordPassFromGate = () => {
        setGateReason(null);
        try {
          onRecordTest(task.id, 'pass');
        } catch (error) {
          // The page-level recorder reports its own failures.
        }
      };
      const markDoneAnywayFromGate = () => {
        setGateReason(null);
        try {
          const pending = onMarkDoneAnyway(task);
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (error) {
          // A click handler must never throw, even without a board service.
        }
      };
      // P2.13: the row only asks the page to generate; the page-level mutation
      // owns the error banner and the refresh, and this click never throws.
      const generateSummaryFromRow = () => {
        try {
          const pending = onGenerateSummary(task.id);
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (error) {
          // A row click must never throw, even without a board service.
        }
      };
      // P5: the row owns the panel and its inline error; the page resolves
      // with an outcome instead of throwing, so a click never escapes. A retry
      // keeps the panel open and regenerates with force once text exists.
      const generateContext = (force) => {
        if (contextBusy) return;
        setContextError('');
        let pending;
        try {
          pending = onGenerateDescription(task.id, force === true);
        } catch (error) {
          pending = Promise.resolve({ ok: false, message: t('taskContextFailed') });
        }
        Promise.resolve(pending).then((result) => {
          if (!mountedRef.current) return;
          if (result && result.ok === true) {
            setContextError('');
            setContextOpen(true);
          } else if (result && (result.aborted === true || result.busy === true)) {
            // The page unmounted, superseded the request or one is already
            // running; keep the last state instead of painting a false error.
          } else {
            setContextError((result && typeof result.message === 'string' && result.message !== '')
              ? result.message
              : t('taskContextFailed'));
            setContextOpen(true);
          }
        }, () => {
          if (!mountedRef.current) return;
          setContextError(t('taskContextFailed'));
          setContextOpen(true);
        });
      };
      // Plan gate: one plan-mode start per row click. The page resolves with
      // an outcome instead of throwing; a refusal keeps the panel open with
      // the reason inline, and the button disables while any start runs.
      const startApprovePlan = () => {
        if (!hasPlan || planApproved || planTaskBusy) return;
        setPlanTaskError('');
        let pending;
        try {
          pending = onApprovePlan(task.id);
        } catch (error) {
          pending = Promise.resolve({ ok: false, message: t('planFailed') });
        }
        Promise.resolve(pending).then((result) => {
          if (!mountedRef.current) return;
          if (result && result.ok === true) return;
          if (result && (result.aborted === true || result.busy === true)) return;
          setPlanTaskError(result && typeof result.message === 'string' && result.message !== ''
            ? result.message
            : t('planFailed'));
        }, () => {
          if (mountedRef.current) setPlanTaskError(t('planFailed'));
        });
      };
      const startPlanTask = () => {
        if (planTaskBusy) return;
        setPlanTaskError('');
        let pending;
        try {
          pending = onPlanTask(task.id);
        } catch (error) {
          pending = Promise.resolve({ ok: false, message: t('planTaskError') });
        }
        Promise.resolve(pending).then((result) => {
          if (!mountedRef.current) return;
          if (result && result.ok === true) {
            const warnings = [];
            if (result.promptFailed) warnings.push(t('chatPromptFailed'));
            if (result.planModeFailed) warnings.push(t('planModeFailed'));
            if (result.goalFailed) warnings.push(t('goalFailed'));
            setPlanTaskError(warnings.join(' · '));
            return;
          }
          if (result && (result.aborted === true || result.busy === true)) return;
          setPlanTaskError(result && typeof result.message === 'string' && result.message !== ''
            ? result.message
            : t('planTaskError'));
        }, () => {
          if (mountedRef.current) setPlanTaskError(t('planTaskError'));
        });
      };
      // CLIENT-DESCRIPTION-EDITOR: the manual editor is part of the panel, so
      // closing the panel also closes the editor and a reopen starts clean.
      // Plan gate: the plan editor and its inline error follow the same rule.
      const toggleContext = () => {
        if (contextOpen) {
          setDetailsOpen(false);
          setPlanOpen(false);
          setPlanTaskError('');
          setContextOpen(false);
          return;
        }
        setContextOpen(true);
      };
      const closeContext = () => {
        setDetailsOpen(false);
        setPlanOpen(false);
        setPlanTaskError('');
        setContextOpen(false);
      };
      // P6: one Add click appends one entry. The page resolves with an
      // outcome instead of throwing, so a click never escapes; a failure keeps
      // the draft for Retry and shows the reason inside the open panel. A
      // missing board callback is a wiring gap, so it fails inline rather than
      // throwing from the click handler.
      const submitWorkLog = (event) => {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (workLogBusy) return;
        const text = workLogDraft.trim().slice(0, WORKLOG_TEXT_MAX);
        if (text === '') return;
        setWorkLogError('');
        setWorkLogOpen(true);
        let pending;
        try {
          pending = onAppendWorkLog(task.id, text);
        } catch (error) {
          pending = Promise.resolve({ ok: false, message: t('workLogFailed') });
        }
        Promise.resolve(pending).then((result) => {
          if (!mountedRef.current) return;
          if (result && result.ok === true) {
            setWorkLogError('');
            setWorkLogDraft('');
          } else if (result && (result.aborted === true || result.busy === true)) {
            // The page unmounted, aborted the request or another append is
            // still running; keep the draft and the last state untouched.
          } else {
            setWorkLogError((result && typeof result.message === 'string' && result.message !== '')
              ? result.message
              : t('workLogFailed'));
          }
        }, () => {
          if (!mountedRef.current) return;
          setWorkLogError(t('workLogFailed'));
        });
      };
      // P3.3: one click is one readiness request. The board joins a request
      // already in flight for this task, and this row never lets an RPC
      // rejection escape a click handler.
      const checkMerge = () => {
        if (mergeBusyRef.current) return;
        mergeBusyRef.current = true;
        setMergeChecking(true);
        setMergeError(false);
        setMergeOpen(true);
        let pending;
        try {
          pending = onMergeReadiness(task.id);
        } catch (error) {
          pending = Promise.resolve({ ok: false, errorKey: 'mergeCheckFailed' });
        }
        Promise.resolve(pending).then((result) => {
          mergeBusyRef.current = false;
          if (!mountedRef.current) return;
          setMergeChecking(false);
          if (result && result.ok === true) {
            setMergeReadiness(result.readiness);
            setMergeError(false);
          } else if (result && result.aborted === true) {
            // The page aborted its in-flight work on unmount; keep the last
            // known state rather than painting a false failure.
          } else {
            setMergeReadiness(null);
            setMergeError(true);
          }
        }, () => {
          mergeBusyRef.current = false;
          if (!mountedRef.current) return;
          setMergeChecking(false);
          setMergeReadiness(null);
          setMergeError(true);
        });
      };
      const openDodFromGate = () => {
        setGateReason(null);
        setDodOpen(true);
      };
      // P1.1: the checklist is a replacement list; every edit sends all items.
      const saveDodList = (items) => {
        try {
          const pending = onSaveDod(task, items);
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        } catch (error) {
          // The page-level mutation reports its own failure.
        }
      };
      const flipDod = (item) => {
        saveDodList(dod.items.map((entry) => ({
          id: entry.id,
          text: entry.text,
          done: entry === item ? !entry.done : entry.done,
        })));
      };
      const removeDod = (item) => {
        saveDodList(dod.items
          .filter((entry) => entry !== item)
          .map((entry) => ({ id: entry.id, text: entry.text, done: entry.done })));
      };
      const addDod = () => {
        const text = dodDraft.trim();
        if (text === '' || dod.total >= DOD_MAX) return;
        saveDodList(dod.items
          .map((entry) => ({ id: entry.id, text: entry.text, done: entry.done }))
          .concat([{ text, done: false }]));
        setDodDraft('');
      };
      const overrideTitle = done && task.doneOverride ? t('doneOverride') : undefined;

      const meta = [
        h('span', { key: 'project', className: 'tb-row-project' }, task.projectTitle || t('unknownProject')),
        // P3.1: the lane chip cycles through the mesh lanes; the host stores a
        // user pick as laneSource:'user', shown with a dot and its own title.
        h('button', {
          key: 'lane',
          type: 'button',
          className: 'tb-lane-chip',
          'data-lane': lane,
          'data-source': laneByUser ? 'user' : 'auto',
          'aria-label': (laneByUser ? t('laneUserHint') : t('laneHint')) + ' — ' + laneLabel,
          title: laneByUser ? t('laneUserHint') : t('laneHint'),
          disabled: laneBusy,
          onClick: () => onCycleLane(task),
        }, [
          laneSaving ? h(Spinner, { key: 'spinner' }) : null,
          laneByUser ? h('span', { key: 'user', className: 'tb-lane-user-dot', 'aria-hidden': 'true' }) : null,
          h('span', { key: 'label' }, laneLabel),
        ]),
        h('button', {
          key: 'workflow',
          type: 'button',
          className: 'tb-workflow-chip',
          'data-workflow': workflow,
          'aria-label': t('workflowLabel') + ' · ' + workflowLabel,
          title: t('workflowHint'),
          disabled: workflowBusy,
          onClick: () => onCycleWorkflow(task),
        }, [
          workflowSaving ? h(Spinner, { key: 'spinner' }) : null,
          h('span', { key: 'label' }, workflowLabel),
        ]),
      ];
      if (modelSelection !== null) {
        const effortLabel = modelSelection.reasoningEffort === ''
          ? ''
          : ' · ' + modelSelection.reasoningEffort;
        meta.push(h('span', {
          key: 'model',
          className: 'tb-model-chip',
          title: t('modelLine', { model: modelSelection.provider + '/' + modelSelection.model }) + effortLabel,
        }, modelSelection.model + effortLabel));
      }
      if (attachments.length > 0) {
        meta.push(h('span', {
          key: 'attachments',
          className: 'tb-files-chip',
          title: attachmentTitle === ''
            ? t('attachChip', { n: attachments.length })
            : t('attachChip', { n: attachments.length }) + ' · ' + attachmentTitle,
        }, t('attachChip', { n: attachments.length })));
      }
      // P5: the context chip is always present so the panel is discoverable
      // before any text exists; a dashed chip marks the empty state.
      meta.push(h('button', {
        key: 'context',
        type: 'button',
        className: 'tb-context-btn',
        'data-empty': description === '' ? 'true' : undefined,
        'aria-expanded': contextOpen,
        'aria-controls': contextId,
        'aria-label': t('taskContextHint'),
        title: t('taskContextHint'),
        onClick: toggleContext,
      }, [
        description !== '' ? h('span', { key: 'dot', className: 'tb-context-dot', 'aria-hidden': 'true' }) : null,
        h('span', { key: 'label' }, t('taskContext')),
        contextLoading ? h(Spinner, { key: 'spinner' }) : null,
      ]));
      // P6: the work-log chip is always present, like the context chip. A dot
      // marks recorded entries; the spinner shows the append in flight.
      meta.push(h('button', {
        key: 'worklog',
        type: 'button',
        className: 'tb-worklog-btn',
        'data-empty': workLogEntries.length === 0 ? 'true' : undefined,
        'aria-expanded': workLogOpen,
        'aria-controls': workLogId,
        'aria-label': t('workLogHint'),
        title: t('workLogHint'),
        onClick: () => setWorkLogOpen((open) => !open),
      }, [
        workLogEntries.length > 0 ? h('span', { key: 'dot', className: 'tb-worklog-dot', 'aria-hidden': 'true' }) : null,
        h('span', { key: 'label' }, t('workLog')),
        workLogSaving ? h(Spinner, { key: 'spinner' }) : null,
      ]));
      // P4.2a: the group chip is a toggle on every row, so an existing todo
      // card can join a group before it has a Merge panel.
      meta.push(h('button', {
        key: 'merge-group',
        type: 'button',
        className: 'tb-merge-group-chip',
        'data-empty': mergeGroupName === '' ? 'true' : undefined,
        title: t('mergeGroupHint'),
        'aria-expanded': groupOpen,
        'aria-controls': groupPanelId,
        onClick: () => setGroupOpen((open) => !open),
      }, mergeGroupName === '' ? t('mergeGroupAdd') : t('mergeGroupChip', { name: mergeGroupName })));
      // P4.1: the isolation chip is read-only context. A worktree opens its
      // panel; a shared checkout is a muted, non-interactive explanation.
      if (isolation !== null && isolation.mode === 'worktree') {
        meta.push(h('button', {
          key: 'worktree',
          type: 'button',
          className: 'tb-worktree-chip',
          'data-isolation': 'worktree',
          'aria-expanded': worktreeOpen,
          'aria-controls': worktreeId,
          'aria-label': worktreeTitle,
          title: worktreeTitle,
          onClick: () => setWorktreeOpen(!worktreeOpen),
        }, [
          h('span', { key: 'dot', className: 'tb-worktree-dot', 'aria-hidden': 'true' }),
          h('span', { key: 'label' }, t('worktreeChip')),
        ]));
      } else if (isolation !== null) {
        meta.push(h('span', {
          key: 'worktree-shared',
          className: 'tb-worktree-chip tb-worktree-chip-shared',
          'data-isolation': 'workspace',
          title: t('workspaceIsolationHint'),
        }, t('workspaceIsolation')));
      }
      // P3.1: a recorded verdict opens its note; without one, the gate adds a
      // muted, non-clickable chip so the row explains why done is blocked.
      if (hasVerdict) {
        meta.push(h('button', {
          key: 'verdict',
          type: 'button',
          className: 'tb-verdict-chip',
          'data-result': verdict.result,
          'aria-expanded': verdictOpen,
          'aria-controls': verdictId,
          'aria-label': verdictLabel,
          title: verdictLabel,
          onClick: () => setVerdictOpen(!verdictOpen),
        }, [
          h('span', { key: 'dot', className: 'tb-verdict-dot', 'aria-hidden': 'true' }),
          h('span', { key: 'label' }, verdictLabel),
        ]));
      } else if (verdictGate) {
        meta.push(h('span', {
          key: 'verdict-missing',
          className: 'tb-verdict-chip tb-verdict-chip-missing',
          'data-result': 'missing',
          title: t('verdictMissing'),
        }, t('verdictMissing')));
      }
      // P3.2: the guard chip opens the checks; without a guard the gate adds
      // a muted, non-clickable chip so the row explains why done is blocked.
      if (hasGuard) {
        meta.push(h('button', {
          key: 'guard',
          type: 'button',
          className: 'tb-guard-chip',
          'data-result': guard.result,
          'aria-expanded': guardOpen,
          'aria-controls': guardId,
          'aria-label': guardLabel,
          title: guardLabel,
          onClick: () => setGuardOpen(!guardOpen),
        }, [
          h('span', { key: 'dot', className: 'tb-guard-dot', 'aria-hidden': 'true' }),
          h('span', { key: 'label' }, guardLabel),
        ]));
      } else if (guardGate) {
        meta.push(h('span', {
          key: 'guard-missing',
          className: 'tb-guard-chip tb-guard-chip-missing',
          'data-result': 'missing',
          title: t('guardMissing'),
        }, t('guardMissing')));
      }
      // P3.3: readiness is shown for a done task in a GitHub-capable project
      // only; clicking checks and opens the panel, and nothing here mutates.
      if (done && githubAvailable) {
        meta.push(h('button', {
          key: 'merge',
          type: 'button',
          className: 'tb-merge-chip',
          'data-state': mergeChipState,
          'aria-expanded': mergeOpen,
          'aria-controls': mergeId,
          'aria-label': mergeLabel,
          title: mergeError ? t('mergeCheckFailed') : t('mergeCheck'),
          disabled: mergeChecking,
          onClick: checkMerge,
        }, [
          mergeChecking
            ? h(Spinner, { key: 'spinner' })
            : h('span', { key: 'dot', className: 'tb-merge-dot', 'aria-hidden': 'true' }),
          h('span', { key: 'label' }, mergeLabel),
        ]));
      }
      if (sessionId !== null) {
        meta.push(h(SessionStatusChip, { key: 'session', t, session }));
      }
      if (test) {
        meta.push(h('span', {
          key: 'test',
          className: 'tb-test',
          'data-result': test.result,
          title: test.title,
        }, test.text));
      }
      if (pr) {
        meta.push(h(PrChip, { key: 'pr', t, pr }));
      }
      meta.push(h(IssueChip, {
        key: 'issue',
        t,
        task,
        githubAvailable,
        syncing,
        onSync: onSyncIssue,
      }));
      // P1.1: the chip is the collapsed checklist; clicking it folds the
      // checklist out under the row without leaving the board.
      if (dod.total > 0) {
        meta.push(h('button', {
          key: 'dod',
          type: 'button',
          className: dodComplete ? 'tb-dod-chip tb-dod-chip-complete' : 'tb-dod-chip',
          'data-complete': dodComplete ? 'true' : undefined,
          'aria-expanded': dodOpen,
          'aria-controls': dodId,
          'aria-label': t('dodChip', { done: dod.done, total: dod.total }),
          title: t('dodTitle') + ' · ' + t('hintOpenDod'),
          onClick: () => setDodOpen(!dodOpen),
        }, t('dodChip', { done: dod.done, total: dod.total })));
      }
      // Plan gate: one small chip for the approved plan and one for the
      // linked session's goal; both sit beside the DoD and test chips.
      if (hasPlan) {
        meta.push(h('span', {
          key: 'plan',
          className: planApproved ? 'tb-plan-chip tb-plan-chip-approved' : 'tb-plan-chip',
          'data-approved': planApproved ? 'true' : undefined,
          'aria-label': planApproved ? t('planApproved') : t('plan'),
          title: planApproved ? t('planApprovedHint') : t('planHint'),
        }, planApproved ? t('planApprovedChip') : t('planChip')));
      }
      if (goal !== null) {
        meta.push(h('span', {
          key: 'goal',
          className: 'tb-goal-chip',
          'data-phase': goal.phase,
          'data-activation': goal.activation,
          'aria-label': goalLabel,
          title: goalLabel,
        }, goalLabel));
      }
      // P2.12: the summary chip only exists on a done row whose host summary
      // survived normalization; clicking it folds the note out under the row.
      if (summary !== null) {
        meta.push(h('button', {
          key: 'summary',
          type: 'button',
          className: 'tb-summary-chip',
          'aria-expanded': summaryOpen,
          'aria-controls': summaryId,
          'aria-label': t('summaryChip'),
          title: t('summaryChip'),
          onClick: () => setSummaryOpen(!summaryOpen),
        }, t('summaryChip')));
      }
      // P2.13: a done task finished before P2.12 has no summary at all, so the
      // row offers a compact on-demand control; it disappears once one exists.
      if (done && summary === null) {
        meta.push(h('button', {
          key: 'summary-generate',
          type: 'button',
          className: 'tb-btn tb-btn-ghost tb-btn-sm tb-summary-generate',
          'aria-label': t('generateSummaryHint'),
          title: t('generateSummaryHint'),
          disabled: summaryBusy,
          onClick: generateSummaryFromRow,
        }, [
          summaryGenerating ? h(Spinner, { key: 'spinner' }) : null,
          h('span', { key: 'label' }, t('generateSummary')),
        ]));
      }
      // P1.2: the date input is always in the meta line; the chip only exists
      // while a due date is set and turns error-coloured when overdue.
      meta.push(h('span', { key: 'due', className: 'tb-due-wrap' }, [
        h('input', {
          key: 'input',
          type: 'date',
          className: 'tb-date-input',
          value: dueAt || '',
          'aria-label': t('dueDate'),
          title: t('dueDate'),
          onChange: (event) => {
            const value = event.target.value;
            try {
              const pending = onDueChange(task.id, value);
              if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (error) {
              // A date change must never throw.
            }
          },
        }),
        dueAt !== null ? h('span', {
          key: 'chip',
          className: dueOverdue ? 'tb-due tb-due-overdue' : 'tb-due',
          'data-overdue': dueOverdue ? 'true' : undefined,
          title: dueOverdue ? t('dueOverdue') : t('dueChip', { date: dueAt }),
        }, t('dueChip', { date: dueAt })) : null,
      ]));

      const chatControl = sessionId === null
        ? h('button', {
          key: 'chat',
          type: 'button',
          className: 'tb-btn tb-btn-ghost tb-btn-sm',
          'aria-label': t('startChat'),
          title: t('startChat'),
          disabled: startingChat !== null,
          onClick: () => onStartChat(task),
        }, [
          starting ? h(Spinner, { key: 'spinner' }) : h(IconChat, { key: 'icon', size: 13 }),
          h('span', { key: 'label' }, t('startChat')),
        ])
        : h('button', {
          key: 'chat',
          type: 'button',
          className: 'tb-btn tb-btn-ghost tb-btn-sm',
          'aria-label': t('openChat'),
          title: t('openChat'),
          onClick: () => onOpenChat(sessionId),
        }, [
          h(IconChat, { key: 'icon', size: 13 }),
          h('span', { key: 'label' }, t('openChat')),
        ]);

      return h('li', {
        className: done ? 'tb-row tb-row-done' : 'tb-row',
        title: overrideTitle,
      }, [
        h('input', {
          key: 'check',
          type: 'checkbox',
          className: 'tb-check',
          checked: done,
          'aria-label': done ? t('reopen') : t('markDone'),
          title: t('hintDone'),
          onChange: handleToggleDone,
        }),
        done ? null : h('button', {
          key: 'doing',
          type: 'button',
          className: 'tb-play',
          'aria-label': t('markDoing'),
          'aria-pressed': doing,
          title: t('hintDoing'),
          onClick: () => onToggleDoing(task),
        }, doing ? h(IconPause, { size: 12 }) : h(IconPlay, { size: 12 })),
        h('div', { key: 'main', className: 'tb-row-main' }, [
          editing
            ? h('input', {
              key: 'editor',
              className: 'tb-input tb-inline-input',
              type: 'text',
              maxLength: 500,
              value: draft,
              autoFocus: true,
              'aria-label': t('edit'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: handleKeyDown,
              onBlur: commit,
            })
            : h('button', {
              key: 'title',
              type: 'button',
              className: 'tb-row-title-btn',
              title: t('edit'),
              onClick: startEditing,
            }, task.title),
          h('div', { key: 'meta', className: 'tb-row-meta' }, meta),
        ]),
        h('div', { key: 'tools', className: 'tb-row-tools' }, [
          chatControl,
          // P2.11: icon-only so the row keeps its width; the picker is page-level.
          h('button', {
            key: 'continue',
            type: 'button',
            className: 'tb-btn tb-btn-ghost tb-btn-sm tb-continue-btn',
            'aria-label': t('continueHint'),
            title: t('continueHint'),
            disabled: startingChat !== null,
            onClick: () => onContinueChat(task),
          }, [
            h(IconContinue, { key: 'icon', size: 13 }),
            h('span', { key: 'label' }, t('continueChat')),
          ]),
          h('button', {
            key: 'test-pass',
            type: 'button',
            className: 'tb-icon-btn tb-test-btn tb-test-btn-pass',
            'aria-label': t('testPass'),
            title: t('hintTestPass'),
            disabled: testBusy,
            onClick: () => onRecordTest(task.id, 'pass'),
          }, recording ? h(Spinner) : h(IconCheck, { size: 13 })),
          h('button', {
            key: 'test-fail',
            type: 'button',
            className: 'tb-icon-btn tb-test-btn tb-test-btn-fail',
            'aria-label': t('testFail'),
            title: t('hintTestFail'),
            disabled: testBusy,
            onClick: () => onRecordTest(task.id, 'fail'),
          }, recording ? h(Spinner) : h(IconCross, { size: 13 })),
          h('button', {
            key: 'test-visual',
            type: 'button',
            className: 'tb-icon-btn tb-test-btn tb-test-btn-visual',
            'aria-label': t('testVisual'),
            title: t('hintTestVisual'),
            disabled: testBusy,
            onClick: () => onRecordTest(task.id, 'pass', 'visual'),
          }, recording ? h(Spinner) : h(IconEye, { size: 13 })),
          h('button', {
            key: 'priority',
            type: 'button',
            className: 'tb-priority',
            'data-priority': priority,
            'aria-label': t('priorityAction') + ' · ' + priorityLabel,
            title: t('priorityAction'),
            onClick: () => onCyclePriority(task),
          }, priorityLabel),
          h('button', {
            key: 'edit',
            type: 'button',
            className: 'tb-icon-btn',
            'aria-label': t('edit'),
            title: t('edit'),
            onClick: startEditing,
          }, h(IconPencil, { size: 13 })),
          h('button', {
            key: 'delete',
            type: 'button',
            className: 'tb-icon-btn tb-danger',
            'aria-label': t('delete'),
            title: t('delete'),
            onClick: () => onDelete(task.id),
          }, h(IconTrash, { size: 13 })),
        ]),
        gateOpen && !done ? h('div', { key: 'gate', className: 'tb-gate', role: 'alert' }, [
          h('span', { key: 'text', className: 'tb-gate-text' }, (
            gateReason === 'dod' ? t('dodIncomplete') : t('verificationRequired')
          )),
          gateReason === 'dod'
            ? h('button', {
              key: 'open-dod',
              type: 'button',
              className: 'tb-btn tb-btn-sm',
              title: t('hintOpenDod'),
              disabled: dodBusy,
              onClick: openDodFromGate,
            }, t('openDod'))
            : h('button', {
              key: 'record',
              type: 'button',
              className: 'tb-btn tb-btn-sm tb-btn-primary',
              title: t('hintGatePass'),
              disabled: testBusy,
              onClick: recordPassFromGate,
            }, t('recordPass')),
          h('button', {
            key: 'force',
            type: 'button',
            className: 'tb-btn tb-btn-sm',
            title: t('hintGateForce'),
            disabled: testBusy,
            onClick: markDoneAnywayFromGate,
          }, t('markDoneAnyway')),
        ]) : null,
        dodOpen ? h('div', {
          key: 'dod-panel',
          id: dodId,
          className: 'tb-dod',
          role: 'group',
          'aria-label': t('dodTitle'),
        }, [
          h('div', { key: 'head', className: 'tb-dod-head' }, [
            h('span', { key: 'title', className: 'tb-dod-heading' }, t('dodTitle')),
            h('button', {
              key: 'close',
              type: 'button',
              className: 'tb-icon-btn',
              'aria-label': t('close'),
              title: t('close'),
              onClick: () => setDodOpen(false),
            }, h(IconCross, { size: 11 })),
          ]),
          h('ul', { key: 'list', className: 'tb-dod-list' }, dod.items.map((item, index) => (
            h('li', { key: item.id || ('new-' + String(index)), className: 'tb-dod-item' }, [
              h('input', {
                key: 'check',
                type: 'checkbox',
                className: 'tb-dod-check',
                checked: item.done,
                disabled: dodBusy,
                'aria-label': item.text,
                onChange: () => flipDod(item),
              }),
              h('span', {
                key: 'text',
                className: item.done ? 'tb-dod-text tb-dod-text-done' : 'tb-dod-text',
              }, item.text),
              h('button', {
                key: 'remove',
                type: 'button',
                className: 'tb-icon-btn tb-dod-remove',
                'aria-label': t('dodRemove') + ' · ' + item.text,
                title: t('dodRemove'),
                disabled: dodBusy,
                onClick: () => removeDod(item),
              }, h(IconCross, { size: 11 })),
            ])
          ))),
          h('form', {
            key: 'add',
            className: 'tb-dod-add',
            onSubmit: (event) => {
              event.preventDefault();
              addDod();
            },
          }, [
            h('input', {
              key: 'input',
              type: 'text',
              className: 'tb-input tb-dod-input',
              maxLength: 200,
              value: dodDraft,
              placeholder: t('dodPlaceholder'),
              'aria-label': t('dodPlaceholder'),
              disabled: dodBusy || dod.total >= DOD_MAX,
              onChange: (event) => setDodDraft(event.target.value),
            }),
            h('button', {
              key: 'button',
              type: 'submit',
              className: 'tb-btn tb-btn-sm',
              'aria-label': t('dodAdd'),
              title: t('dodAdd'),
              disabled: dodBusy || dod.total >= DOD_MAX || dodDraft.trim() === '',
            }, dodSaving ? h(Spinner) : t('dodAdd')),
          ]),
        ]) : null,
        summaryOpen && summary !== null ? h(SummaryPanel, {
          key: 'summary-panel',
          id: summaryId,
          t,
          summary,
        }) : null,
        verdictOpen && verdict !== null ? h(VerdictPanel, {
          key: 'verdict-panel',
          id: verdictId,
          t,
          verdict,
          localeId,
        }) : null,
        guardOpen && guard !== null ? h(GuardPanel, {
          key: 'guard-panel',
          id: guardId,
          t,
          guard,
          localeId,
        }) : null,
        mergeOpen ? h(MergePanel, {
          key: 'merge-panel',
          id: mergeId,
          t,
          taskId: task.id,
          groupName: mergeGroupName,
          readiness: mergeReadiness,
          error: mergeError,
          checking: mergeChecking,
          onSetMergeGroup,
        }) : null,
        groupOpen ? h('div', {
          key: 'merge-group-panel',
          id: groupPanelId,
          className: 'tb-merge-group-panel',
          role: 'group',
          'aria-label': t('mergeGroup'),
        }, h(MergeGroupEditor, { t, taskId: task.id, group: mergeGroupName, onSetMergeGroup })) : null,
        // P5: the Russian context panel. Its loading, error and empty states
        // live here, so the row keeps working while a model call runs.
        contextOpen ? h('div', {
          key: 'task-context',
          id: contextId,
          className: 'tb-task-context',
          role: 'group',
          'aria-label': t('taskContext'),
        }, [
          h('div', { key: 'head', className: 'tb-task-context-head' }, [
            h('span', { key: 'title', className: 'tb-task-context-heading' }, t('taskContext')),
            h('button', {
              key: 'close',
              type: 'button',
              className: 'tb-icon-btn tb-task-context-close',
              'aria-label': t('close'),
              title: t('close'),
              onClick: closeContext,
            }, h(IconCross, { size: 11 })),
          ]),
          contextLoading ? h('div', {
            key: 'loading',
            className: 'tb-task-context-state',
            role: 'status',
            'aria-busy': 'true',
          }, [
            h(Spinner, { key: 'spinner' }),
            h('span', { key: 'text' }, t('taskContextLoading')),
          ]) : null,
          contextError !== '' ? h('div', { key: 'error', className: 'tb-task-context-error', role: 'alert' }, [
            h('span', { key: 'text', className: 'tb-task-context-error-text' }, contextError),
            h('button', {
              key: 'retry',
              type: 'button',
              className: 'tb-btn tb-btn-sm',
              disabled: contextBusy,
              onClick: () => generateContext(description !== ''),
            }, t('retry')),
          ]) : null,
          description !== '' ? h('p', {
            key: 'text',
            className: 'tb-task-context-text',
          }, description) : null,
          description !== '' ? h('span', {
            key: 'note',
            className: 'tb-task-context-note',
          }, t('taskContextAiNote')) : null,
          description === '' && !contextLoading ? h('p', {
            key: 'empty',
            className: 'tb-task-context-empty',
          }, t('taskContextEmpty')) : null,
          // CLIENT-DESCRIPTION-EDITOR: the manual editor shares the same
          // description field the AI writes; a Refresh overwrites it only when
          // the user clicks that button explicitly.
          detailsOpen ? h(DetailsEditor, {
            key: 'details-editor',
            t,
            taskId: task.id,
            description,
            onSaveDetails,
            onClose: () => setDetailsOpen(false),
          }) : null,
          planOpen ? h(PlanEditor, {
            key: 'plan-editor',
            t,
            taskId: task.id,
            plan: plan === null ? '' : plan,
            approved: planApproved,
            onSavePlan,
            onClose: () => setPlanOpen(false),
          }) : null,
          h('div', { key: 'actions', className: 'tb-task-context-actions' }, (
            [
              detailsOpen ? null : h('button', {
                key: 'edit-details',
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-details-edit',
                title: t('detailsPlaceholder'),
                onClick: () => setDetailsOpen(true),
              }, t('detailsEdit')),
              planOpen ? null : h('button', {
                key: 'edit-plan',
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-details-edit',
                title: t('planHint'),
                onClick: () => setPlanOpen(true),
              }, t('plan')),
              hasPlan && !planApproved ? h('button', {
                key: 'approve-plan',
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-btn-primary',
                title: t('planApproveHint'),
                disabled: planTaskBusy,
                onClick: startApprovePlan,
              }, t('planApprove')) : null,
              h('button', {
                key: 'plan-task',
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-plan-task',
                title: t('planHint'),
                'aria-busy': planTaskRunning ? 'true' : undefined,
                disabled: planTaskBusy,
                onClick: startPlanTask,
              }, [
                planTaskRunning ? h(Spinner, { key: 'spinner' }) : null,
                h('span', { key: 'label' }, planTaskRunning
                  ? t('planTaskBusy')
                  : (hasPlan ? t('replan') : t('planTask'))),
              ]),
            ].concat(description === ''
              ? [h('button', {
                key: 'explain',
                type: 'button',
                className: 'tb-btn tb-btn-sm tb-btn-primary',
                disabled: contextBusy,
                onClick: () => generateContext(false),
              }, [
                contextLoading ? h(Spinner, { key: 'spinner' }) : null,
                h('span', { key: 'label' }, t('taskExplainRu')),
              ])]
              : [h('button', {
                key: 'refresh',
                type: 'button',
                className: 'tb-btn tb-btn-sm',
                disabled: contextBusy,
                onClick: () => generateContext(true),
              }, [
                contextLoading ? h(Spinner, { key: 'spinner' }) : null,
                h('span', { key: 'label' }, t('taskRefreshContext')),
              ])])
          )),
          planTaskError !== '' ? h('div', {
            key: 'plan-task-error',
            className: 'tb-details-error',
            role: 'alert',
          }, planTaskError) : null,
        ]) : null,
        // P6: the work-log panel. Entries read newest first; the list is the
        // only scrolling part, so the input and its error stay visible. A
        // successful append keeps the panel open on the new entry.
        workLogOpen ? h('div', {
          key: 'worklog-panel',
          id: workLogId,
          className: 'tb-worklog',
          role: 'group',
          'aria-label': t('workLog'),
        }, [
          h('div', { key: 'head', className: 'tb-worklog-head' }, [
            h('span', { key: 'title', className: 'tb-worklog-heading' }, t('workLog')),
            h('span', { key: 'count', className: 'tb-worklog-count' }, String(workLogEntries.length)),
            h('button', {
              key: 'close',
              type: 'button',
              className: 'tb-icon-btn tb-worklog-close',
              'aria-label': t('close'),
              title: t('close'),
              onClick: () => setWorkLogOpen(false),
            }, h(IconCross, { size: 11 })),
          ]),
          workLogEntries.length > 0 ? h('ol', {
            key: 'entries',
            className: 'tb-worklog-list',
            'aria-label': t('workLog'),
          }, workLogEntries.map((entry, index) => h('li', {
            key: 'entry-' + String(index),
            className: 'tb-worklog-entry',
          }, [
            h('div', { key: 'meta', className: 'tb-worklog-entry-meta' }, [
              entry.at !== '' ? h('span', {
                key: 'time',
                className: 'tb-worklog-time',
                title: entry.at,
              }, relativeTime(entry.at, localeId) || entry.at) : null,
              entry.by !== '' ? h('span', {
                key: 'by',
                className: 'tb-worklog-by',
              }, t('workLogBy', { name: entry.by })) : null,
            ]),
            h('p', { key: 'text', className: 'tb-worklog-text' }, entry.text),
          ]))) : h('p', {
            key: 'empty',
            className: 'tb-worklog-empty',
          }, t('workLogEmpty')),
          workLogError !== '' ? h('div', {
            key: 'error',
            className: 'tb-worklog-error',
            role: 'alert',
          }, [
            h('span', { key: 'text', className: 'tb-worklog-error-text' }, workLogError),
            h('button', {
              key: 'retry',
              type: 'button',
              className: 'tb-btn tb-btn-sm',
              disabled: workLogBusy || workLogDraft.trim() === '',
              onClick: () => submitWorkLog(),
            }, t('retry')),
          ]) : null,
          h('form', {
            key: 'add',
            className: 'tb-worklog-add',
            onSubmit: submitWorkLog,
          }, [
            h('input', {
              key: 'input',
              type: 'text',
              className: 'tb-input tb-worklog-input',
              maxLength: WORKLOG_TEXT_MAX,
              value: workLogDraft,
              placeholder: t('workLogPlaceholder'),
              'aria-label': t('workLogPlaceholder'),
              title: t('workLogCharLimit', { n: WORKLOG_TEXT_MAX }),
              disabled: workLogBusy,
              onChange: (event) => setWorkLogDraft(event.target.value),
            }),
            h('button', {
              key: 'submit',
              type: 'submit',
              className: 'tb-btn tb-btn-sm tb-btn-primary tb-worklog-submit',
              'aria-label': workLogSaving ? t('workLogSaving') : t('workLogAdd'),
              title: t('workLogCharLimit', { n: WORKLOG_TEXT_MAX }),
              disabled: workLogBusy || workLogDraft.trim() === '',
            }, [
              workLogSaving ? h(Spinner, { key: 'spinner' }) : null,
              h('span', { key: 'label' }, workLogSaving ? t('workLogSaving') : t('workLogAdd')),
            ]),
          ]),
          h('span', {
            key: 'limit',
            className: 'tb-worklog-limit',
          }, t('workLogCharLimit', { n: WORKLOG_TEXT_MAX })),
        ]) : null,
        // P4.1: the panel is read-only on purpose — a later unit owns the
        // explicit "remove worktree" action, because deleting one can lose work.
        worktreeOpen && isolation !== null && isolation.mode === 'worktree' ? h('div', {
          key: 'worktree-panel',
          id: worktreeId,
          className: 'tb-worktree-panel',
          role: 'group',
          'aria-label': t('worktreeChip'),
        }, [
          h('div', { key: 'head', className: 'tb-worktree-panel-head' }, [
            h('span', { key: 'dot', className: 'tb-worktree-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'title', className: 'tb-worktree-panel-title' }, t('worktreeChip')),
          ]),
          h('p', { key: 'meta', className: 'tb-worktree-meta' }, worktreeTitle),
          h('p', { key: 'hint', className: 'tb-worktree-hint' }, t('worktreeHint')),
        ]) : null,
      ]);
    }

    // P3.1: the verifier record under the row. Every part is optional except
    // the result itself; relative time reads the locale's own words.
    function VerdictPanel(props) {
      const { t, id, verdict, localeId } = props;
      const resultLabel = t(VERDICT_RESULT_KEYS[verdict.result]);
      const time = verdict.at !== '' ? relativeTime(verdict.at, localeId) : '';
      const meta = [];
      if (verdict.sha !== '') {
        meta.push(h('span', {
          key: 'sha',
          className: 'tb-verdict-sha',
          title: t('verdictSha', { sha: verdict.sha }),
        }, t('verdictSha', { sha: verdict.sha })));
      }
      if (verdict.by !== '') {
        meta.push(h('span', {
          key: 'by',
          className: 'tb-verdict-by',
        }, t('verdictBy', { name: verdict.by })));
      }
      return h('div', {
        id,
        className: 'tb-verdict-panel',
        role: 'group',
        'aria-label': resultLabel,
      }, [
        h('div', { key: 'head', className: 'tb-verdict-panel-head' }, [
          h('span', { key: 'result', className: 'tb-verdict-result', 'data-result': verdict.result }, resultLabel),
          time !== '' ? h('span', { key: 'time', className: 'tb-verdict-time', title: verdict.at }, time) : null,
        ]),
        verdict.note !== '' ? h('div', { key: 'note', className: 'tb-verdict-section' }, [
          h('span', { key: 'label', className: 'tb-verdict-label' }, t('verdictNote')),
          h('p', { key: 'text', className: 'tb-verdict-note' }, verdict.note),
        ]) : null,
        meta.length > 0 ? h('div', { key: 'meta', className: 'tb-verdict-meta' }, meta) : null,
      ]);
    }

    // P3.2: the lane guard record under the row. The checks are the evidence
    // the task chat ran; result, note, author and relative time explain it.
    function GuardPanel(props) {
      const { t, id, guard, localeId } = props;
      const resultLabel = t(GUARD_RESULT_KEYS[guard.result]);
      const time = guard.at !== '' ? relativeTime(guard.at, localeId) : '';
      const checkRows = guard.checks.map((check, index) => {
        const checkLabel = t(GUARD_RESULT_KEYS[check.result]);
        return h('li', {
          key: 'check-' + String(index),
          className: 'tb-guard-check',
          'data-result': check.result,
        }, [
          h('span', { key: 'name', className: 'tb-guard-check-name' }, check.name),
          h('span', {
            key: 'result',
            className: 'tb-guard-check-result',
            'data-result': check.result,
            'aria-label': check.name + ': ' + checkLabel,
          }, checkLabel),
          check.note !== '' ? h('p', { key: 'note', className: 'tb-guard-check-note' }, check.note) : null,
        ]);
      });
      return h('div', {
        id,
        className: 'tb-guard-panel',
        role: 'group',
        'aria-label': resultLabel,
      }, [
        h('div', { key: 'head', className: 'tb-guard-panel-head' }, [
          h('span', { key: 'result', className: 'tb-guard-result', 'data-result': guard.result }, resultLabel),
          time !== '' ? h('span', { key: 'time', className: 'tb-guard-time', title: guard.at }, time) : null,
        ]),
        guard.checks.length > 0 ? h('div', { key: 'checks', className: 'tb-guard-section' }, [
          h('span', { key: 'label', className: 'tb-guard-label' }, t('guardChecks')),
          h('ul', {
            key: 'list',
            className: 'tb-guard-checks',
            'aria-label': t('guardChecks'),
          }, checkRows),
        ]) : null,
        guard.note !== '' ? h('div', { key: 'note', className: 'tb-guard-section' }, [
          h('span', { key: 'label', className: 'tb-guard-label' }, t('verdictNote')),
          h('p', { key: 'text', className: 'tb-guard-note' }, guard.note),
        ]) : null,
        guard.by !== '' ? h('div', { key: 'meta', className: 'tb-guard-meta' }, h('span', {
          key: 'by',
          className: 'tb-guard-by',
        }, t('verdictBy', { name: guard.by }))) : null,
      ]);
    }

    // CLIENT-DESCRIPTION-EDITOR: the context panel's manual half. The AI
    // explanation and this editor write the same description field, so the
    // textarea is prefilled from the snapshot and a save is the only path that
    // replaces it. Failures stay inside the panel and a click never throws.
    function DetailsEditor(props) {
      const { t, taskId, description, onSaveDetails, onClose } = props;
      const [draft, setDraft] = React.useState(description);
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState('');
      const mountedRef = React.useRef(true);
      const savingRef = React.useRef(false);
      const dirtyRef = React.useRef(false);
      const descriptionRef = React.useRef(description);
      React.useEffect(() => () => { mountedRef.current = false; }, []);
      // The snapshot is the truth: adopt a changed description (an AI refresh
      // or another window) only while the user has no unsaved draft, so a
      // failed save keeps the typed text available for a retry.
      React.useEffect(() => {
        if (descriptionRef.current === description) return;
        descriptionRef.current = description;
        if (dirtyRef.current) return;
        setDraft(description);
      }, [description]);
      const submit = (value) => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        setError('');
        const text = typeof value === 'string' ? value : '';
        let pending;
        try {
          pending = onSaveDetails(taskId, text);
        } catch (failure) {
          // A click handler never throws; an unwired page still fails inline.
          pending = Promise.resolve({ ok: false, message: t('detailsFailed') });
        }
        Promise.resolve(pending).then((result) => {
          savingRef.current = false;
          if (!mountedRef.current) return;
          setSaving(false);
          if (result && result.ok === true) {
            dirtyRef.current = false;
            setDraft(normalizeDescription(result.description !== undefined ? result.description : text));
            setError('');
            return;
          }
          if (result && (result.aborted === true || result.busy === true)) return;
          setError((result && typeof result.message === 'string' && result.message !== '')
            ? result.message
            : t('detailsFailed'));
        }, () => {
          savingRef.current = false;
          if (!mountedRef.current) return;
          setSaving(false);
          setError(t('detailsFailed'));
        });
      };
      return h('div', {
        className: 'tb-details-editor',
        role: 'group',
        'aria-label': t('details'),
      }, [
        h('div', { key: 'head', className: 'tb-details-head' }, [
          h('span', { key: 'title', className: 'tb-details-heading' }, t('details')),
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-details-close',
            'aria-label': t('close'),
            title: t('close'),
            onClick: onClose,
          }, h(IconCross, { size: 11 })),
        ]),
        h('textarea', {
          key: 'input',
          className: 'tb-input tb-details-textarea',
          rows: 8,
          maxLength: DESCRIPTION_MAX,
          value: draft,
          placeholder: t('detailsPlaceholder'),
          'aria-label': t('details'),
          title: t('detailsPlaceholder'),
          disabled: saving,
          onChange: (event) => {
            dirtyRef.current = true;
            setDraft(event.target.value);
          },
        }),
        h('div', { key: 'actions', className: 'tb-details-actions' }, [
          h('button', {
            key: 'save',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-btn-primary tb-details-save',
            'aria-label': saving ? t('detailsSaving') : t('detailsSave'),
            title: t('detailsSave'),
            disabled: saving,
            onClick: () => submit(draft),
          }, saving
            ? [h(Spinner, { key: 'spinner' }), h('span', { key: 'label' }, t('detailsSaving'))]
            : t('detailsSave')),
          h('button', {
            key: 'clear',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-details-clear',
            title: t('detailsClear'),
            disabled: saving,
            onClick: () => submit(''),
          }, t('detailsClear')),
        ]),
        error !== '' ? h('div', {
          key: 'error',
          className: 'tb-details-error',
          role: 'alert',
        }, error) : null,
      ]);
    }

    // Plan gate: the approved plan is markdown, so it gets its own editor in
    // the context panel. It deliberately reuses the details editor's styles
    // and pattern: the snapshot is the truth and a save is the only write.
    function PlanEditor(props) {
      const { t, taskId, plan, approved, onSavePlan, onClose } = props;
      const [draft, setDraft] = React.useState(plan);
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState('');
      const mountedRef = React.useRef(true);
      const savingRef = React.useRef(false);
      const dirtyRef = React.useRef(false);
      const planRef = React.useRef(plan);
      React.useEffect(() => () => { mountedRef.current = false; }, []);
      // The snapshot is the truth: adopt a changed plan (a plan-mode chat or
      // another window) only while the user has no unsaved draft, so a failed
      // save keeps the typed text available for a retry.
      React.useEffect(() => {
        if (planRef.current === plan) return;
        planRef.current = plan;
        if (dirtyRef.current) return;
        setDraft(plan);
      }, [plan]);
      const submit = (value) => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        setError('');
        const text = typeof value === 'string' ? value : '';
        let pending;
        try {
          pending = onSavePlan(taskId, text);
        } catch (failure) {
          // A click handler never throws; an unwired page still fails inline.
          pending = Promise.resolve({ ok: false, message: t('planFailed') });
        }
        Promise.resolve(pending).then((result) => {
          savingRef.current = false;
          if (!mountedRef.current) return;
          setSaving(false);
          if (result && result.ok === true) {
            dirtyRef.current = false;
            const saved = normalizePlan(result.plan !== undefined ? result.plan : text);
            setDraft(saved === null ? '' : saved);
            setError('');
            return;
          }
          if (result && (result.aborted === true || result.busy === true)) return;
          setError((result && typeof result.message === 'string' && result.message !== '')
            ? result.message
            : t('planFailed'));
        }, () => {
          savingRef.current = false;
          if (!mountedRef.current) return;
          setSaving(false);
          setError(t('planFailed'));
        });
      };
      return h('div', {
        className: 'tb-details-editor',
        role: 'group',
        'aria-label': t('plan'),
      }, [
        h('div', { key: 'head', className: 'tb-details-head' }, [
          h('span', { key: 'title', className: 'tb-details-heading' }, t('plan')),
          h('span', {
            key: 'state',
            className: approved ? 'tb-plan-state tb-plan-state-approved' : 'tb-plan-state',
          }, approved ? t('planApproved') : t('planPending')),
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-details-close',
            'aria-label': t('close'),
            title: t('close'),
            onClick: onClose,
          }, h(IconCross, { size: 11 })),
        ]),
        h('textarea', {
          key: 'input',
          className: 'tb-input tb-details-textarea',
          rows: 8,
          maxLength: PLAN_MAX,
          value: draft,
          placeholder: t('planEmpty'),
          'aria-label': t('plan'),
          title: t('planHint'),
          disabled: saving,
          onChange: (event) => {
            dirtyRef.current = true;
            setDraft(event.target.value);
          },
        }),
        h('div', { key: 'actions', className: 'tb-details-actions' }, [
          h('button', {
            key: 'save',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-btn-primary tb-details-save',
            'aria-label': saving ? t('planSaving') : t('planSave'),
            title: t('planSave'),
            disabled: saving,
            onClick: () => submit(draft),
          }, saving
            ? [h(Spinner, { key: 'spinner' }), h('span', { key: 'label' }, t('planSaving'))]
            : t('planSave')),
          h('button', {
            key: 'clear',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-details-clear',
            title: t('planClear'),
            disabled: saving,
            onClick: () => submit(''),
          }, t('planClear')),
        ]),
        error !== '' ? h('div', {
          key: 'error',
          className: 'tb-details-error',
          role: 'alert',
        }, error) : null,
      ]);
    }

    // P4.2 edit: the readiness panel stays read-only except for membership.
    // This editor is its own component so the panel never grows a merge action,
    // and every saved value comes back through the host snapshot.
    function MergeGroupEditor(props) {
      const { t, taskId, group, onSetMergeGroup } = props;
      const [draft, setDraft] = React.useState(group);
      const [saving, setSaving] = React.useState(false);
      const mountedRef = React.useRef(true);
      const savingRef = React.useRef(false);
      const dirtyRef = React.useRef(false);
      const groupRef = React.useRef(group);
      React.useEffect(() => () => { mountedRef.current = false; }, []);
      // The snapshot is the truth: adopt a changed group (save, clear or another
      // window) only while the user has no unsaved label, so a failed save keeps
      // the typed text available for a retry.
      React.useEffect(() => {
        if (groupRef.current === group) return;
        groupRef.current = group;
        if (dirtyRef.current) return;
        setDraft(group);
      }, [group]);
      const submit = (value) => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        const saved = normalizeMergeGroup(value);
        let pending;
        try {
          pending = onSetMergeGroup(taskId, value);
        } catch (error) {
          // A click handler never throws; the page banner owns the failure.
          pending = Promise.resolve(false);
        }
        const done = (ok) => {
          savingRef.current = false;
          if (!mountedRef.current) return;
          setSaving(false);
          if (ok) {
            dirtyRef.current = false;
            setDraft(saved);
          }
        };
        Promise.resolve(pending).then((result) => done(result !== false), () => done(false));
      };
      return h('div', {
        className: 'tb-merge-group-editor',
        role: 'group',
        'aria-label': t('mergeGroup'),
      }, [
        h('input', {
          key: 'input',
          className: 'tb-input tb-merge-group-editor-input',
          type: 'text',
          maxLength: MERGE_GROUP_MAX,
          value: draft,
          placeholder: t('mergeGroupPlaceholder'),
          'aria-label': t('mergeGroup'),
          title: t('mergeGroupHint'),
          disabled: saving,
          onChange: (event) => {
            dirtyRef.current = true;
            setDraft(event.target.value);
          },
        }),
        h('button', {
          key: 'save',
          type: 'button',
          className: 'tb-btn tb-btn-sm tb-btn-primary tb-merge-group-save',
          disabled: saving,
          onClick: () => submit(draft),
        }, saving ? [h(Spinner, { key: 'spinner' }), t('mergeGroupSaving')] : t('mergeGroupSave')),
        h('button', {
          key: 'clear',
          type: 'button',
          className: 'tb-btn tb-btn-sm tb-merge-group-clear',
          disabled: saving,
          onClick: () => submit(null),
        }, t('mergeGroupClear')),
      ]);
    }

    // P3.3: the readiness panel is read-only on purpose — it has no merge
    // action, because the host exposes no mutation for this unit.
    function MergePanel(props) {
      const { t, id, taskId, groupName, readiness, error, checking, onSetMergeGroup } = props;
      const editor = h(MergeGroupEditor, {
        key: 'group-editor',
        t,
        taskId,
        group: groupName,
        onSetMergeGroup,
      });
      if (error && readiness === null) {
        return h('div', { id, className: 'tb-merge-panel', role: 'alert' }, [
          h('span', { key: 'text', className: 'tb-merge-error' }, t('mergeCheckFailed')),
          editor,
        ]);
      }
      if (readiness === null) {
        return h('div', {
          id,
          className: 'tb-merge-panel',
          role: 'status',
          'aria-busy': checking ? 'true' : 'false',
        }, [
          checking ? h(Spinner, { key: 'spinner' }) : null,
          h('span', { key: 'text', className: 'tb-merge-state' }, t('mergeCheck')),
          editor,
        ]);
      }
      const state = mergeStateOf(readiness);
      const pr = readiness.pr;
      // P4.2: a group's readiness and order are host-computed and listed here;
      // membership is edited by the separate editor, never merged from the panel.
      const group = readiness.group;
      const groupChip = group === null ? '' : t('mergeGroupChip', { name: group.name });
      const stateLabel = mergeStateLabel(state, t);
      const ariaLabel = groupChip === '' ? stateLabel : stateLabel + ' · ' + groupChip;
      const groupNode = group === null ? null : h('div', {
        key: 'group',
        className: 'tb-merge-group',
        role: 'group',
        'aria-label': t('mergeGroup') + ': ' + group.name,
        'data-ready': group.ready ? 'true' : 'false',
      }, [
        h('div', { key: 'head', className: 'tb-merge-group-head' }, [
          h('span', { key: 'label', className: 'tb-merge-label' }, t('mergeGroup')),
          h('span', { key: 'name', className: 'tb-merge-group-name', title: group.name }, group.name),
          h('span', {
            key: 'state',
            className: 'tb-merge-group-state',
            'data-ready': group.ready ? 'true' : 'false',
          }, group.ready ? t('mergeGroupReady') : t('mergeGroupBlocked')),
        ]),
        group.tasks.length > 0 ? h('ol', {
          key: 'tasks',
          className: 'tb-merge-group-tasks',
          'aria-label': t('mergeGroupTasks'),
        }, group.tasks.map((entry, index) => {
          const statusKey = GROUP_STATUS_KEYS[entry.status];
          const statusLabel = statusKey ? t(statusKey) : entry.status;
          return h('li', {
            key: 'group-task-' + String(index),
            className: 'tb-merge-group-task',
            'data-ready': entry.ready ? 'true' : 'false',
          }, [
            // The <ol> carries the order for assistive tech; the visible number
            // makes "merge the first PR, then the next" readable at a glance.
            h('span', {
              key: 'order',
              className: 'tb-merge-group-order',
              'aria-hidden': 'true',
            }, String(index + 1) + '.'),
            h('span', {
              key: 'marker',
              className: 'tb-merge-group-marker',
              role: 'img',
              'data-ready': entry.ready ? 'true' : 'false',
              title: entry.ready ? t('mergeGroupReady') : t('mergeGroupBlocked'),
              'aria-label': entry.ready ? t('mergeGroupReady') : t('mergeGroupBlocked'),
            }, entry.ready ? '✓' : '✗'),
            h('span', { key: 'title', className: 'tb-merge-group-task-title', title: entry.title }, entry.title),
            statusLabel !== '' ? h('span', {
              key: 'status',
              className: 'tb-merge-group-task-status',
              'data-status': entry.status,
            }, statusLabel) : null,
            entry.reasons.length > 0 ? h('ul', {
              key: 'reasons',
              className: 'tb-merge-group-reasons',
              'aria-label': t('mergeReasons'),
            }, entry.reasons.map((code, reasonIndex) => h('li', {
              key: 'group-reason-' + String(reasonIndex),
              className: 'tb-merge-reason',
            }, mergeReasonText(code, t)))) : null,
          ]);
        })) : null,
      ]);
      const ciLabel = pr !== null && pr.ci !== ''
        ? (CI_LABEL_KEYS[pr.ci] ? t(CI_LABEL_KEYS[pr.ci]) : pr.ci)
        : '';
      const prText = pr !== null && pr.number !== null
        ? t('prChip', { number: pr.number })
        : (pr !== null && pr.title !== '' ? pr.title : t('mergeNoPr'));
      let prNode;
      if (pr === null) {
        prNode = h('span', { key: 'nopr', className: 'tb-merge-nopr' }, t('mergeNoPr'));
      } else if (pr.url !== '') {
        prNode = h('a', {
          key: 'url',
          className: 'tb-merge-pr',
          href: pr.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: pr.title !== '' ? pr.title : prText,
        }, prText);
      } else {
        prNode = h('span', { key: 'number', className: 'tb-merge-pr' }, prText);
      }
      const meta = [];
      if (readiness.routine) {
        meta.push(h('span', { key: 'routine', className: 'tb-merge-routine' }, t('mergeRoutine')));
      }
      meta.push(h('span', { key: 'lane', className: 'tb-merge-meta' }, t(LANE_KEYS[readiness.lane])));
      meta.push(h('span', {
        key: 'workflow',
        className: 'tb-merge-meta',
      }, t(WORKFLOW_KEYS[readiness.workflow])));
      const reasons = readiness.reasons.map((code, index) => h('li', {
        key: 'reason-' + String(index),
        className: 'tb-merge-reason',
      }, mergeReasonText(code, t)));
      return h('div', {
        id,
        className: 'tb-merge-panel',
        role: 'group',
        'aria-label': ariaLabel,
        'data-state': state,
        'data-routine': readiness.routine ? 'true' : 'false',
      }, [
        h('div', { key: 'head', className: 'tb-merge-panel-head' }, [
          h('span', {
            key: 'result',
            className: 'tb-merge-result',
            'data-state': state,
          }, stateLabel),
          h('span', { key: 'meta', className: 'tb-merge-meta-list' }, meta),
        ]),
        groupNode,
        editor,
        h('div', { key: 'pr', className: 'tb-merge-row' }, [
          prNode,
          pr !== null && pr.title !== '' && prText !== pr.title ? h('span', {
            key: 'title',
            className: 'tb-merge-title',
            title: pr.title,
          }, pr.title) : null,
        ]),
        ciLabel !== '' ? h('div', { key: 'ci', className: 'tb-merge-row' }, [
          h('span', { key: 'label', className: 'tb-merge-label' }, t('mergeCi')),
          h('span', { key: 'value', className: 'tb-merge-ci', 'data-ci': pr.ci }, ciLabel),
        ]) : null,
        readiness.reasons.length > 0 ? h('div', { key: 'reasons', className: 'tb-merge-reasons' }, [
          h('span', { key: 'label', className: 'tb-merge-label' }, t('mergeReasons')),
          h('ul', { key: 'list', className: 'tb-merge-reason-list' }, reasons),
        ]) : null,
      ]);
    }

    function SuggestionRow(props) {
      const { t, item, busy, onResolve } = props;
      const resolved = item.status !== 'open';
      return h('li', { className: 'tb-suggestion' }, [
        h('div', { key: 'head', className: 'tb-suggestion-head' }, [
          h('span', { key: 'title', className: 'tb-suggestion-title' }, item.title),
          h('span', { key: 'kind', className: 'tb-kind', 'data-kind': item.kind }, t(KIND_KEYS[item.kind] || 'kindNext')),
          h('span', {
            key: 'priority',
            className: 'tb-priority tb-priority-static',
            'data-priority': item.priority || 'normal',
          }, t(PRIORITY_KEYS[item.priority] || 'priorityNormal')),
        ]),
        item.reason ? h('p', { key: 'reason', className: 'tb-suggestion-reason' }, item.reason) : null,
        h('div', { key: 'foot', className: 'tb-suggestion-foot' }, (
          resolved
            ? h('span', { className: 'tb-suggestion-done' }, (
              item.status === 'accepted' ? t('suggestionAdded') : t('suggestionDismissed')
            ))
            : [
              h('button', {
                key: 'accept',
                type: 'button',
                className: 'tb-btn tb-btn-primary',
                title: t('hintAddSuggestion'),
                disabled: busy,
                onClick: () => onResolve(item.id, 'accept'),
              }, t('suggestionAdd')),
              h('button', {
                key: 'dismiss',
                type: 'button',
                className: 'tb-btn',
                title: t('hintDismissSuggestion'),
                disabled: busy,
                onClick: () => onResolve(item.id, 'dismiss'),
              }, t('suggestionDismiss')),
            ]
        )),
      ]);
    }

    function AnalysisCard(props) {
      const { t, analysis, localeId, resolvingItem, onResolve, onDiscuss, discussBusy } = props;
      const items = analysis.items || EMPTY_LIST;
      const mode = analysis.mode === 'pm' ? 'pm' : analysis.mode === 'release' ? 'release' : 'audit';
      const verdictKey = analysis.verdict === 'ready'
        ? 'verdictReady'
        : analysis.verdict === 'nearly' ? 'verdictNearly' : analysis.verdict === 'not_ready' ? 'verdictNotReady' : '';
      const meta = [analysis.model, relativeTime(analysis.createdAt, localeId)].filter(Boolean).join(' · ');
      // P2.9: the host stores how many parsed suggestions duplicated the board
      // or an earlier analysis. Only a positive integer is a count.
      const filtered = Number.isInteger(analysis.filtered) && analysis.filtered > 0 ? analysis.filtered : 0;
      const filteredText = filtered > 0 ? t('analysisFiltered', { n: filtered }) : '';
      const capacityBlocked = Number.isInteger(analysis.capacityBlocked) && analysis.capacityBlocked > 0 ? analysis.capacityBlocked : 0;
      const capacityLimit = Number.isInteger(analysis.backlogLimit) ? analysis.backlogLimit : 5;
      const capacityText = capacityBlocked > 0 ? t('analysisCapacity', { n: capacityBlocked, limit: capacityLimit }) : '';
      const filteredDone = Number.isInteger(analysis.filteredDone) && analysis.filteredDone > 0 ? analysis.filteredDone : 0;
      const filteredDoneText = filteredDone > 0 ? t('analysisFilteredDone', { n: filteredDone }) : '';
      return h('section', { className: 'tb-audit-card', 'aria-label': t('auditSummary') }, [
        h('div', { key: 'head', className: 'tb-audit-head' }, [
          h('span', { key: 'icon', className: 'tb-heading-icon' }, h(IconSpark, { size: 14 })),
          h('h2', { key: 'title', className: 'tb-audit-title' }, t('auditSummary')),
          h('span', {
            key: 'mode',
            className: 'tb-mode-badge',
            'data-mode': mode,
            title: t('hintAnalysisMode'),
          }, t(mode === 'pm' ? 'analysisPm' : mode === 'release' ? 'analysisRelease' : 'analysisAudit')),
          verdictKey !== '' ? h('span', {
            key: 'verdict',
            className: 'tb-verdict-badge',
            'data-verdict': analysis.verdict,
            title: t('verdictLabel'),
            'aria-label': t('verdictLabel') + ': ' + t(verdictKey),
          }, t(verdictKey)) : null,
          analysis.digest === true ? h('span', {
            key: 'digest',
            className: 'tb-mode-badge tb-digest-badge',
            'data-digest': 'true',
          }, t('digestBadge')) : null,
          meta !== '' ? h('span', { key: 'meta', className: 'tb-audit-meta' }, meta) : null,
        ]),
        filteredText !== '' ? h('p', {
          key: 'filtered',
          className: 'tb-analysis-filtered',
          title: filteredText,
          'aria-label': filteredText,
        }, filteredText) : null,
        filteredDoneText !== '' ? h('p', {
          key: 'filtered-done',
          className: 'tb-analysis-filtered tb-analysis-filtered-done',
          title: filteredDoneText,
          'aria-label': filteredDoneText,
        }, filteredDoneText) : null,
        capacityText !== '' ? h('p', {
          key: 'capacity',
          className: 'tb-analysis-filtered tb-analysis-capacity',
          title: capacityText,
          'aria-label': capacityText,
        }, capacityText) : null,
        analysis.summary ? h('p', { key: 'summary', className: 'tb-audit-summary' }, analysis.summary) : null,
        items.length > 0 ? h('ul', { key: 'items', className: 'tb-suggestions' }, items.map((item) => (
          h(SuggestionRow, {
            key: item.id,
            t,
            item,
            busy: resolvingItem === item.id,
            onResolve,
          })
        ))) : null,
        typeof onDiscuss === 'function' ? h('div', { key: 'discuss', className: 'tb-audit-actions' }, [
          h('button', {
            type: 'button',
            className: 'tb-btn tb-btn-sm',
            disabled: discussBusy === true,
            title: t('discussAnalysisHint'),
            onClick: () => { void onDiscuss(); },
          }, [
            discussBusy === true ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'icon', size: 13 }),
            h('span', { key: 'label' }, t('discussAnalysis')),
          ]),
        ]) : null,
      ]);
    }

    /**
     * Compact AI backlog: all suggestions from all reviews, grouped by what the
     * task reconciliation says (Ideas / On board / Archive). One section on the
     * Tasks page, not a second page — opening it is one click from the toolbar.
     */
    function BacklogSection(props) {
      const { t, items, projectFilter, localeId, open, tab, onToggle, onTab, busyItemId, onResolve, limit, onLimit } = props;
      const list = Array.isArray(items) ? items : EMPTY_LIST;
      const ideas = list.filter(item => item.status === 'idea');
      const onBoard = list.filter(item => item.status === 'on_board');
      const archive = list.filter(item => item.status === 'done' || item.status === 'dismissed' || item.status === 'archived');
      const counts = { ideas: ideas.length, onboard: onBoard.length, archive: archive.length };
      const active = ideas.length + onBoard.length;
      const visible = tab === 'onboard' ? onBoard : tab === 'archive' ? archive : ideas;
      const statusKey = { todo: 'groupTodo', doing: 'groupDoing', done: 'groupDone' };
      const tabs = [
        ['ideas', t('backlogIdeas'), counts.ideas],
        ['onboard', t('backlogOnBoard'), counts.onboard],
        ['archive', t('backlogArchive'), counts.archive],
      ];
      const emptyKey = tab === 'onboard' ? 'backlogEmptyOnBoard' : tab === 'archive' ? 'backlogEmptyArchive' : 'backlogEmptyIdeas';
      const metaFor = (item) => {
        const modeKey = item.sourceMode === 'release' ? 'analysisRelease' : item.sourceMode === 'pm' ? 'analysisPm' : 'analysisAudit';
        return [t(modeKey), relativeTime(item.lastSeenAt, localeId), item.seenCount > 1 ? t('backlogSeen', { n: item.seenCount }) : '']
          .filter(Boolean).join(' · ');
      };
      const renderIdea = (item) => h(SuggestionRow, {
        key: item.id,
        t,
        item: {
          id: item.id,
          title: item.title,
          reason: item.reason,
          priority: item.priority,
          kind: item.kind,
          status: 'open',
        },
        busy: busyItemId === item.itemId,
        onResolve: (_id, action) => onResolve(item, action),
      });
      const renderTracked = (item) => {
        const archived = item.status === 'done' || item.status === 'dismissed' || item.status === 'archived';
        const taskText = item.taskStatus
          ? t('backlogTask', { status: t(statusKey[item.taskStatus] || 'groupDone') })
          : (item.status === 'dismissed' ? t('backlogDismissed') : item.status === 'archived' ? t('backlogDeferred') : '');
        return h('li', { key: item.id, className: 'tb-backlog-row', 'data-status': item.status }, [
          h('div', { key: 'head', className: 'tb-backlog-row-head' }, [
            h('span', { key: 'title', className: 'tb-backlog-title', title: item.title }, item.title),
            h('span', { key: 'kind', className: 'tb-kind', 'data-kind': item.kind }, t(KIND_KEYS[item.kind] || 'kindNext')),
            h('span', {
              key: 'priority',
              className: 'tb-priority tb-priority-static',
              'data-priority': item.priority || 'normal',
            }, t(PRIORITY_KEYS[item.priority] || 'priorityNormal')),
          ]),
          item.reason ? h('p', { key: 'reason', className: 'tb-backlog-reason' }, item.reason) : null,
          h('div', { key: 'foot', className: 'tb-backlog-foot' }, [
            projectFilter === null && item.projectTitle
              ? h('span', { key: 'project', className: 'tb-backlog-meta' }, item.projectTitle)
              : null,
            item.taskTitle ? h('span', { key: 'task', className: 'tb-backlog-task', title: item.taskTitle }, item.taskTitle) : null,
            taskText ? h('span', { key: 'task-status', className: 'tb-backlog-status', 'data-status': item.taskStatus || item.status }, taskText) : null,
            h('span', { key: 'meta', className: 'tb-backlog-meta' }, metaFor(item)),
          ]),
        ]);
      };
      return h('section', {
        key: 'backlog',
        className: 'tb-backlog',
        'data-open': open ? 'true' : 'false',
        'aria-label': t('backlog'),
      }, [
        h('button', {
          key: 'head',
          type: 'button',
          className: 'tb-backlog-head',
          'aria-expanded': open,
          title: t('backlogHint'),
          onClick: onToggle,
        }, [
          h('span', { key: 'chevron', className: 'tb-backlog-chevron', 'aria-hidden': 'true' }, open ? '▾' : '▸'),
          h('span', { key: 'title', className: 'tb-backlog-heading' }, t('backlog')),
          h('span', { key: 'counts', className: 'tb-backlog-counts' }, (
            String(active) + '/' + String(limit) + ' · ' + String(counts.ideas) + ' / ' + String(counts.onboard)
          )),
          h('span', { key: 'hint', className: 'tb-backlog-hint' }, t('backlogIdeas') + ' / ' + t('backlogOnBoard')),
        ]),
        open ? h('div', { key: 'body', className: 'tb-backlog-body' }, [
          h('div', { key: 'limit-row', className: 'tb-backlog-limit' }, [
            h('span', { key: 'label', className: 'tb-backlog-limit-label', title: t('backlogLimitHint') }, t('backlogLimit')),
            h('select', {
              key: 'select',
              className: 'tb-backlog-limit-select',
              'aria-label': t('backlogLimitHint'),
              title: t('backlogLimitHint'),
              value: String(limit),
              onChange: (event) => {
                const raw = event && event.target ? event.target.value : '';
                const next = Number(raw);
                if (Number.isInteger(next)) onLimit(next);
              },
            }, [3, 5, 8, 10, 15, 20].map(value => h('option', {
              key: 'limit-' + String(value),
              value: String(value),
            }, String(value)))),
            h('span', { key: 'hint', className: 'tb-backlog-limit-hint' }, t('backlogLimitHint')),
          ]),
          h('div', { key: 'tabs', className: 'tb-backlog-tabs', role: 'tablist' }, tabs.map(([key, label, count]) => (
            h('button', {
              key,
              type: 'button',
              role: 'tab',
              className: 'tb-backlog-tab',
              'aria-selected': tab === key,
              'data-active': tab === key ? 'true' : 'false',
              onClick: () => onTab(key),
            }, label + ' · ' + String(count))
          ))),
          visible.length === 0
            ? h('p', { key: 'empty', className: 'tb-backlog-empty' }, t(emptyKey))
            : h('ul', { key: 'rows', className: 'tb-backlog-list', role: 'list' }, visible.map(item => (
              item.status === 'idea' ? renderIdea(item) : renderTracked(item)
            ))),
        ]) : null,
      ]);
    }

    // P1.4/P1.5: the metrics card above the list. Every field is read
    // defensively so a missing or partial host answer renders placeholders
    // instead of breaking the board.
    function MetricsCard(props) {
      const {
        t, metrics, loading, error, weeklyDigest, autoCiTasks, autoSummary, verdictGate, guardGate,
        worktreeChats, teamworkChats, autoComputerUse,
        wipLimitSetting, githubAvailableAny, settingsBusy, digestBusy, onToggleDigest, onRunDigest,
        onToggleAutoCiTasks, onToggleAutoSummary, onToggleVerdictGate, onToggleGuardGate,
        onToggleWorktreeChats, onToggleTeamworkChats, onToggleAutoComputerUse, onSetWipLimit,
        onClose,
      } = props;
      const m = metrics || {};
      const totals = m.totals || {};
      const cycle = m.cycle || {};
      const week = m.week || {};
      const wip = m.wip || {};
      const verification = m.verification || {};
      const projects = Array.isArray(m.projects) ? m.projects : EMPTY_LIST;
      const weekly = Array.isArray(m.weekly) ? m.weekly : EMPTY_LIST;
      const avg = countOrZero(cycle.sampleSize) > 0
        && typeof cycle.avgDays === 'number' && Number.isFinite(cycle.avgDays)
        ? cycle.avgDays
        : null;
      const limit = typeof wip.limit === 'number' && Number.isFinite(wip.limit) ? wip.limit : null;
      const passRate = typeof verification.passRate === 'number' && Number.isFinite(verification.passRate)
        ? verification.passRate
        : null;
      const overrides = countOrZero(verification.doneWithOverride);
      const avgText = avg === null ? '—' : formatNumber(avg) + ' ' + t('daysShort');
      const wipText = String(countOrZero(wip.doing)) + ' / ' + (limit === null ? t('metricsWipOff') : String(limit));
      const rateText = (passRate === null ? '—' : Math.round(passRate * 100) + '%')
        + (overrides > 0 ? ' · ' + t('metricsOverrides', { n: overrides }) : '');
      const maxDone = weekly.reduce((max, entry) => Math.max(max, countOrZero(entry && entry.done)), 0);

      const totalChips = [
        ['open', t('filterOpen'), countOrZero(totals.open), false],
        ['doing', t('groupDoing'), countOrZero(totals.doing), false],
        ['done', t('groupDone'), countOrZero(totals.done), false],
        ['overdue', t('metricsOverdue'), countOrZero(totals.overdue), countOrZero(totals.overdue) > 0],
      ];
      const row = (key, label, value) => h('div', { key, className: 'tb-metrics-row' }, [
        h('span', { key: 'label', className: 'tb-metrics-label' }, label),
        h('span', { key: 'value', className: 'tb-metrics-value' }, value),
      ]);

      return h('section', { className: 'tb-metrics', 'aria-label': t('metrics') }, [
        h('div', { key: 'head', className: 'tb-metrics-head' }, [
          h('span', { key: 'icon', className: 'tb-heading-icon' }, h(IconChart, { size: 14 })),
          h('h2', { key: 'title', className: 'tb-metrics-title' }, t('metrics')),
          error ? h('span', { key: 'error', className: 'tb-metrics-error', role: 'alert' }, error) : null,
          loading ? h(Spinner, { key: 'spinner' }) : null,
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-metrics-close',
            'aria-label': t('close'),
            title: t('close'),
            onClick: onClose,
          }, h(IconCross, { size: 12 })),
        ]),
        h('div', { key: 'totals', className: 'tb-metrics-totals' }, totalChips.map(([key, label, value, alarm]) => (
          h('span', {
            key,
            className: 'tb-metrics-chip',
            'data-tone': alarm ? 'error' : undefined,
          }, [
            h('span', { key: 'label', className: 'tb-metrics-chip-label' }, label),
            h('span', { key: 'value', className: 'tb-metrics-chip-value' }, String(value)),
          ])
        ))),
        h('div', { key: 'grid', className: 'tb-metrics-grid' }, [
          row('cycle', t('metricsCycle'), avgText),
          row('done7', t('metricsDone7'), String(countOrZero(week.done7))),
          row('done30', t('metricsDone30'), String(countOrZero(week.done30))),
          row('wip', t('metricsWip'), wipText),
          row('rate', t('metricsPassRate'), rateText),
          row('reopened', t('metricsReopened'), String(countOrZero(m.reopened))),
        ]),
        h('div', { key: 'projects', className: 'tb-metrics-projects' }, [
          h('h3', { key: 'title', className: 'tb-metrics-subtitle' }, t('metricsProjects')),
          projects.length === 0
            ? h('span', { key: 'empty', className: 'tb-metrics-empty' }, t('metricsNoData'))
            : h('ul', { key: 'list', className: 'tb-metrics-project-list' }, projects.map((project) => (
              h('li', {
                key: project && project.id ? project.id : String(project && project.title),
                className: 'tb-metrics-project',
                'aria-label': (project && project.title ? project.title : t('unknownProject'))
                  + ': ' + t('filterOpen') + ' ' + String(countOrZero(project && project.open))
                  + ', ' + t('groupDone') + ' ' + String(countOrZero(project && project.done)),
              }, [
                h('span', {
                  key: 'title',
                  className: 'tb-metrics-project-title',
                  title: project && project.title ? project.title : t('unknownProject'),
                }, project && project.title ? project.title : t('unknownProject')),
                h('span', { key: 'counts', className: 'tb-metrics-project-counts' }, (
                  String(countOrZero(project && project.open)) + ' / ' + String(countOrZero(project && project.done))
                )),
              ])
            ))),
        ]),
        h('div', { key: 'week', className: 'tb-metrics-week' }, [
          h('h3', { key: 'title', className: 'tb-metrics-subtitle' }, t('metricsWeek')),
          weekly.length === 0
            ? h('span', { key: 'empty', className: 'tb-metrics-empty' }, t('metricsNoData'))
            : h('div', { key: 'bars', className: 'tb-metrics-bars' }, weekly.map((entry, index) => {
              const count = countOrZero(entry && entry.done);
              const percent = maxDone > 0 ? Math.round((count / maxDone) * 100) : 0;
              const label = t('weeklyDone', { n: count })
                + (entry && entry.weekStart ? ' · ' + entry.weekStart : '');
              return h('span', {
                key: entry && entry.weekStart ? entry.weekStart : String(index),
                className: 'tb-metrics-bar',
                role: 'img',
                'aria-label': label,
                title: label,
              }, h('span', {
                key: 'fill',
                className: 'tb-metrics-bar-fill',
                style: { height: percent + '%' },
              }));
            })),
        ]),
        h('div', { key: 'actions', className: 'tb-metrics-actions' }, [
          h('button', {
            key: 'digest-toggle',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': weeklyDigest,
            title: t('weeklyDigestHint'),
            disabled: settingsBusy,
            onClick: onToggleDigest,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('weeklyDigest')),
          ]),
          h('button', {
            key: 'run-digest',
            type: 'button',
            className: 'tb-btn tb-btn-sm',
            title: t('hintRunDigest'),
            disabled: digestBusy,
            onClick: onRunDigest,
          }, [
            digestBusy ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'icon', size: 12 }),
            h('span', { key: 'label' }, t('runDigest')),
          ]),
          h('label', { key: 'wip', className: 'tb-metrics-setting' }, [
            h('span', { key: 'label', className: 'tb-metrics-setting-label' }, t('wipLimitLabel')),
            h('select', {
              key: 'select',
              className: 'tb-metrics-select',
              'aria-label': t('wipLimitLabel'),
              title: t('hintWipLimit'),
              disabled: settingsBusy,
              value: wipLimitSetting === null ? '' : String(wipLimitSetting),
              onChange: (event) => {
                const raw = event && event.target ? event.target.value : '';
                const next = raw === '' ? null : Number(raw);
                onSetWipLimit(Number.isInteger(next) && next >= 1 && next <= 20 ? next : null);
              },
            }, [''].concat(Array.from({ length: 20 }, (_, index) => String(index + 1))).map((value) => h('option', {
              key: 'opt-' + value,
              value,
            }, value === '' ? t('metricsWipOff') : value))),
          ]),
          githubAvailableAny ? h('button', {
            key: 'auto-ci',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': autoCiTasks,
            title: t('autoCiTasksHint'),
            disabled: settingsBusy,
            onClick: onToggleAutoCiTasks,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('autoCiTasks')),
          ]) : null,
          // P2.12: the summary toggle is not GitHub-dependent, so it renders
          // whether or not auto-CI does.
          h('button', {
            key: 'auto-summary',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': autoSummary,
            title: t('autoSummaryHint'),
            disabled: settingsBusy,
            onClick: onToggleAutoSummary,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('autoSummary')),
          ]),
          // P3.1: the verifier gate defaults off; the toggle only sends the
          // setting, because verdicts are recorded by the independent reviewer.
          h('button', {
            key: 'verdict-gate',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': verdictGate === true,
            title: t('verdictGateHint'),
            disabled: settingsBusy,
            onClick: onToggleVerdictGate,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('verdictGate')),
          ]),
          // P3.2: the lane guard gate sits beside the verifier gate; it only
          // sends the setting, because the guard is recorded by the task chat.
          h('button', {
            key: 'guard-gate',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': guardGate === true,
            title: t('guardGateHint'),
            disabled: settingsBusy,
            onClick: onToggleGuardGate,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('guardGate')),
          ]),
          // P4.1: worktree per chat defaults on; the toggle only writes the
          // setting, because the host owns worktree creation on Start chat.
          h('button', {
            key: 'worktree-chats',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle',
            'aria-pressed': worktreeChats === true,
            title: t('worktreeChatsHint'),
            disabled: settingsBusy,
            onClick: onToggleWorktreeChats,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('worktreeChats')),
          ]),
          // CLIENT-TASK-TEAMWORK: Agent teamwork defaults on; the toggle only
          // writes the setting, because the host owns the chat start path.
          h('button', {
            key: 'teamwork-chats',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle tb-toggle-teamwork',
            'aria-pressed': teamworkChats === true,
            title: t('teamworkChatsHint'),
            disabled: settingsBusy,
            onClick: onToggleTeamworkChats,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('teamworkChats')),
          ]),
          // CLIENT-POST-IMPLEMENTATION-APP-CHECK: every task brief carries the
          // conditional app check; the toggle only writes the setting.
          h('button', {
            key: 'auto-computer-use',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-toggle tb-toggle-computer-use',
            'aria-pressed': autoComputerUse === true,
            title: t('autoComputerUseHint'),
            disabled: settingsBusy,
            onClick: onToggleAutoComputerUse,
          }, [
            settingsBusy
              ? h(Spinner, { key: 'spinner' })
              : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('autoComputerUse')),
          ]),
        ]),
      ]);
    }

    // P3.1: the mesh card is a compact, read-only rollup: one row per lane, the
    // workflow mix, and a health line. It shares the metrics card's one fetch.
    function MeshCard(props) {
      const { t, metrics, loading, error, tasks, prs, onClose } = props;
      const m = metrics && typeof metrics === 'object' ? metrics : null;
      const perLane = React.useMemo(() => laneVerdictTotals(tasks), [tasks]);
      const perLaneGuards = React.useMemo(() => laneGuardTotals(tasks), [tasks]);
      const mix = React.useMemo(() => workflowMix(tasks), [tasks]);
      const fromTasks = React.useMemo(() => verdictTotals(tasks), [tasks]);
      const fromGuards = React.useMemo(() => guardTotals(tasks), [tasks]);
      const hostVerdict = m && m.verdict && typeof m.verdict === 'object' ? m.verdict : null;
      const hostGuard = m && m.guard && typeof m.guard === 'object' ? m.guard : null;
      const pass = hostVerdict ? countOrZero(hostVerdict.doneWithPass) : fromTasks.pass;
      const fail = hostVerdict ? countOrZero(hostVerdict.doneWithFail) : fromTasks.fail;
      const without = hostVerdict ? countOrZero(hostVerdict.doneWithout) : fromTasks.without;
      const total = pass + fail + without;
      const guardPass = hostGuard ? countOrZero(hostGuard.doneWithPass) : fromGuards.pass;
      const guardFail = hostGuard ? countOrZero(hostGuard.doneWithFail) : fromGuards.fail;
      const guardWithout = hostGuard ? countOrZero(hostGuard.doneWithout) : fromGuards.without;
      const guardTotal = guardPass + guardFail + guardWithout;
      const hostOutcome = m && m.outcome && typeof m.outcome === 'object' ? m.outcome : null;
      const outcome = {
        shipped: hostOutcome ? countOrZero(hostOutcome.shipped) : pass,
        escaped: hostOutcome ? countOrZero(hostOutcome.escaped) : tasks.filter((task) => countOrZero(task.reopenedCount) > 0).length,
        reviewed: hostOutcome ? countOrZero(hostOutcome.reviewed) : pass + fail,
        guarded: hostOutcome ? countOrZero(hostOutcome.guarded) : guardPass,
      };
      const ciFailures = countCiFailures(prs);

      // One compact count cluster per dimension; labels stay visible so the
      // verdict and guard groups cannot be mistaken for one another.
      const countCluster = (key, label, title, entries) => h('span', {
        key,
        className: 'tb-mesh-cluster',
      }, [
        h('span', { key: 'label', className: 'tb-mesh-cluster-label' }, label),
        h('span', {
          key: 'values',
          className: 'tb-mesh-values',
          title,
          'aria-label': title + ': ' + entries.map((entry) => entry.count).join(' / '),
        }, entries.map((entry) => h('span', {
          key: entry.key,
          className: 'tb-mesh-vcount',
          'data-result': entry.result,
          title: entry.title,
        }, [
          h('span', { key: 'dot', className: 'tb-mesh-dot', 'aria-hidden': 'true' }),
          h('span', { key: 'n' }, String(entry.count)),
        ]))),
      ]);

      const laneRows = LANE_ORDER.map((lane) => {
        const counts = laneMetrics(m, lane);
        const verdicts = perLane[lane];
        const guards = perLaneGuards[lane];
        const laneTotal = counts.open + counts.doing + counts.done;
        const percent = laneTotal > 0 ? Math.round((counts.done / laneTotal) * 100) : 0;
        const countsTitle = [t('filterOpen'), t('groupDoing'), t('groupDone')].join(' / ');
        const verdictsTitle = [t('verdictPass'), t('verdictFail'), t('verdictMissing')].join(' / ');
        const guardsTitle = [t('guardPass'), t('guardFail'), t('guardMissing')].join(' / ');
        const doneTitle = t('groupDone') + ': ' + String(counts.done) + '/' + String(laneTotal);
        return h('li', { key: lane, className: 'tb-mesh-lane', 'data-lane': lane }, [
          h('span', { key: 'name', className: 'tb-mesh-lane-name' }, t(LANE_KEYS[lane])),
          h('span', {
            key: 'counts',
            className: 'tb-mesh-counts',
            title: countsTitle,
            'aria-label': countsTitle + ': ' + counts.open + ' / ' + counts.doing + ' / ' + counts.done,
          }, [
            h('span', { key: 'open', className: 'tb-mesh-count', 'data-kind': 'open' }, String(counts.open)),
            h('span', { key: 'open-sep', className: 'tb-mesh-sep', 'aria-hidden': 'true' }, '/'),
            h('span', { key: 'doing', className: 'tb-mesh-count', 'data-kind': 'doing' }, String(counts.doing)),
            h('span', { key: 'doing-sep', className: 'tb-mesh-sep', 'aria-hidden': 'true' }, '/'),
            h('span', { key: 'done', className: 'tb-mesh-count', 'data-kind': 'done' }, String(counts.done)),
          ]),
          countCluster('verdicts', t('meshVerdicts'), verdictsTitle, [
            { key: 'pass', result: 'pass', title: t('verdictPass') + ': ' + verdicts.pass, count: verdicts.pass },
            { key: 'fail', result: 'fail', title: t('verdictFail') + ': ' + verdicts.fail, count: verdicts.fail },
            { key: 'missing', result: 'missing', title: t('verdictMissing') + ': ' + verdicts.without, count: verdicts.without },
          ]),
          countCluster('guards', t('meshGuards'), guardsTitle, [
            { key: 'pass', result: 'pass', title: t('guardPass') + ': ' + guards.pass, count: guards.pass },
            { key: 'fail', result: 'fail', title: t('guardFail') + ': ' + guards.fail, count: guards.fail },
            { key: 'missing', result: 'missing', title: t('guardMissing') + ': ' + guards.without, count: guards.without },
          ]),
          h('span', {
            key: 'bar',
            className: 'tb-mesh-bar',
            role: 'img',
            'aria-label': doneTitle,
            title: doneTitle,
          }, h('span', {
            key: 'fill',
            className: 'tb-mesh-bar-fill',
            style: { width: percent + '%' },
          })),
        ]);
      });

      let body;
      if (!m && loading) {
        body = h('div', {
          key: 'state',
          className: 'tb-mesh-state',
          role: 'status',
          'aria-busy': 'true',
        }, [
          h(Spinner, { key: 'spinner' }),
          h('span', { key: 'label' }, t('meshLoading')),
        ]);
      } else if (!m && error) {
        body = h('p', { key: 'state', className: 'tb-mesh-error', role: 'alert' }, error);
      } else if (!m) {
        body = h('div', { key: 'state', className: 'tb-mesh-state', role: 'status' }, t('meshEmpty'));
      } else {
        body = [
          h('div', { key: 'lanes', className: 'tb-mesh-section' }, [
            h('h3', { key: 'title', className: 'tb-mesh-subtitle' }, t('meshLanes')),
            h('ul', {
              key: 'list',
              className: 'tb-mesh-lane-list',
              'aria-label': t('meshLanes'),
            }, laneRows),
          ]),
          h('div', { key: 'workflow', className: 'tb-mesh-section tb-mesh-workflow' }, [
            h('h3', { key: 'title', className: 'tb-mesh-subtitle' }, t('meshWorkflowMix')),
            h('div', { key: 'list', className: 'tb-mesh-workflow-list' }, WORKFLOW_ORDER.map((mode) => (
              h('span', {
                key: mode,
                className: 'tb-mesh-workflow-item',
                'data-workflow': mode,
              }, [
                h('span', { key: 'label', className: 'tb-mesh-workflow-label' }, t(WORKFLOW_KEYS[mode])),
                h('span', { key: 'value', className: 'tb-mesh-workflow-value' }, String(mix[mode])),
              ])
            ))),
          ]),
          h('p', { key: 'health', className: 'tb-mesh-health' }, [
            h('span', { key: 'pass', className: 'tb-mesh-health-pass' }, t('meshHealth', {
              pass,
              total,
              guardPass,
              guardTotal,
            })),
            ciFailures > 0 ? h('span', {
              key: 'ci',
              className: 'tb-mesh-health-ci',
            }, ' · ' + t('ciFailure') + ' ' + String(ciFailures)) : null,
          ]),
          h('p', { key: 'outcome', className: 'tb-mesh-outcome' }, t('meshOutcome', {
            shipped: outcome.shipped,
            escaped: outcome.escaped,
            reviewed: outcome.reviewed,
            total,
            guarded: outcome.guarded,
            guardTotal,
          })),
        ];
      }

      return h('section', {
        id: 'tb-mesh-panel',
        className: 'tb-mesh',
        role: 'region',
        'aria-label': t('mesh'),
      }, [
        h('div', { key: 'head', className: 'tb-mesh-head' }, [
          h('span', { key: 'icon', className: 'tb-heading-icon' }, h(IconMesh, { size: 14 })),
          h('h2', { key: 'title', className: 'tb-mesh-title' }, t('mesh')),
          error && m ? h('span', { key: 'error', className: 'tb-mesh-error', role: 'alert' }, error) : null,
          loading ? h(Spinner, { key: 'spinner' }) : null,
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-mesh-close',
            'aria-label': t('meshClose'),
            title: t('meshClose'),
            onClick: onClose,
          }, h(IconCross, { size: 12 })),
        ]),
        body,
      ]);
    }

    function updateStatusText(t, result) {
      if (!result || typeof result !== 'object') return '';
      if (result.status === 'available') return t('updateAvailable', { version: String(result.version || '') });
      if (result.status === 'current') return t('updateCurrent', { version: String(result.currentVersion || '') });
      if (result.status === 'failed') return t('updateFailed');
      if (result.status === 'unsupported') {
        if (result.reason === 'linked') return t('updateUnsupportedLink');
        if (result.reason === 'git') return t('updateUnsupportedGit');
        return t('updateUnsupported');
      }
      return '';
    }

    // P2.10: the help card renders above the filters; the grid lists the eleven
    // sections the contract requires, in order.
    function HelpPanel(props) {
      const { t, onClose, updateState, onCheckUpdate } = props;
      const checking = Boolean(updateState && updateState.checking);
      const status = updateState && updateState.manual && updateState.result
        ? updateStatusText(t, updateState.result)
        : '';
      return h('section', {
        id: 'tb-help-panel',
        className: 'tb-help',
        role: 'region',
        'aria-label': t('helpTitle'),
      }, [
        h('div', { key: 'head', className: 'tb-help-head' }, [
          h('span', { key: 'icon', className: 'tb-heading-icon' }, h(IconHelp, { size: 14 })),
          h('h2', { key: 'title', className: 'tb-help-title' }, t('helpTitle')),
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-help-close',
            'aria-label': t('helpClose'),
            title: t('helpClose'),
            onClick: onClose,
          }, h(IconCross, { size: 12 })),
        ]),
        h('p', { key: 'intro', className: 'tb-help-intro' }, t('helpIntro')),
        h('div', { key: 'grid', className: 'tb-help-grid' }, HELP_SECTIONS.map((section) => (
          h('div', { key: section[0], className: 'tb-help-section' }, [
            h('h3', { key: 'title', className: 'tb-help-section-title' }, t(section[0])),
            h('p', { key: 'body', className: 'tb-help-body' }, t(section[1])),
          ])
        ))),
        h('div', { key: 'updates', className: 'tb-help-update' }, [
          h('h3', { key: 'title', className: 'tb-help-section-title' }, t('updateHelpTitle')),
          h('p', { key: 'body', className: 'tb-help-body' }, t('updateHelpBody')),
          h('div', { key: 'actions', className: 'tb-update-help-row' }, [
            h('button', {
              key: 'check',
              type: 'button',
              className: 'tb-btn tb-btn-ghost tb-btn-sm',
              disabled: checking,
              onClick: onCheckUpdate,
            }, [
              checking ? h(Spinner, { key: 'spinner' }) : null,
              h('span', { key: 'label' }, checking ? t('updateChecking') : t('updateCheck')),
            ]),
            status !== '' ? h('span', {
              key: 'status',
              className: 'tb-update-status',
              role: 'status',
              'aria-live': 'polite',
            }, status) : null,
          ]),
        ]),
      ]);
    }

    // P2.11: one page-level picker lists the recent chats and offers a fresh
    // start; keeping it out of the row means a snapshot refresh cannot unmount it.
    function ContinuePicker(props) {
      const {
        t, localeId, picker, continuing, onSelect, onNewChat, onRetry, onClose,
      } = props;
      const busy = continuing !== null;
      const [query, setQuery] = React.useState('');
      React.useEffect(() => { setQuery(''); }, [picker.taskId]);
      const needle = query.trim().toLocaleLowerCase();
      const visibleSessions = needle === '' ? picker.sessions : picker.sessions.filter((session) => {
        const haystack = [
          typeof session.title === 'string' ? session.title : '',
          typeof session.cwd === 'string' ? session.cwd : '',
          typeof session.linkedTaskTitle === 'string' ? session.linkedTaskTitle : '',
        ].join('\n').toLocaleLowerCase();
        return haystack.includes(needle);
      });
      const rows = visibleSessions.map((session) => {
        const time = session.updatedIso !== '' ? relativeTime(session.updatedIso, localeId) : '';
        const meta = [];
        if (time !== '') {
          meta.push(h('span', { key: 'time', className: 'tb-continue-time' }, time));
        }
        if (session.running) {
          meta.push(h('span', { key: 'running', className: 'tb-continue-running' }, [
            h('span', { key: 'dot', className: 'tb-continue-running-dot', 'aria-hidden': 'true' }),
            h('span', { key: 'label' }, t('sessionRunning')),
          ]));
        }
        if (session.cwd !== '') {
          meta.push(h('span', {
            key: 'cwd',
            className: 'tb-continue-cwd',
            title: session.cwd,
          }, session.cwd));
        }
        return h('li', { key: session.id, className: 'tb-continue-item-wrap' }, h('button', {
          type: 'button',
          className: 'tb-continue-item',
          disabled: busy,
          title: session.cwd || undefined,
          onClick: () => onSelect(session),
        }, [
          h('span', { key: 'main', className: 'tb-continue-item-main' }, [
            h('span', { key: 'title', className: 'tb-continue-item-title' }, (
              session.title !== '' ? session.title : t('sessionUntitled')
            )),
            meta.length > 0
              ? h('span', { key: 'meta', className: 'tb-continue-meta' }, meta)
              : null,
            session.linkedTaskTitle !== ''
              ? h('span', {
                key: 'linked',
                className: 'tb-continue-linked',
              }, t('continueLinkedTo', { title: session.linkedTaskTitle }))
              : null,
          ]),
          continuing === session.id ? h(Spinner, { key: 'spinner' }) : null,
        ]));
      });

      let body;
      if (picker.status === 'loading') {
        body = h('div', {
          key: 'loading',
          className: 'tb-continue-state',
          role: 'status',
          'aria-busy': 'true',
        }, [
          h(Spinner, { key: 'spinner' }),
          h('span', { key: 'label' }, t('continueLoading')),
        ]);
      } else if (picker.status === 'error') {
        body = h('div', { key: 'error', className: 'tb-continue-state tb-continue-error', role: 'alert' }, [
          h('span', {
            key: 'text',
            className: 'tb-continue-error-text',
          }, picker.error || t('continueError')),
          h('button', {
            key: 'retry',
            type: 'button',
            className: 'tb-btn tb-btn-sm',
            onClick: onRetry,
          }, t('retry')),
        ]);
      } else if (picker.sessions.length === 0) {
        body = h('div', { key: 'empty', className: 'tb-continue-state', role: 'status' }, t('continueEmpty'));
      } else if (visibleSessions.length === 0) {
        body = h('div', { key: 'no-match', className: 'tb-continue-state', role: 'status' }, t('continueNoMatch'));
      } else {
        body = h('ul', {
          key: 'list',
          className: 'tb-continue-list',
          'aria-label': t('continueChat'),
        }, rows);
      }

      return h('section', {
        id: 'tb-continue-picker',
        className: 'tb-continue',
        role: 'region',
        'aria-label': t('continueTitle'),
      }, [
        h('div', { key: 'search-row', className: 'tb-continue-search-row' }, h('input', {
          type: 'search',
          className: 'tb-input tb-continue-search',
          value: query,
          placeholder: t('continueSearch'),
          'aria-label': t('continueSearch'),
          onChange: (event) => setQuery(event.target.value),
        })),
        h('div', { key: 'head', className: 'tb-continue-head' }, [
          h('div', { key: 'titles', className: 'tb-continue-titles' }, [
            h('h2', { key: 'title', className: 'tb-continue-title' }, t('continueTitle')),
            picker.taskTitle !== ''
              ? h('span', { key: 'for', className: 'tb-continue-for' }, picker.taskTitle)
              : null,
          ]),
          h('button', {
            key: 'close',
            type: 'button',
            className: 'tb-icon-btn tb-continue-close',
            'aria-label': t('close'),
            title: t('close'),
            onClick: onClose,
          }, h(IconCross, { size: 12 })),
        ]),
        picker.actionError
          ? h('div', { key: 'action-error', className: 'tb-continue-action-error', role: 'alert' }, picker.actionError)
          : null,
        body,
        h('div', { key: 'foot', className: 'tb-continue-foot' }, [
          h('button', {
            key: 'new',
            type: 'button',
            className: 'tb-btn tb-btn-sm tb-btn-primary',
            disabled: busy,
            onClick: onNewChat,
          }, [
            h(IconChat, { key: 'icon', size: 13 }),
            h('span', { key: 'label' }, t('continueNew')),
          ]),
        ]),
      ]);
    }

    function EmptyState(props) {
      const { t, onAudit, analyzing, scopeReady } = props;
      return h('div', { className: 'tb-empty' }, [
        h('span', { key: 'art', className: 'tb-empty-art' }, h(TaskBoardIcon, { size: 44, active: false })),
        h('h2', { key: 'title', className: 'tb-empty-title' }, t('emptyTitle')),
        h('p', { key: 'body', className: 'tb-empty-body' }, t('emptyBody')),
        h('button', {
          key: 'cta',
          type: 'button',
          className: 'tb-btn tb-btn-primary',
          title: scopeReady ? t('auditWhat') : t('selectProjectFirst'),
          disabled: analyzing,
          onClick: onAudit,
        }, [
          analyzing ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'spark', size: 14 }),
          h('span', { key: 'label' }, t('emptyCta')),
        ]),
      ]);
    }

    // The optional Voice input bundle can mount after this page. Poll the
    // source's lazy getter briefly so the mic flips from disabled to ready
    // without a reload; once ready, keep the exact Remote object.
    function useVoiceAvailable(source) {
      const [available, setAvailable] = React.useState(false);
      React.useEffect(() => {
        let alive = true;
        const check = () => {
          let next = false;
          try { next = !!(source && source.speech); } catch (error) { next = false; }
          if (alive) setAvailable((current) => current === next ? current : next);
        };
        check();
        const timer = setInterval(check, 500);
        return () => { alive = false; clearInterval(timer); };
      }, [source]);
      return available;
    }

    // ---- Page ---------------------------------------------------------------
    function TaskBoardPage(props) {
      const t = props.t;
      const source = props.source;
      const board = useBoard(source, t);
      const voiceAvailable = useVoiceAvailable(source);
      const addRef = React.useRef(null);
      const [showHelp, setShowHelp] = React.useState(false);
      // The backlog is one section on this page, not a separate destination.
      const [backlogOpen, setBacklogOpen] = React.useState(true);
      const [backlogTab, setBacklogTab] = React.useState('ideas');
      const [updateState, setUpdateState] = React.useState({ checking: false, manual: false, result: null, needsManual: false });
      const updateRequest = React.useRef(0);
      const checkUpdate = React.useCallback((force, manual) => {
        const request = ++updateRequest.current;
        setUpdateState(previous => ({ ...previous, checking: true, manual: Boolean(manual) }));
        let pending;
        try {
          pending = source.checkUpdate(Boolean(force));
        } catch (error) {
          pending = Promise.resolve({ status: 'failed' });
        }
        return Promise.resolve(pending).then((result) => {
          if (request !== updateRequest.current) return;
          setUpdateState({
            checking: false,
            manual: Boolean(manual),
            result: result && typeof result === 'object' ? result : { status: 'failed' },
            needsManual: false,
          });
        }, () => {
          if (request !== updateRequest.current) return;
          setUpdateState({ checking: false, manual: Boolean(manual), result: { status: 'failed' }, needsManual: false });
        });
      }, [source]);

      React.useEffect(() => {
        void checkUpdate(false, false);
        const handleFocus = () => { void checkUpdate(false, false); };
        window.addEventListener('focus', handleFocus);
        return () => {
          updateRequest.current += 1;
          window.removeEventListener('focus', handleFocus);
        };
      }, [checkUpdate]);

      // P2.8: this document listener exists only while the help card is open,
      // and its cleanup runs on close and on unmount so it cannot leak.
      React.useEffect(() => {
        if (!showHelp) return undefined;
        const handleEscape = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          setShowHelp(false);
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
      }, [showHelp]);

      // P2.11: the picker is inserted near the top of the page. A task row can
      // be far below it, so opening Continue there looks like a no-op unless the
      // panel is brought into view; scroll it into view on every open.
      React.useEffect(() => {
        if (!board.continuePicker) return;
        const panel = document.getElementById('tb-continue-picker');
        if (panel === null) return;
        try {
          panel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch (error) {
          // A scrolling failure must not close or hide the picker.
        }
      }, [board.continuePicker]);

      // P2.11: Escape closes the session picker from anywhere on the page; the
      // listener exists only while the panel is open.
      React.useEffect(() => {
        if (!board.continuePicker) return undefined;
        const handleEscape = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          board.closeContinuePicker();
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
      }, [board.continuePicker, board.closeContinuePicker]);

      const snapshot = board.snapshot;
      const projects = snapshot ? snapshot.projects : EMPTY_PROJECTS;
      const tasks = snapshot ? snapshot.tasks : EMPTY_LIST;
      const sessions = board.sessions || {};
      const prs = board.prs || {};
      const projectFilter = board.projectId === ALL_PROJECTS ? null : board.projectId;
      const scopeReady = projectFilter !== null && isKnownProject(snapshot, board.projectId);
      const localeId = source.localeId();

      const githubByProject = React.useMemo(() => {
        const map = {};
        for (const project of projects) {
          if (project && project.id) {
            map[project.id] = Boolean(project.github && project.github.available);
          }
        }
        return map;
      }, [projects]);
      const githubAvailableAny = projects.some((project) => Boolean(project && project.github && project.github.available));
      const autoIssues = !snapshot || !snapshot.settings || snapshot.settings.autoIssues !== false;
      const weeklyDigest = !snapshot || !snapshot.settings || snapshot.settings.weeklyDigest !== false;
      const autoCiTasks = !snapshot || !snapshot.settings || snapshot.settings.autoCiTasks !== false;
      const autoSummary = !snapshot || !snapshot.settings || snapshot.settings.autoSummary !== false;
      // P3.1: the verifier gate is off unless the host says true.
      const verdictGate = Boolean(snapshot && snapshot.settings && snapshot.settings.verdictGate === true);
      // P3.2: the lane guard gate comes from the board snapshot and is off
      // unless the host says true.
      const guardGate = board.guardGate === true;
      // P4.1: worktree isolation is on unless the host snapshot says false.
      const worktreeChats = board.worktreeChats !== false;
      // CLIENT-TASK-TEAMWORK: Agent teamwork is on unless the host says false.
      const teamworkChats = board.teamworkChats !== false;
      // CLIENT-AUTO-COMPUTER-USE: automatic visual verification is on unless off.
      const autoComputerUse = board.autoComputerUse !== false;
      const wipLimitSetting = snapshot && snapshot.settings && typeof snapshot.settings.wipLimit === 'number'
        ? snapshot.settings.wipLimit
        : null;
      const backlog = snapshot && Array.isArray(snapshot.backlog) ? snapshot.backlog : EMPTY_LIST;
      const scopedBacklog = React.useMemo(() => (
        backlog.filter(item => projectFilter === null || item.projectId === projectFilter)
      ), [backlog, projectFilter]);
      const backlogActive = scopedBacklog.filter(item => item.status === 'idea' || item.status === 'on_board').length;
      const backlogLimit = snapshot && snapshot.settings && Number.isInteger(snapshot.settings.aiBacklogLimit)
        ? snapshot.settings.aiBacklogLimit
        : 5;

      const scopedTasks = React.useMemo(() => (
        tasks.filter((task) => projectFilter === null || task.projectId === projectFilter)
      ), [tasks, projectFilter]);

      // P1.3: search and priority are client-only filters that stack on top of
      // the status filter and the project rail. No RPC is involved.
      const filteredTasks = React.useMemo(() => {
        const needle = board.search.trim().toLowerCase();
        return scopedTasks.filter((task) => {
          if (board.priority !== 'all' && (task.priority || 'normal') !== board.priority) return false;
          if (needle === '') return true;
          const haystack = [task.title, task.notes, task.projectTitle]
            .filter((part) => typeof part === 'string')
            .join('\n')
            .toLowerCase();
          return haystack.includes(needle);
        });
      }, [scopedTasks, board.priority, board.search]);

      const counts = React.useMemo(() => {
        const byProject = {};
        let totalOpen = 0;
        let inboxOpen = 0;
        for (const task of tasks) {
          const bucket = byProject[task.projectId] || (byProject[task.projectId] = { open: 0, done: 0 });
          if (task.status === 'done') {
            bucket.done += 1;
          } else {
            bucket.open += 1;
            totalOpen += 1;
            if (task.projectId === INBOX_ID) inboxOpen += 1;
          }
        }
        return { byProject, totalOpen, inboxOpen };
      }, [tasks]);

      const byCreatedAt = (left, right) => String(left.createdAt).localeCompare(String(right.createdAt));
      // P1.2: due sort is dueAt ascending with undated tasks last; equal or
      // missing dates keep the existing createdAt order.
      const byDueThenCreated = (left, right) => {
        const leftDue = normalizeDueAt(left.dueAt);
        const rightDue = normalizeDueAt(right.dueAt);
        if (leftDue !== null && rightDue !== null) {
          const compared = leftDue.localeCompare(rightDue);
          return compared !== 0 ? compared : byCreatedAt(left, right);
        }
        if (leftDue !== null) return -1;
        if (rightDue !== null) return 1;
        return byCreatedAt(left, right);
      };
      const compareTasks = board.sortDue ? byDueThenCreated : byCreatedAt;
      const doingTasks = filteredTasks.filter((task) => task.status === 'doing').sort(compareTasks);
      const todoTasks = filteredTasks.filter((task) => task.status === 'todo').sort(compareTasks);
      const doneTasks = filteredTasks.filter((task) => task.status === 'done').sort(compareTasks);

      // Group-header counts are derived from the fully filtered set.
      const visibleCount = board.filter === 'open'
        ? doingTasks.length + todoTasks.length
        : board.filter === 'done'
          ? doneTasks.length
          : filteredTasks.length;

      const analysis = React.useMemo(() => {
        if (!snapshot) return null;
        const wanted = projectFilter;
        const list = snapshot.analyses || EMPTY_LIST;
        return list.find((item) => (item.projectId || null) === wanted) || null;
      }, [snapshot, projectFilter]);

      const effectiveAddProject = isKnownProject(snapshot, board.addProject) ? board.addProject : INBOX_ID;

      const submitAdd = async (event) => {
        event.preventDefault();
        const added = await board.addTask();
        if (added && addRef.current) addRef.current.focus();
      };
      const runAudit = () => { void board.runAnalysis('audit'); };
      const runPmAdvice = () => { void board.runAnalysis('pm'); };
      const runReleaseReview = () => { void board.runAnalysis('release'); };
      const renderTasks = (list) => h('ul', { key: 'list', className: 'tb-list' }, list.map((task) => (
        h(TaskRow, {
          key: task.id,
          task,
          t,
          localeId,
          session: task.sessionId ? sessions[task.sessionId] : null,
          pr: prs[task.id] || null,
          githubAvailable: Boolean(githubByProject[task.projectId]),
          startingChat: board.startingChat,
          recordingTest: board.recordingTest,
          syncingIssue: board.syncingIssue,
          savingDod: board.savingDod,
          savingWorkflow: board.savingWorkflow,
          savingLane: board.savingLane,
          verdictGate,
          guardGate,
          generatingSummary: board.generatingSummary,
          generatingDescription: board.generatingDescription,
          appendingWorkLog: board.appendingWorkLog,
          onGenerateDescription: (id, force) => board.generateTaskDescription(id, force),
          onAppendWorkLog: (id, text) => board.appendTaskWorkLog(id, text),
          onMergeReadiness: (id) => board.checkMergeReadiness(id),
          onSetMergeGroup: (id, value) => board.setTaskMergeGroup(id, value),
          onSaveDetails: (id, value) => board.saveTaskDetails(id, value),
          onSavePlan: (id, value) => board.saveTaskPlan(id, value),
          onApprovePlan: (id) => board.approveTaskPlan(id),
          onPlanTask: (id) => board.planTask(id),
          planningTask: board.planningTask,
          onToggleDone: (item) => board.attemptDone(item),
          onMarkDoneAnyway: (item) => board.markDoneAnyway(item),
          onToggleDoing: (item) => { void board.patchTask(item.id, { status: item.status === 'doing' ? 'todo' : 'doing' }); },
          onCyclePriority: (item) => { void board.patchTask(item.id, { priority: NEXT_PRIORITY[item.priority] || 'normal' }); },
          onCycleWorkflow: (item) => {
            try {
              const pending = board.cycleTaskWorkflow(item);
              if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (error) {
              // A workflow change must never throw from a click.
            }
          },
          onCycleLane: (item) => {
            try {
              const pending = board.cycleTaskLane(item);
              if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (error) {
              // A lane change must never throw from a click.
            }
          },
          onRename: (id, title) => { void board.patchTask(id, { title }); },
          onDelete: (id) => { void board.deleteTask(id); },
          onStartChat: (item) => { void board.startTaskChat(item); },
          onOpenChat: (sessionId) => { board.openTaskChat(sessionId); },
          onContinueChat: (item) => { board.openContinuePicker(item); },
          onRecordTest: (id, result) => { void board.recordTaskTest(id, result); },
          onSyncIssue: (id, action) => { void board.syncTaskIssue(id, action); },
          onSaveDod: (item, items) => {
            try {
              const pending = board.saveTaskDod(item, items);
              if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (error) {
              // A checklist edit must never throw from a click.
            }
          },
          onDueChange: (id, value) => {
            try {
              const pending = board.setTaskDue(id, value);
              if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            } catch (error) {
              // A date change must never throw.
            }
          },
          onGenerateSummary: (id) => board.generateTaskSummary(id),
        })
      )));
      const renderGroupHead = (label, count) => h('h2', { key: 'head', className: 'tb-group-head' }, [
        h('span', { key: 'label' }, label),
        h('span', { key: 'count', className: 'tb-group-count' }, String(count)),
      ]);

      const groups = [];
      if (board.filter !== 'done') {
        if (doingTasks.length > 0) {
          groups.push(h('section', { key: 'doing', className: 'tb-group' }, [
            renderGroupHead(t('groupDoing'), doingTasks.length),
            renderTasks(doingTasks),
          ]));
        }
        if (todoTasks.length > 0) {
          groups.push(h('section', { key: 'todo', className: 'tb-group' }, [
            renderGroupHead(t('groupTodo'), todoTasks.length),
            renderTasks(todoTasks),
          ]));
        }
        if (doneTasks.length > 0 && board.filter === 'all') {
          groups.push(h('section', { key: 'done', className: 'tb-group' }, [
            renderGroupHead(t('groupDone'), doneTasks.length),
            renderTasks(doneTasks),
          ]));
        }
        if (doneTasks.length > 0 && board.filter === 'open') {
          groups.push(h('section', { key: 'done-collapsed', className: 'tb-group' }, [
            h('button', {
              key: 'toggle',
              type: 'button',
              className: 'tb-group-head tb-group-toggle',
              'aria-expanded': board.showDone,
              onClick: () => board.setShowDone(!board.showDone),
            }, [
              h('span', {
                key: 'chevron',
                className: board.showDone ? 'tb-chevron tb-chevron-open' : 'tb-chevron',
              }, h(IconChevron, { size: 11 })),
              h('span', { key: 'label' }, t('doneSection', { count: doneTasks.length })),
            ]),
            board.showDone ? renderTasks(doneTasks) : null,
          ]));
        }
      } else if (doneTasks.length > 0) {
        groups.push(h('section', { key: 'done', className: 'tb-group' }, [
          renderGroupHead(t('groupDone'), doneTasks.length),
          renderTasks(doneTasks),
        ]));
      }

      const updateAvailable = updateState.result && updateState.result.status === 'available'
        && typeof updateState.result.packageName === 'string'
        && typeof updateState.result.version === 'string'
        ? updateState.result
        : null;
      const canOpenUpdate = updateAvailable !== null && !updateState.needsManual && source.canOpenPluginUpdate();
      let content;
      if (board.status === 'error') {
        content = h('div', { className: 'tb-empty' }, [
          h('h2', { key: 'title', className: 'tb-empty-title' }, t('loadFailed')),
          board.loadError && board.loadError !== t('loadFailed')
            ? h('p', { key: 'detail', className: 'tb-empty-body' }, board.loadError)
            : null,
          h('button', {
            key: 'retry',
            type: 'button',
            className: 'tb-btn tb-btn-primary',
            onClick: () => { void board.refresh(); },
          }, t('retry')),
        ]);
      } else if (!snapshot) {
        content = h('div', { className: 'tb-loading', 'aria-busy': 'true' }, [
          h(Spinner, { key: 'spinner' }),
          h('span', { key: 'label', className: 'tb-visually-hidden' }, t('title')),
        ]);
      } else {
        content = [
          h(AddTaskForm, {
            key: 'add',
            t,
            speech: voiceAvailable ? source.speech : null,
            localeId: source.localeId(),
            projects,
            value: board.addTitle,
            onValue: board.setAddTitle,
            project: effectiveAddProject,
            onProject: board.setAddProject,
            workflow: board.addWorkflow,
            onWorkflow: board.setAddWorkflow,
            lane: board.addLane,
            onLane: board.setAddLane,
            mergeGroup: board.addMergeGroup,
            onMergeGroup: board.setAddMergeGroup,
            details: board.addDescription,
            onDetails: board.setAddDescription,
            files: board.addFiles,
            onAttachFiles: board.attachFiles,
            onRemoveFile: board.removeAddFile,
            models: board.modelOptions,
            modelStatus: board.modelStatus,
            modelError: board.modelError,
            model: board.addModel,
            onModel: board.chooseAddModel,
            effort: board.addEffort,
            onEffort: board.setAddEffort,
            uploadError: board.uploadError,
            uploading: board.uploadingFiles,
            onSubmit: submitAdd,
            disabled: board.adding || board.uploadingFiles,
            inputRef: addRef,
          }),
          updateAvailable !== null ? h('div', {
            key: 'update',
            className: 'tb-update-bar',
            role: 'status',
            'aria-live': 'polite',
          }, [
            h('span', { key: 'text', className: 'tb-update-text' }, t('updateAvailable', { version: updateAvailable.version })),
            canOpenUpdate ? h('button', {
              key: 'review',
              type: 'button',
              className: 'tb-btn tb-btn-primary tb-btn-sm',
              onClick: () => {
                if (!source.openPluginUpdate(updateAvailable.packageName)) {
                  setUpdateState(previous => ({ ...previous, needsManual: true }));
                }
              },
            }, t('updateReview')) : h('span', { key: 'manual', className: 'tb-update-hint' }, t('updateManualPath')),
          ]) : null,
          showHelp ? h(HelpPanel, {
            key: 'help',
            t,
            onClose: () => setShowHelp(false),
            updateState,
            onCheckUpdate: () => { void checkUpdate(true, true); },
          }) : null,
          // P3.1: the mesh card is page-level and read-only, above the toolbar.
          board.showMesh ? h(MeshCard, {
            key: 'mesh',
            t,
            metrics: board.metrics,
            loading: board.metricsLoading,
            error: board.metricsError,
            tasks,
            prs,
            onClose: board.toggleMesh,
          }) : null,
          h('div', { key: 'toolbar', className: 'tb-toolbar' }, [
            h(Filters, {
              key: 'filters',
              t,
              value: board.filter,
              onChange: board.setFilter,
            }),
            h('input', {
              key: 'search',
              type: 'search',
              className: 'tb-input tb-search',
              value: board.search,
              placeholder: t('searchPlaceholder'),
              'aria-label': t('searchPlaceholder'),
              title: t('hintSearch'),
              onChange: (event) => board.setSearch(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  board.setSearch('');
                }
              },
            }),
            h('select', {
              key: 'priority',
              className: 'tb-select tb-priority-filter',
              value: board.priority,
              'aria-label': t('priorityFilter'),
              title: t('hintPriorityFilter'),
              onChange: (event) => board.setPriority(event.target.value),
            }, PRIORITY_FILTERS.map((value) => (
              h('option', { key: value, value }, t(value === 'all' ? 'priorityAll' : PRIORITY_KEYS[value]))
            ))),
            h('button', {
              key: 'sort',
              type: 'button',
              className: board.sortDue ? 'tb-filter tb-sort tb-filter-active' : 'tb-filter tb-sort',
              'aria-pressed': board.sortDue,
              title: t('hintSortDue'),
              onClick: () => board.setSortDue(!board.sortDue),
            }, t('sortDue')),
          ]),
          board.continuePicker ? h(ContinuePicker, {
            key: 'continue',
            t,
            localeId,
            picker: board.continuePicker,
            continuing: board.continuingSession,
            onSelect: (session) => { void board.continueTaskSession(session); },
            onNewChat: () => { void board.newChatFromContinue(); },
            onRetry: () => { board.retryContinueSessions(); },
            onClose: () => { board.closeContinuePicker(); },
          }) : null,
          board.actionError ? h('div', { key: 'action-error', className: 'tb-error', role: 'alert' }, [
            h('span', { key: 'text', className: 'tb-error-text' }, board.actionError.message),
            typeof board.actionError.retry === 'function' ? h('button', {
              key: 'retry',
              type: 'button',
              className: 'tb-btn',
              onClick: () => { board.actionError.retry(); },
            }, t('retry')) : null,
          ]) : null,
          board.notice ? h('div', { key: 'notice', className: 'tb-notice', role: 'status' }, (
            typeof board.notice === 'string'
              ? t(board.notice)
              : t(board.notice.key, board.notice.params)
          )) : null,
          board.analyzing ? h('div', { key: 'running', className: 'tb-audit-running', role: 'status' }, [
            h(Spinner, { key: 'spinner' }),
            h('span', { key: 'label' }, t('auditRunning')),
          ]) : null,
          board.showMetrics ? h(MetricsCard, {
            key: 'metrics',
            t,
            metrics: board.metrics,
            loading: board.metricsLoading,
            error: board.metricsError,
            weeklyDigest,
            autoCiTasks,
            autoSummary,
            verdictGate,
            guardGate,
            worktreeChats,
            teamworkChats,
            autoComputerUse,
            wipLimitSetting,
            githubAvailableAny,
            settingsBusy: board.settingsBusy,
            digestBusy: board.digestBusy,
            onToggleDigest: () => {
              try {
                const pending = board.toggleWeeklyDigest();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onRunDigest: () => {
              try {
                const pending = board.runDigest();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A digest run must never throw from a click.
              }
            },
            onToggleAutoCiTasks: () => {
              try {
                const pending = board.toggleAutoCiTasks();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleAutoSummary: () => {
              try {
                const pending = board.toggleAutoSummary();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleVerdictGate: () => {
              try {
                const pending = board.toggleVerdictGate();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleGuardGate: () => {
              try {
                const pending = board.toggleGuardGate();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleWorktreeChats: () => {
              try {
                const pending = board.toggleWorktreeChats();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleTeamworkChats: () => {
              try {
                const pending = board.toggleTeamworkChats();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onToggleAutoComputerUse: () => {
              try {
                const pending = board.toggleAutoComputerUse();
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings toggle must never throw from a click.
              }
            },
            onSetWipLimit: (value) => {
              try {
                const pending = board.setWipLimit(value);
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
              } catch (error) {
                // A settings change must never throw from a click.
              }
            },
            onClose: board.toggleMetrics,
          }) : null,
          h(BacklogSection, {
            key: 'backlog-section',
            t,
            items: scopedBacklog,
            projectFilter,
            localeId,
            open: backlogOpen,
            tab: backlogTab,
            onToggle: () => setBacklogOpen(value => !value),
            onTab: setBacklogTab,
            busyItemId: board.resolvingItem,
            onResolve: (item, action) => {
              void board.resolveSuggestion(item.analysisId, item.itemId, action);
            },
            limit: backlogLimit,
            onLimit: (value) => { void board.setAiBacklogLimit(value); },
          }),
          visibleCount === 0
            ? h(EmptyState, { key: 'empty', t, onAudit: runAudit, analyzing: board.analyzing, scopeReady })
            : groups,
          board.auditError ? h('div', { key: 'audit-error', className: 'tb-error', role: 'alert' }, [
            h('span', { key: 'text', className: 'tb-error-text' }, board.auditError),
            h('button', {
              key: 'retry',
              type: 'button',
              className: 'tb-btn',
              onClick: () => { board.retryAudit(); },
            }, t('retry')),
          ]) : null,
          analysis ? h(AnalysisCard, {
            key: 'analysis',
            t,
            analysis,
            localeId,
            resolvingItem: board.resolvingItem,
            onResolve: (itemId, action) => { void board.resolveSuggestion(analysis.id, itemId, action); },
            onDiscuss: () => { void board.startAnalysisChat(analysis); },
            discussBusy: board.startingChat === analysis.id,
          }) : null,
        ];
      }

      const subtitle = snapshot
        ? t('subtitle', {
          open: counts.totalOpen,
          projects: projects.filter((project) => project.total > 0).length,
        }) + (snapshot.model ? ' · ' + t('modelLine', { model: snapshot.model.model }) : '')
        : null;

      return h('div', { className: 'tb-page' }, [
        h('style', { key: 'style' }, STYLE),
        h('header', { key: 'header', className: 'tb-header' }, [
          h('div', { key: 'heading', className: 'tb-heading' }, [
            h('span', { key: 'icon', className: 'tb-heading-icon' }, h(TaskBoardIcon, { size: 20, active: true })),
            h('div', { key: 'text', className: 'tb-heading-text' }, [
              h('h1', { key: 'title', className: 'tb-title' }, t('title')),
              subtitle ? h('p', { key: 'subtitle', className: 'tb-subtitle' }, subtitle) : null,
            ]),
          ]),
          h('div', { key: 'actions', className: 'tb-actions' }, [
            h('button', {
              key: 'back',
              type: 'button',
              className: 'tb-btn tb-btn-ghost',
              title: t('backToChat'),
              onClick: () => { source.backToChat(); },
            }, [
              h(IconArrowLeft, { key: 'icon', size: 14 }),
              h('span', { key: 'label' }, t('backToChat')),
            ]),
            h('button', {
              key: 'audit',
              type: 'button',
              className: 'tb-btn tb-btn-primary',
              'aria-label': scopeReady ? t('audit') : t('selectProjectFirst'),
              title: scopeReady ? t('auditWhat') : t('selectProjectFirst'),
              disabled: Boolean(board.analyzing) || !scopeReady,
              onClick: runAudit,
            }, [
              board.analyzing === 'audit' ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'icon', size: 14 }),
              h('span', { key: 'label' }, t('audit')),
            ]),
            h('button', {
              key: 'release',
              type: 'button',
              className: 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-label': scopeReady ? t('analysisRelease') : t('selectProjectFirst'),
              title: scopeReady ? t('releaseHint') : t('selectProjectFirst'),
              disabled: Boolean(board.analyzing) || !scopeReady,
              onClick: runReleaseReview,
            }, [
              board.analyzing === 'release' ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'icon', size: 13 }),
              h('span', { key: 'label' }, t('analysisRelease')),
            ]),
            h('button', {
              key: 'pm',
              type: 'button',
              className: 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-label': scopeReady ? t('pmAdvice') : t('selectProjectFirst'),
              title: scopeReady ? t('pmHint') : t('selectProjectFirst'),
              disabled: Boolean(board.analyzing) || !scopeReady,
              onClick: runPmAdvice,
            }, [
              board.analyzing === 'pm' ? h(Spinner, { key: 'spinner' }) : h(IconSpark, { key: 'icon', size: 13 }),
              h('span', { key: 'label' }, t('pmAdvice')),
            ]),
            h('button', {
              key: 'backlog',
              type: 'button',
              className: backlogOpen ? 'tb-btn tb-btn-ghost tb-btn-sm tb-toggle' : 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-expanded': backlogOpen,
              title: t('backlogHint'),
              onClick: () => setBacklogOpen(value => !value),
            }, [
              h('span', { key: 'label' }, t('backlog') + ' · ' + String(backlogActive) + '/' + String(backlogLimit)),
            ]),
            h('button', {
              key: 'metrics',
              type: 'button',
              className: board.showMetrics
                ? 'tb-btn tb-btn-ghost tb-btn-sm tb-toggle'
                : 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-pressed': board.showMetrics,
              'aria-label': t('metrics'),
              title: t('hintMetrics'),
              onClick: board.toggleMetrics,
            }, [
              h(IconChart, { key: 'icon', size: 13 }),
              h('span', { key: 'label' }, t('metrics')),
            ]),
            // P3.1: the mesh toggle sits right after Metrics and drives the
            // compact page-level card above the toolbar.
            h('button', {
              key: 'mesh',
              type: 'button',
              className: board.showMesh
                ? 'tb-btn tb-btn-ghost tb-btn-sm tb-toggle'
                : 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-expanded': board.showMesh,
              'aria-controls': 'tb-mesh-panel',
              'aria-label': t('mesh'),
              title: t('mesh'),
              onClick: board.toggleMesh,
            }, [
              h(IconMesh, { key: 'icon', size: 13 }),
              h('span', { key: 'label' }, t('mesh')),
            ]),
            h('button', {
              key: 'help',
              type: 'button',
              className: 'tb-btn tb-btn-ghost tb-btn-sm',
              'aria-expanded': showHelp,
              'aria-controls': 'tb-help-panel',
              'aria-label': t('helpButton'),
              title: t('helpButton'),
              onClick: () => setShowHelp(!showHelp),
            }, [
              h(IconHelp, { key: 'icon', size: 13 }),
              h('span', { key: 'label' }, t('helpButton')),
            ]),
            githubAvailableAny ? h('button', {
              key: 'auto-issues',
              type: 'button',
              className: 'tb-btn tb-btn-ghost tb-btn-sm tb-toggle',
              'aria-pressed': autoIssues,
              title: t('autoIssuesHint'),
              disabled: board.settingsBusy,
              onClick: () => { void board.toggleAutoIssues(); },
            }, [
              board.settingsBusy
                ? h(Spinner, { key: 'spinner' })
                : h('span', { key: 'dot', className: 'tb-toggle-dot', 'aria-hidden': 'true' }),
              h('span', { key: 'label' }, t('autoIssues')),
            ]) : null,
            h('button', {
              key: 'refresh',
              type: 'button',
              className: 'tb-btn',
              'aria-label': t('refresh'),
              title: t('refresh'),
              disabled: board.refreshing,
              onClick: () => { void board.refresh(); },
            }, board.refreshing ? h(Spinner) : h(IconRefresh, { size: 14 })),
          ]),
        ]),
        h('div', { key: 'body', className: 'tb-body' }, [
          snapshot ? h(ProjectRail, {
            key: 'rail',
            t,
            projects,
            counts,
            selected: board.projectId,
            onSelect: board.selectProject,
            scopeHint: board.projectId === ALL_PROJECTS ? t('scopeHint') : null,
          }) : null,
          h('section', { key: 'tasks', className: 'tb-tasks' }, content),
        ]),
        h('footer', { key: 'footer', className: 'tb-footer' }, [
          h('span', { key: 'hint', className: 'tb-footer-hint' }, t('hint')),
          snapshot ? h('span', {
            key: 'path',
            className: 'tb-state-path',
            title: t('statePathHint', { path: snapshot.statePath }),
          }, snapshot.statePath) : null,
        ]),
      ]);
    }

    // ---- Styles (one <style> element rendered by the page; tokens only) -----
    const STYLE = `
.tb-page{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;height:100%;box-sizing:border-box;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
.tb-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.tb-heading{display:flex;align-items:center;gap:10px;min-width:0}
.tb-heading-icon{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary)}
.tb-heading-text{display:flex;flex-direction:column;gap:1px;min-width:0}
.tb-title{margin:0;font-size:15px;font-weight:600;line-height:1.3;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-subtitle{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-actions{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap}
.tb-btn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13px;line-height:1.3;padding:5px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap}
.tb-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.tb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-btn:disabled{opacity:.55;cursor:default}
.tb-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-weight:500}
.tb-btn-primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);opacity:.92}
.tb-btn-ghost{background:none;border-color:transparent;color:var(--dsw-alias-label-secondary)}
.tb-btn-ghost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tb-icon-btn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border-radius:6px;border:1px solid transparent;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tb-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-danger:hover{color:var(--dsw-alias-state-error-primary)}
.tb-body{display:flex;flex:1 1 auto;min-height:0}
.tb-rail{display:flex;flex-direction:column;gap:2px;flex:none;width:200px;padding:10px 8px;overflow-y:auto;box-sizing:border-box;background:var(--dsw-specific-sidebar-fill);border-right:1px solid var(--dsw-alias-border-l1)}
.tb-rail-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:6px 8px;border-radius:8px;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.tb-rail-item:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.tb-rail-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
.tb-rail-item-active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:500}
.tb-rail-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-count{flex:none;min-width:20px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:17px;text-align:center;font-variant-numeric:tabular-nums}
.tb-rail-item-active .tb-count{background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary)}
.tb-scope-hint{position:sticky;bottom:0;margin:auto 0 0;padding:8px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-specific-sidebar-fill);font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-tasks{display:flex;flex-direction:column;gap:12px;flex:1 1 auto;min-width:0;padding:14px 16px 16px;overflow-y:auto;box-sizing:border-box}
.tb-add{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap}
.tb-input{flex:1 1 auto;min-width:160px;box-sizing:border-box;font:inherit;font-size:13px;padding:7px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.tb-input::placeholder{color:var(--dsw-alias-label-secondary)}
.tb-input:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}
.tb-details-input{flex:1 1 100%;min-height:88px;max-height:240px;resize:vertical;line-height:1.4}

.tb-details-row{display:flex;flex:1 1 100%;align-items:flex-start;gap:6px;min-width:0}
.tb-details-row .tb-details-input{flex:1 1 auto;min-width:0;max-height:240px}
.tb-voice-wrap{display:flex;flex-direction:column;align-items:center;gap:3px;flex:none;width:180px}
.tb-mic-btn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:32px;height:32px;box-sizing:border-box;padding:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-mic-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.tb-mic-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-mic-btn:disabled{opacity:.55;cursor:default}
.tb-mic-btn.tb-mic-active{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);animation:tb-mic-pulse 1.2s ease-in-out infinite}
.tb-voice-status{font-size:10px;line-height:1.25;text-align:center;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
@keyframes tb-mic-pulse{0%,100%{opacity:1}50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.tb-mic-btn.tb-mic-active{animation:none}}
.tb-select{flex:none;max-width:190px;font:inherit;font-size:13px;padding:7px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
.tb-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-workflow-select{max-width:132px}
.tb-file-input{display:none}
.tb-attach-row{display:flex;flex:1 1 100%;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.tb-attach-btn{flex:none}
.tb-attach-list{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0;padding:0;list-style:none;min-width:0}
.tb-attach-chip{display:inline-flex;align-items:center;gap:6px;max-width:240px;min-width:0;padding:2px 4px 2px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-attach-chip[data-status="error"]{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.tb-attach-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-attach-remove{display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1;cursor:pointer}
.tb-attach-remove:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tb-attach-remove:disabled{opacity:.55;cursor:default}
.tb-attach-note{flex:1 1 100%;margin:0;font-size:11px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.tb-model-group{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:nowrap}
.tb-model-select{max-width:240px}
.tb-effort-select{max-width:190px}
.tb-model-chip,.tb-files-chip{display:inline-block;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);vertical-align:middle}
.tb-filters{display:flex;align-items:center;gap:6px;flex:none}
.tb-filter{font:inherit;font-size:12px;line-height:1.3;padding:3px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-filter:hover{color:var(--dsw-alias-label-primary)}
.tb-filter:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-filter-active{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:500}
.tb-error{display:flex;align-items:center;gap:10px;flex:none;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-error-primary);font-size:12px}
.tb-error-text{min-width:0;overflow-wrap:anywhere}
.tb-list{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;list-style:none}
.tb-group{display:flex;flex-direction:column;gap:4px;flex:none}
.tb-group-head{display:flex;align-items:center;gap:8px;margin:4px 0 0;padding:0 2px;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;text-align:left}
button.tb-group-head{cursor:pointer}
button.tb-group-head:hover{color:var(--dsw-alias-label-primary)}
button.tb-group-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;border-radius:4px}
.tb-group-count{font-weight:500;letter-spacing:0;text-transform:none;font-variant-numeric:tabular-nums}
.tb-chevron{display:inline-flex;transition:transform .12s ease}
.tb-chevron-open{transform:rotate(90deg)}
.tb-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:5px 8px;border-radius:8px;border:1px solid transparent}
.tb-row:hover{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l1)}
.tb-row:focus-within{border-color:var(--dsw-alias-border-l1)}
.tb-row-done .tb-row-title-btn,.tb-row-done .tb-inline-input{color:var(--dsw-alias-label-secondary);text-decoration:line-through}
.tb-check{flex:none;width:15px;height:15px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.tb-play{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;padding:0;border:0;border-radius:6px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-play:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.tb-play:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-play[aria-pressed="true"]{color:var(--dsw-alias-state-success-primary)}
.tb-row-main{display:flex;flex-direction:column;gap:1px;flex:1 1 200px;min-width:0}
.tb-row-title-btn{display:block;width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:13px;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:text}
.tb-row-title-btn:hover{color:var(--dsw-alias-brand-primary)}
.tb-row-title-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:3px}
.tb-inline-input{flex:1 1 auto;min-width:40px;padding:1px 6px;font-size:13px}
.tb-row-project{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-row-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.tb-row-tools{display:flex;align-items:center;gap:2px;flex:none;flex-wrap:wrap;justify-content:flex-end;margin-left:auto}
.tb-btn-sm{padding:3px 8px;font-size:12px;line-height:1.3;gap:4px}
.tb-session-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-session-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.tb-session-chip[data-state="running"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-session-chip[data-state="running"] .tb-session-dot{background:var(--dsw-alias-state-success-primary)}
.tb-session-chip[data-state="waiting"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.tb-session-chip[data-state="waiting"] .tb-session-dot{background:var(--dsw-alias-state-warn-primary)}
.tb-session-chip[data-state="idle"] .tb-session-dot{background:var(--dsw-alias-state-idle-primary)}
.tb-test{flex:none;max-width:220px;font-size:10px;line-height:1.3;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-test[data-result="pass"]{color:var(--dsw-alias-state-success-primary)}
.tb-test[data-result="fail"]{color:var(--dsw-alias-state-error-primary)}
.tb-test-btn{width:22px;height:22px}
.tb-test-btn-pass:hover{color:var(--dsw-alias-state-success-primary)}
.tb-test-btn-fail:hover{color:var(--dsw-alias-state-error-primary)}
.tb-issue{display:inline-flex;align-items:center;gap:4px;flex:none;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-issue-link{color:var(--dsw-alias-brand-primary);text-decoration:none;font-weight:500}
.tb-issue-link:hover{text-decoration:underline}
.tb-issue-state{color:var(--dsw-alias-label-secondary)}
.tb-issue-closed .tb-issue-link{color:var(--dsw-alias-label-secondary)}
.tb-issue-error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-issue-creating{color:var(--dsw-alias-label-secondary)}
.tb-issue-create{font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px dashed var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-issue-create:hover:not(:disabled){color:var(--dsw-alias-label-primary)}
.tb-issue-create:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-issue-create:disabled{opacity:.55;cursor:default}
.tb-pr{display:inline-flex;align-items:center;gap:4px;flex:none;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-pr-link{color:var(--dsw-alias-brand-primary);text-decoration:none;font-weight:500}
.tb-pr-link:hover{text-decoration:underline}
.tb-pr-ci{font-size:10px}
.tb-pr-ci[data-ci="success"]{color:var(--dsw-alias-state-success-primary)}
.tb-pr-ci[data-ci="failure"]{color:var(--dsw-alias-state-error-primary)}
.tb-pr-ci[data-ci="pending"]{color:var(--dsw-alias-state-warn-primary)}
.tb-gate{flex:1 1 100%;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:8px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-warn-primary);font-size:12px}
.tb-gate-text{min-width:0;overflow-wrap:anywhere;flex:1 1 220px}
.tb-test-btn-visual{color:var(--dsw-alias-brand-primary)}
.tb-mode-badge{flex:none;font-size:10px;font-weight:500;letter-spacing:.05em;text-transform:uppercase;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.tb-mode-badge[data-mode="pm"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-mode-badge[data-mode="release"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.tb-verdict-badge{flex:none;font-size:10px;font-weight:600;letter-spacing:.04em;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.tb-verdict-badge[data-verdict="ready"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-verdict-badge[data-verdict="nearly"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.tb-verdict-badge[data-verdict="not_ready"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-toggle[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-toggle-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.45}
.tb-toggle[aria-pressed="true"] .tb-toggle-dot{background:var(--dsw-alias-state-success-primary);opacity:1}
.tb-notice{display:flex;align-items:center;gap:8px;flex:none;position:sticky;top:0;z-index:4;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-state-success-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-success-primary);font-size:12px}
.tb-priority{flex:none;font:inherit;font-size:11px;line-height:1.2;padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-priority:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-priority:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-priority[data-priority="high"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-priority[data-priority="low"]{color:var(--dsw-alias-state-idle-primary)}
.tb-priority-static{cursor:default}
.tb-workflow-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-workflow-chip:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-workflow-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-workflow-chip:disabled{opacity:.55;cursor:default}
.tb-workflow-chip[data-workflow="deep"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-workflow-chip[data-workflow="quick"]{color:var(--dsw-alias-state-idle-primary)}
.tb-lane-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-lane-chip:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-lane-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-lane-chip:disabled{opacity:.55;cursor:default}
.tb-lane-chip[data-source="user"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-lane-user-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-lane-select{max-width:132px}
.tb-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;flex:1 1 auto;padding:40px 16px;text-align:center;color:var(--dsw-alias-label-secondary)}
.tb-empty-art{display:inline-flex;color:var(--dsw-alias-label-secondary);opacity:.6}
.tb-empty-title{margin:0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tb-empty-body{margin:0;max-width:420px;font-size:13px}
.tb-empty .tb-btn{margin-top:4px}
.tb-loading{display:flex;align-items:center;justify-content:center;gap:8px;flex:1 1 auto;padding:40px;color:var(--dsw-alias-label-secondary)}
.tb-audit-running{display:flex;align-items:center;gap:8px;flex:none;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px}
.tb-backlog{display:flex;flex-direction:column;flex:none;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.tb-backlog-head{display:flex;align-items:center;gap:8px;width:100%;padding:9px 12px;border:0;background:transparent;text-align:left;cursor:pointer;color:var(--dsw-alias-label-primary)}
.tb-backlog-head:hover{background:var(--dsw-alias-bg-layer-2)}
.tb-backlog-chevron{width:12px;color:var(--dsw-alias-label-secondary);font-size:11px}
.tb-backlog-heading{font-size:13px;font-weight:600}
.tb-backlog-counts{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.tb-backlog-hint{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-backlog-body{display:flex;flex-direction:column;gap:6px;padding:0 12px 10px}
.tb-backlog-tabs{display:flex;gap:6px;flex-wrap:wrap}
.tb-backlog-tab{padding:3px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;cursor:pointer}
.tb-backlog-tab[data-active="true"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.tb-backlog-list{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none;max-height:320px;overflow:auto}
.tb-backlog-limit{display:flex;align-items:center;gap:7px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-backlog-limit-label{font-size:11px}
.tb-backlog-limit-select{height:22px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:11px}
.tb-backlog-limit-hint{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8}
.tb-backlog-empty{margin:2px 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-backlog-row{display:flex;flex-direction:column;gap:5px;padding:8px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.tb-backlog-row-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.tb-backlog-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);min-width:0;overflow-wrap:anywhere}
.tb-backlog-reason{margin:0;font-size:11px;line-height:1.35;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tb-backlog-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-backlog-meta{font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-backlog-task{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}
.tb-backlog-status{font-size:10px;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
.tb-audit-card{display:flex;flex-direction:column;gap:10px;flex:none;padding:12px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-audit-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-audit-title{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tb-audit-meta{font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-audit-summary{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-audit-actions{display:flex;justify-content:flex-end;margin-top:2px}
.tb-analysis-filtered{margin:0;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.tb-suggestions{display:flex;flex-direction:column;gap:0;margin:0;padding:0;list-style:none}
.tb-suggestion{display:flex;flex-direction:column;gap:5px;padding:10px 0 0;border-top:1px solid var(--dsw-alias-border-l1)}
.tb-suggestion + .tb-suggestion{margin-top:10px}
.tb-suggestion-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.tb-suggestion-title{flex:1 1 240px;min-width:0;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.tb-kind{flex:none;font-size:10px;font-weight:500;letter-spacing:.05em;text-transform:uppercase;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.tb-kind[data-kind="missing"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.tb-kind[data-kind="improve"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-suggestion-reason{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-suggestion-foot{display:flex;align-items:center;gap:6px}
.tb-suggestion-done{font-size:11px;color:var(--dsw-alias-state-success-primary)}
.tb-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;padding:8px 16px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-footer-hint{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-state-path{flex:none;max-width:46%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px}
.tb-toolbar{display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap}
.tb-search{flex:1 1 220px;min-width:140px;max-width:320px}
.tb-priority-filter{max-width:170px}
.tb-sort{margin-left:auto}
.tb-dod-chip{flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-dod-chip:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-dod-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-dod-chip[data-complete="true"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-plan-chip{flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-brand-primary);background:none;color:var(--dsw-alias-brand-primary);white-space:nowrap}
.tb-plan-chip[data-approved="true"]{border-style:solid}
.tb-plan-state{flex:none;font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-plan-state-approved{color:var(--dsw-alias-brand-primary)}
.tb-goal-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-goal-chip[data-phase="active"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-goal-chip[data-phase="complete"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-goal-chip[data-phase="blocked"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-goal-chip[data-phase="paused"]{border-style:dashed}
.tb-dod{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-dod-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.tb-dod-heading{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-dod-list{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;list-style:none}
.tb-dod-item{display:flex;align-items:center;gap:8px}
.tb-dod-check{flex:none;width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.tb-dod-text{flex:1 1 auto;min-width:0;font-size:12px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-dod-text-done{color:var(--dsw-alias-label-secondary);text-decoration:line-through}
.tb-dod-remove{width:20px;height:20px}
.tb-dod-add{display:flex;align-items:center;gap:6px}
.tb-dod-input{min-width:120px;padding:4px 8px;font-size:12px}
.tb-summary-chip{flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-summary-chip:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-summary-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-summary-generate{flex:none}
.tb-summary{flex:1 1 100%;display:flex;flex-direction:column;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-summary-section{display:flex;flex-direction:column;gap:2px;min-width:0}
.tb-summary-label{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-summary-text{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-summary-list{margin:0;padding:0 0 0 18px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-summary-list-ordered{list-style:decimal}
.tb-summary-item{margin:2px 0 0;overflow-wrap:anywhere}
.tb-summary-item:first-child{margin-top:0}
.tb-summary-shot{font-size:12px;color:var(--dsw-alias-brand-primary);text-decoration:none;overflow-wrap:anywhere}
.tb-summary-shot:hover{text-decoration:underline}
.tb-summary-shot:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-summary-shot-text{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-verdict-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-verdict-chip:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-verdict-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-verdict-chip[data-result="pass"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-verdict-chip[data-result="fail"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-verdict-chip[data-result="missing"]{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);cursor:default;opacity:.75}
.tb-verdict-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-verdict-panel{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-verdict-panel-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-verdict-result{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.tb-verdict-result[data-result="pass"]{color:var(--dsw-alias-state-success-primary)}
.tb-verdict-result[data-result="fail"]{color:var(--dsw-alias-state-error-primary)}
.tb-verdict-time{font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-verdict-section{display:flex;flex-direction:column;gap:2px;min-width:0}
.tb-verdict-label{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-verdict-note{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-verdict-meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary)}
.tb-verdict-sha{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
.tb-guard-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-guard-chip:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-guard-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-guard-chip[data-result="pass"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-guard-chip[data-result="fail"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-guard-chip[data-result="missing"]{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);cursor:default;opacity:.75}
.tb-guard-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-guard-panel{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;max-height:min(38vh,300px);overflow-y:auto;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-guard-panel-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none}
.tb-guard-result{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.tb-guard-result[data-result="pass"]{color:var(--dsw-alias-state-success-primary)}
.tb-guard-result[data-result="fail"]{color:var(--dsw-alias-state-error-primary)}
.tb-guard-time{font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-guard-section{display:flex;flex-direction:column;gap:2px;min-width:0}
.tb-guard-label{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-guard-checks{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.tb-guard-check{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0;font-size:12px}
.tb-guard-check-name{flex:1 1 160px;min-width:0;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-guard-check-result{flex:none;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.tb-guard-check-result[data-result="pass"]{color:var(--dsw-alias-state-success-primary)}
.tb-guard-check-result[data-result="fail"]{color:var(--dsw-alias-state-error-primary)}
.tb-guard-check-note{flex:1 1 100%;margin:0;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-guard-note{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-guard-meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary)}
.tb-guard-by{overflow-wrap:anywhere}
.tb-merge-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-merge-chip:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-merge-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-merge-chip:disabled{opacity:.7;cursor:default}
.tb-merge-chip[data-state="ready"]{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.tb-merge-chip[data-state="not-ready"]{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.tb-merge-chip[data-state="no-pr"]{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l2)}
.tb-merge-chip[data-state="error"]{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-merge-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-merge-panel{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;max-height:min(38vh,300px);overflow-y:auto;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-merge-panel-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.tb-merge-result{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap}
.tb-merge-result[data-state="ready"]{color:var(--dsw-alias-state-success-primary)}
.tb-merge-result[data-state="not-ready"]{color:var(--dsw-alias-state-warn-primary)}
.tb-merge-result[data-state="no-pr"]{color:var(--dsw-alias-label-secondary)}
.tb-merge-meta-list{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.tb-merge-routine{flex:none;font-size:9px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.tb-merge-meta{font-size:10px;color:var(--dsw-alias-label-secondary)}
.tb-merge-row{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0;font-size:12px}
.tb-merge-label{flex:none;font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-merge-pr{min-width:0;color:var(--dsw-alias-brand-primary);text-decoration:none;font-weight:500;overflow-wrap:anywhere}
a.tb-merge-pr:hover{text-decoration:underline}
a.tb-merge-pr:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-merge-title{min-width:0;flex:1 1 180px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-merge-ci{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-merge-ci[data-ci="success"]{color:var(--dsw-alias-state-success-primary)}
.tb-merge-ci[data-ci="failure"]{color:var(--dsw-alias-state-error-primary)}
.tb-merge-ci[data-ci="pending"]{color:var(--dsw-alias-state-warn-primary)}
.tb-merge-reasons{display:flex;flex-direction:column;gap:2px;min-width:0}
.tb-merge-reason-list{display:flex;flex-direction:column;gap:2px;margin:0;padding:0 0 0 16px;list-style:disc;font-size:12px;color:var(--dsw-alias-label-primary)}
.tb-merge-reason{margin:0;overflow-wrap:anywhere}
.tb-merge-nopr{font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-merge-state{font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-merge-error{font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.tb-merge-group-chip{display:inline-flex;align-items:center;flex:none;max-width:180px;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:none;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
.tb-merge-group-chip[data-empty="true"]{border-style:dashed;color:var(--dsw-alias-label-secondary)}
.tb-merge-group-panel{flex:none;display:flex;flex-direction:column;gap:6px;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.tb-merge-group{flex:none;display:flex;flex-direction:column;gap:4px;min-width:0;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.tb-merge-group-head{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0}
.tb-merge-group-name{min-width:0;flex:1 1 120px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-merge-group-state{flex:none;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-state-warn-primary)}
.tb-merge-group-state[data-ready="true"]{color:var(--dsw-alias-state-success-primary)}
.tb-merge-group-tasks{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none;font-size:12px;color:var(--dsw-alias-label-primary);max-height:min(26vh,180px);overflow-y:auto;overscroll-behavior:contain}
.tb-merge-group-task{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0;margin:0;overflow-wrap:anywhere}
.tb-merge-group-order{flex:none;font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.tb-merge-group-marker{flex:none;font-size:10px;line-height:16px;font-weight:600;color:var(--dsw-alias-state-warn-primary)}
.tb-merge-group-marker[data-ready="true"]{color:var(--dsw-alias-state-success-primary)}
.tb-merge-group-task-title{flex:1 1 150px;min-width:0;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-merge-group-task-status{flex:none;font-size:10px;line-height:16px;padding:0 5px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-merge-group-reasons{flex:1 1 100%;display:flex;flex-direction:column;gap:2px;margin:0;padding:0 0 0 14px;list-style:disc;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.tb-merge-group-input{flex:0 1 180px;min-width:140px;max-width:220px}
.tb-merge-group-editor{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.tb-merge-group-editor-input{flex:1 1 140px;min-width:120px;max-width:220px;padding:4px 8px;font-size:12px}
.tb-merge-group-save,.tb-merge-group-clear{flex:none}
.tb-worktree-chip{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);cursor:pointer;white-space:nowrap}
.tb-worktree-chip:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.tb-worktree-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-worktree-chip-shared{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);cursor:default;opacity:.8}
.tb-worktree-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-worktree-panel{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;max-height:min(38vh,300px);overflow-y:auto;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-worktree-panel-head{display:flex;align-items:center;gap:6px;flex:none;color:var(--dsw-alias-brand-primary)}
.tb-worktree-panel-title{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-worktree-meta{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.tb-worktree-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-context-btn{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-context-btn:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-context-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-context-btn[data-empty="true"]{border-style:dashed}
.tb-context-btn[aria-expanded="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-context-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-task-context{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;max-height:min(38vh,300px);overflow-y:auto;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-task-context-head{display:flex;align-items:center;gap:8px;flex:none}
.tb-task-context-heading{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-task-context-close{margin-left:auto}
.tb-task-context-text{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-task-context-note{font-size:10px;line-height:1.3;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-task-context-empty{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-task-context-state{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-task-context-error{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px}
.tb-task-context-error-text{min-width:0;flex:1 1 220px;overflow-wrap:anywhere}
.tb-task-context-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-details-editor{display:flex;flex-direction:column;gap:6px;min-width:0}
.tb-details-head{display:flex;align-items:center;gap:8px;flex:none}
.tb-details-heading{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-details-close{margin-left:auto}
.tb-details-textarea{width:100%;box-sizing:border-box;flex:1 1 auto;min-height:150px;max-height:360px;resize:vertical;line-height:1.45}
.tb-details-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-details-save,.tb-details-clear,.tb-details-edit{flex:none}
.tb-plan-task{flex:none}
.tb-details-error{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}
.tb-worklog-btn{display:inline-flex;align-items:center;gap:4px;flex:none;font:inherit;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.tb-worklog-btn:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-worklog-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-worklog-btn[data-empty="true"]{border-style:dashed}
.tb-worklog-btn[aria-expanded="true"]{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tb-worklog-dot{flex:none;width:5px;height:5px;border-radius:50%;background:currentColor}
.tb-worklog{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-worklog-head{display:flex;align-items:center;gap:8px;flex:none}
.tb-worklog-heading{font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-worklog-count{font-size:10px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.tb-worklog-close{margin-left:auto}
.tb-worklog-list{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none;max-height:min(30vh,220px);overflow-y:auto;overscroll-behavior:contain}
.tb-worklog-entry{display:flex;flex-direction:column;gap:2px;min-width:0;padding:5px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.tb-worklog-entry-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary)}
.tb-worklog-time{flex:none;font-variant-numeric:tabular-nums}
.tb-worklog-by{min-width:0;overflow-wrap:anywhere}
.tb-worklog-text{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.tb-worklog-empty{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-worklog-error{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px}
.tb-worklog-error-text{min-width:0;flex:1 1 220px;overflow-wrap:anywhere}
.tb-worklog-add{display:flex;align-items:center;gap:6px;flex:none}
.tb-worklog-input{min-width:120px;padding:4px 8px;font-size:12px}
.tb-worklog-submit{flex:none}
.tb-worklog-limit{font-size:10px;line-height:1.3;color:var(--dsw-alias-label-secondary)}
.tb-due-wrap{display:inline-flex;align-items:center;gap:4px;flex:none}
.tb-date-input{width:116px;box-sizing:border-box;font:inherit;font-size:10px;line-height:1.3;padding:0 4px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}
.tb-date-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-due{flex:none;font-size:10px;line-height:16px;padding:0 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-due-overdue{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.tb-metrics{display:flex;flex-direction:column;gap:10px;flex:none;padding:12px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-metrics-setting{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-metrics-setting-label{white-space:nowrap}
.tb-metrics-select{font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 6px}
.tb-metrics-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-metrics-title{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tb-metrics-error{flex:1 1 200px;min-width:0;font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.tb-metrics-close{margin-left:auto}
.tb-metrics-totals{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.tb-metrics-chip{display:inline-flex;align-items:center;gap:5px;font-size:11px;line-height:18px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-metrics-chip-value{font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.tb-metrics-chip[data-tone="error"]{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.tb-metrics-chip[data-tone="error"] .tb-metrics-chip-value{color:var(--dsw-alias-state-error-primary)}
.tb-metrics-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:4px 16px}
.tb-metrics-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12px}
.tb-metrics-label{min-width:0;color:var(--dsw-alias-label-secondary)}
.tb-metrics-value{flex:none;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.tb-metrics-projects{display:flex;flex-direction:column;gap:4px}
.tb-metrics-subtitle{margin:0;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-metrics-project-list{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;list-style:none}
.tb-metrics-project{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.tb-metrics-project-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.tb-metrics-project-counts{flex:none;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.tb-metrics-week{display:flex;flex-direction:column;gap:4px}
.tb-metrics-bars{display:flex;align-items:flex-end;gap:4px;height:42px}
.tb-metrics-bar{display:flex;align-items:flex-end;flex:1 1 0;height:100%;min-width:8px;overflow:hidden;border-radius:4px;background:var(--dsw-alias-bg-layer-2)}
.tb-metrics-bar-fill{display:block;width:100%;min-height:2px;border-radius:4px;background:var(--dsw-alias-brand-primary)}
.tb-metrics-empty{font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-metrics-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-mesh{display:flex;flex-direction:column;gap:10px;flex:none;max-height:min(70vh,560px);overflow-y:auto;padding:12px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-mesh-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-mesh-title{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tb-mesh-error{flex:1 1 200px;min-width:0;font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.tb-mesh-close{margin-left:auto}
.tb-mesh-section{display:flex;flex-direction:column;gap:4px;min-height:0}
.tb-mesh-subtitle{margin:0;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}
.tb-mesh-lane-list{display:flex;flex-direction:column;gap:0;max-height:min(38vh,300px);margin:0;padding:0;overflow-y:auto;list-style:none}
.tb-mesh-lane{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:4px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.tb-mesh-lane:first-child{border-top:0}
.tb-mesh-lane-name{flex:0 0 88px;min-width:0;font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-mesh-counts{display:inline-flex;align-items:center;gap:3px;flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.tb-mesh-count{min-width:14px;text-align:center}
.tb-mesh-count[data-kind="done"]{color:var(--dsw-alias-label-primary)}
.tb-mesh-sep{color:var(--dsw-alias-border-l2)}
.tb-mesh-cluster{display:inline-flex;align-items:center;gap:5px;flex:none;max-width:100%;min-width:0}
.tb-mesh-cluster-label{font-size:9px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tb-mesh-values{display:inline-flex;align-items:center;gap:7px;flex:none;font-size:10px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.tb-mesh-vcount{display:inline-flex;align-items:center;gap:3px}
.tb-mesh-vcount[data-result="pass"]{color:var(--dsw-alias-state-success-primary)}
.tb-mesh-vcount[data-result="fail"]{color:var(--dsw-alias-state-error-primary)}
.tb-mesh-vcount[data-result="missing"]{color:var(--dsw-alias-label-secondary);opacity:.8}
.tb-mesh-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
.tb-mesh-bar{flex:1 1 80px;min-width:60px;height:6px;overflow:hidden;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.tb-mesh-bar-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary)}
.tb-mesh-workflow{flex:none}
.tb-mesh-workflow-list{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tb-mesh-workflow-item{display:inline-flex;align-items:center;gap:5px;line-height:18px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary)}
.tb-mesh-workflow-item[data-workflow="deep"]{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-mesh-workflow-value{font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.tb-mesh-health{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-mesh-outcome{margin:0;font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-mesh-health-pass{color:var(--dsw-alias-label-primary)}
.tb-mesh-state{display:flex;align-items:center;gap:8px;padding:6px 2px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-digest-badge{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tb-continue-search-row{display:flex;min-width:0}
.tb-continue-search{width:100%}
.tb-continue{display:flex;flex-direction:column;gap:8px;flex:none;max-height:min(52vh,420px);padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-continue-head{display:flex;align-items:flex-start;gap:8px;flex:none}
.tb-continue-titles{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.tb-continue-title{margin:0;font-size:13px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary)}
.tb-continue-for{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-continue-close{margin-left:auto}
.tb-continue-state{display:flex;align-items:center;gap:8px;flex:none;padding:6px 2px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-continue-error{color:var(--dsw-alias-state-error-primary);flex-wrap:wrap}
.tb-continue-error-text{min-width:0;flex:1 1 220px;overflow-wrap:anywhere}
.tb-continue-action-error{flex:none;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:12px;overflow-wrap:anywhere}
.tb-continue-list{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-height:0;max-height:min(40vh,300px);margin:0;padding:0;overflow-y:auto;list-style:none}
.tb-continue-item{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid transparent;border-radius:8px;background:none;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.tb-continue-item:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1)}
.tb-continue-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.tb-continue-item:disabled{opacity:.6;cursor:default}
.tb-continue-item-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.tb-continue-item-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.tb-continue-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;font-size:10px;color:var(--dsw-alias-label-secondary)}
.tb-continue-time{flex:none}
.tb-continue-running{display:inline-flex;align-items:center;gap:4px;flex:none;color:var(--dsw-alias-state-success-primary)}
.tb-continue-running-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
.tb-continue-cwd{display:inline-block;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-secondary)}
.tb-continue-linked{font-size:10px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-continue-foot{display:flex;align-items:center;gap:8px;flex:none;padding-top:2px}
.tb-continue-btn:hover:not(:disabled){color:var(--dsw-alias-brand-primary)}
.tb-update-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;flex:none;padding:9px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-update-text{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tb-update-hint,.tb-update-status{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-help-update{display:flex;flex-direction:column;gap:6px;min-width:0;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}
.tb-update-help-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.tb-help{display:flex;flex-direction:column;gap:10px;flex:none;max-height:min(52vh,420px);overflow-y:auto;padding:12px 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tb-help-head{display:flex;align-items:center;gap:8px;min-width:0}
.tb-help-title{margin:0;font-size:13px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-help-close{margin-left:auto}
.tb-help-intro{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.tb-help-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px}
.tb-help-section{display:flex;flex-direction:column;gap:2px;min-width:0}
.tb-help-section-title{margin:0;font-size:12px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary)}
.tb-help-body{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tb-spinner{flex:none;width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:tb-spin .8s linear infinite}
.tb-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
@keyframes tb-spin{to{transform:rotate(360deg)}}
@media (max-width:640px){.tb-help-grid{grid-template-columns:minmax(0,1fr)}.tb-mesh-lane-name{flex-basis:100%}.tb-mesh-cluster{flex:1 1 100%}.tb-mesh-bar{flex-basis:100%}}
@media (prefers-reduced-motion:reduce){.tb-spinner{animation:none}.tb-chevron{transition:none}}
`;

    // ---- Registration -------------------------------------------------------
    return {
      inject: ['slots', 'locale', 'remote'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { en, zh, ru }),
          'task-board: locale dictionaries',
        );
        const t = ctx.locale.bind(NS);
        // The Voice input client owns a nested `remote.speech` service. Inject
        // it optionally so the Task Board keeps working when that plugin is
        // disabled, while the details microphone can use the same DSH Remote
        // as the conversation composer.
        let speech = null;
        let sessionRemote = null;
        // Match the Voice input plugin's own client injection: `inject` waits
        // for the nested Remote and owns its cleanup. The board re-renders
        // once the optional remote appears, so a mic shown before activation
        // becomes enabled without a page reload.
        ctx.inject(['remote.speech'], (scope) => {
          speech = scope.remote.speech || null;
          return () => { speech = null; };
        });
        // The model catalog is optional: a window without the session Remote
        // still creates tasks, it just disables the model picker.
        ctx.inject(['remote.session'], (scope) => {
          sessionRemote = scope.remote.session || null;
          return () => { sessionRemote = null; };
        });
        const source = createBoardSource(ctx, () => speech, () => sessionRemote);

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_KEY,
          order: 20,
          locale: NS,
          label: () => t('panel'),
        }, TaskBoardIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_KEY,
          locale: NS,
          inject: () => ({ source }),
        }, TaskBoardPage));
      },
    };
  },
});
