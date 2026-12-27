# Task Board for DeepSeek Harness

A project-aware task board in the DeepSeek Harness sidebar. It keeps the work visible, gives each task a workflow and a definition of done, records verification, and makes the model run the checks before a task closes.

![Task board with sample projects and task rows](docs/task-board.png)

> The screenshots use a fictional sample workspace. No personal projects or task data are included.

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

**Category:** Workflow & Automation. **Compatible with:** DeepSeek Harness `>= 0.3.0-rc.1`, including 0.4 (Web/Desktop profile); the Computer Use check follows the host's permissions. **License:** MIT.

## Why it exists

Coding agents are good at editing; they are less reliable at remembering what "done" means, what was already tried, and whether the change was verified on the real surface. Task Board puts that operating contract next to the work:

- a task is a durable row, not a prompt you have to repeat;
- each chat starts with the task, its details, its work log and the project's rules;
- a review gate makes an independent reviewer check the change;
- a lane guard and verification record make "done" mean evidence, not a claim;
- a post-implementation app check tells the agent when Computer Use is actually needed.

## Features

- **Projects and tasks** — group work by DeepSeek Harness workspace, or keep it in Inbox. Search, filter, priorities and due dates stay in one place.
- **Workflow modes** — `quick`, `standard` and `deep` each give the task chat a different, bounded playbook.
- **Plan gate and goal** — a Standard/Deep task must have an approved plan before code: the chat records a plan and stops, the user approves it in the task context (or replies in chat and the agent records `approved:true`), and only then is the DSH goal armed. The goal continues the session in rounds until the task is done. Quick tasks skip both; an existing chat gets **Plan this task**. DSH plan mode is best-effort; the brief's plan gate is authoritative.
- **Lanes** — `general`, `backend`, `frontend`, `docs`, `security`, `data` and `infra`; a create without a lane is auto-triaged.
- **Details with voice input** — a separate field up to 12,000 characters, with a microphone that uses the installed DSH Voice input plugin; the transcript is inserted into the editable field.
- **Files and model at creation** — attach images and other files to a new task; Start chat delivers them with the brief (images as model-visible content, other files as durable read-only copies). Model and Effort sit side by side in the Add form; Effort stays disabled until you pick a model with effort levels. The optional choice applies to the first task chat. The selection is the same Host selection the composer uses, so it also becomes the default for new chats; Continue keeps the warmed session as it is.
- **Work log** — a compact, append-only record of decisions and next actions. The newest entries travel into the next task brief; the full log stays on the task.
- **AI audits** — scope audit, PM backlog review and production-release readiness. Each calls the model only when you ask.
- **Voice-dictated details** — the Details field has a microphone for DSH speech-to-text; recognition preferences and provider preparation live in the existing Voice input plugin. If voice input is disabled or not ready, the microphone stays disabled and says why.
- **Review and guard gates** — before done, the task chat must get an independent `record_verdict` and a lane `record_guard` when those gates are enabled.
- **Verification record** — automated, manual or visual results with a note; the completion summary captures what changed and what remains risky.
- **Merged bump PRs auto-close** — an auto-created CI card for a Dependabot/Renovate or bot-authored dependency-bump PR links the landed merge commit (`task.commit`) and closes on the next GitHub reconcile once the PR has merged into `main` and the commit is on `origin/main`. Human red-CI cards stay open; unrelated base branches and unlanded commits are ignored.
- **Worktrees** — a task chat for a Git project runs in its own worktree and `task/<id>` branch instead of touching your checkout.
- **Agent Teams** — task chats can start with the shared team board enabled; teammates can work on independent slices.
- **Computer Use after implementation** — the agent inspects the diff; if the change affects buttons, forms, menus, dialogs, navigation, sign-in/out or another in-app action, it drives the running build with Computer Use and records a `visual` test. A frontend lane alone is not a trigger.
- **Merge groups and readiness** — group tasks that must land together; readiness is read-only. The plugin does not auto-merge.

![Task context and details](docs/task-context.png)

![Metrics and automation switches](docs/task-metrics.png)

## Install

The canonical one-command install is `dsh plugin --profile web add @inajaf/dsh-task-board`; the source,
tarball and Discover paths below are equivalent install paths for the same package.
Use `desktop` instead of `web` only when that is your profile name.

### From the Discover index

The repository publishes a small index for the **Discover** tab. Enable the experimental
**Custom plugin indexes** bundle, open **Plugins → Discover → Add index source**, and use:

```text
https://cdn.jsdelivr.net/gh/inajaf/dsh-task-board@dcd22a9ae31300b4f6afb8d589b7031b87ccbd70/marketplace/index.json
```

The index installs the same public npm package in one click. **Discover → Task Board → Install** then restarts the plugin.

### From the release tarball

```sh
dsh plugin --profile desktop add https://github.com/inajaf/dsh-task-board/releases/download/v1.6.2/inajaf-dsh-task-board-1.6.2.tgz
```

Use your profile name in place of `desktop` if needed. The tarball is the exact npm-packaged
artifact attached to the release.

### From npm

```sh
dsh plugin --profile desktop add @inajaf/dsh-task-board
```

In the desktop app you can also open **Plugins**, choose **Add plugin**, and enter
`@inajaf/dsh-task-board`. Restart the app or open a new session after installing.

### From a local checkout

```sh
git clone https://github.com/inajaf/dsh-task-board.git
dsh plugin --profile desktop add ./dsh-task-board
```

The package declares `dsh.bundle.patch`, so the plugin manager can install and enable it as a
bundle. It is a Host + Web client plugin; no separate build step is required.

## Updates

A copy installed from npm can check for a newer compatible release from the Task Board toolbar: open **How to use → Updates** and choose **Check for updates**. The board also checks automatically when you open it or return focus to it, at most once every six hours per installed version. A newer release adds a **Review update** notice above the board.

That action opens DSH's own **Plugins → Installed → Task Board** page. DSH checks compatibility and installs the version only after you confirm in its update flow; Task Board never installs code silently. If the native Plugins page is unavailable, open **Plugins → Installed → Task Board** yourself. Copies installed from a release tarball, a local checkout, or Git use their source workflow or DSH's Discover update instead.

## Use

1. Open **Task board** in the left sidebar.
2. Add a task. Choose a project, workflow, lane, and optional details.
3. Click **Start chat**. The task chat receives the brief, the details, the recent work log and the project's instructions.
4. Work. After meaningful decisions, the agent appends to the work log; you can add a work-log entry yourself from the task menu.
5. Record verification with the pass/fail/visual buttons, or let the agent call `record_test`.
6. When the review and guard gates are on, get an independent verdict and record the guard check before marking the task done.
7. Use **Continue in chat** to resume a warmed task chat; **Start chat** creates a fresh one.

The agent-facing `task_board` tool exposes the same operations: list, create, update, test, verdict, guard, work log, description, DoD, chat start/continue and merge readiness.

## What the task chat receives

The brief is bounded and compact. It includes the task id, project, active workflow and lane, details, latest verification, the recent work log, and the project's own instructions. It also includes:

- a **Post-implementation review** block: one fresh, read-only reviewer subagent that did not write the change, with the task id, DoD, changed files, verification and diff/SHA; the reviewer records `record_verdict` with the head SHA;
- a **Post-implementation app check** block: inspect the diff; if the touched flow needs an in-app action, use DSH Computer Use, reproduce it and record a `visual` test; otherwise record a manual check;
- a bounded **plan, DoD and last checkpoint** ledger on every linked turn, so compaction does not lose the approved plan; `get_task` returns the full plan.

The author never records their own verdict. A failing verdict gets one fix/re-review cycle. There is no reviewer hierarchy or manager-of-managers step.

## Settings

Open **Metrics** in the Task Board toolbar. The switches cover:

- weekly digest and PM summary;
- automatic issue/CI tasks;
- WIP limit;
- require verifier verdict;
- require lane guard;
- worktree per chat;
- Agent teamwork in task chats;
- **Computer Use after implementation**.

The **AI backlog** panel controls how many proposed ideas are kept for a project.

## Privacy and data

- Board state is stored locally under `~/.dsh/task-board/state.json` and is written atomically.
- Task data is not uploaded by this plugin. AI audit and description features send the bounded task context to the model configured in DeepSeek Harness, only when you explicitly ask.
- Worktrees live under `~/.dsh/task-board/worktrees/`; this plugin does not delete them automatically.
- Screenshots in this repository use invented sample data.
- Computer Use availability, permissions and capabilities are owned by DeepSeek Harness and the operating system. The plugin only includes the instruction; it does not grant screen or accessibility permissions.

## Requirements and limits

- DeepSeek Harness `>= 0.3.0-rc.1` (including 0.4) and a Web/Desktop profile.
- Git is required only for the worktree feature; a plain directory project still works.
- Voice-dictated Details uses the installed **Voice input** plugin and its configured speech provider; enable and prepare it in **Plugins**. Without it, the microphone is visible but disabled with the reason. Browser microphone permission is required. The built-in SenseVoice provider supports `auto`, Chinese, English, Cantonese, Japanese and Korean, **not Russian**; use a Russian-capable speech provider for Russian. The board asks for the interface language when the provider supports it, falls back to `auto` detection otherwise, and refuses CJK text for a non-CJK interface instead of inserting it.
- The Agent Teams setting requires the Agent Teams capability in the profile.
- Review and guard gates use the task board records; they do not run an external CI service.
- Merge readiness is advisory. The plugin never merges, pushes or force-pushes.
- No remote sync or multi-user server. Each profile has its own local board.

## Development

```sh
npm test          # host self-test
npm run pack:check
```

The client is a single `client.js` loaded by the DeepSeek Harness module loader; the host is plain ESM under `host/`. There is no bundler and no build step.

## License

MIT. See [LICENSE](LICENSE).
