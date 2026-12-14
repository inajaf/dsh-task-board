/**
 * Task Board — Host plugin entry.
 *
 * Registers the authenticated `/task-board` RPC channel, the `task_board` agent
 * tool, and the system-prompt summary, all backed by one in-memory board state
 * persisted atomically under `$DSH_HOME/task-board/state.json`.
 */

import { createBoard } from './host/board.js';
import { createStateStore, resolveStatePath } from './host/persistence.js';
import { createRpcRoute } from './host/rpc.js';
import { createTaskBoardTool } from './host/tool.js';
import { createAttachmentUpload } from './host/upload.js';
import { createUpdateChecker, readPackageName } from './host/update-check.js';

export const name = 'task-board';

export const inject = ['tools', 'connection', 'connection.authentication', 'systemPrompt', 'llm', 'agentDefaultModel', 'workspaceRegistry', 'webServer', 'sessionController', 'agents', 'agentTeams', 'workingDirectory', 'sessionQuery', 'timer'];

/** How often the host checks whether the weekly PM digest is due. */
const DIGEST_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Wire the board into the Host. Every registration is a Cordis effect owned by
 * this plugin context, so unloading the bundle removes the channel, the tool,
 * and the prompt section without extra teardown.
 */
export function apply(ctx) {
  const log = message => {
    try {
      ctx.logger?.warn?.(message);
    } catch {
      // A logging failure must never break the board itself.
    }
  };

  const store = createStateStore({ statePath: resolveStatePath(), log });
  let board = null;

  /**
   * Read a service the board can live without. A profile that does not mount
   * the attachment or file-upload plugin keeps the whole board (tool, prompt
   * section and text chat) and only the file picker reports unavailability.
   */
  function optionalService(name) {
    try {
      const service = ctx.get(name);
      return service === undefined || service === null ? null : service;
    } catch {
      return null;
    }
  }
  /** Resolve an optional service at call time, not at plugin activation. */
  function liveService(name) {
    try {
      const service = ctx.get(name);
      return service === undefined || service === null ? null : service;
    } catch {
      return null;
    }
  }
  const updateChecker = createUpdateChecker({
    packageName: readPackageName(),
    pluginManager: () => liveService('pluginManager'),
    log,
  });
  const attachmentsService = optionalService('attachments');
  const fileUploadsService = optionalService('fileUploads');

  /** The live agent for one session id, when the registry exposes it. */
  function liveAgentFor(agentId) {
    try {
      const agent = ctx.get('agents')?.get?.(agentId);
      return agent === undefined || agent === null ? null : agent;
    } catch {
      return null;
    }
  }

  /**
   * Attach the section for a session linked after its agent already exists
   * (the `task_board` `link_session` tool, or a `record_test` convenience
   * link). A chat started from the Tasks page links before its first prompt,
   * but a tool-linked chat was created earlier, so `agent/created` has already
   * fired for it.
   */
  function attachLinkedTaskContext(agentId) {
    if (typeof agentId !== 'string' || agentId === '') return;
    const agent = liveAgentFor(agentId);
    if (agent === null) return;
    void registerLinkedTaskContext(agent).catch(error => {
      log(`task-board: cannot attach the linked-task prompt section: ${error?.message ?? String(error)}`);
    });
  }

  board = createBoard({
    store,
    workspaceRegistry: ctx.workspaceRegistry,
    sessions: ctx.agents,
    agentTeams: ctx.agentTeams,
    workingDirectory: ctx.workingDirectory,
    sessionQuery: ctx.sessionQuery,
    llm: ctx.llm,
    agentDefaultModel: ctx.agentDefaultModel,
    sessionController: ctx.sessionController,
    planMode: () => liveService('planMode'),
    goals: () => liveService('goals'),
    attachments: attachmentsService,
    fileUploads: fileUploadsService,
    onSessionLinked: attachLinkedTaskContext,
    checkUpdates: options => updateChecker.check(options),
    log,
  });

  // --- linked-session prompt section (P0.4) -------------------------------
  // A chat session linked to a board task gets a per-agent prompt section, so
  // every turn carries the task and the verification protocol — not just the
  // brief at chat start. The section is registered on the agent's own context
  // (removed when the agent is disposed); the plugin also owns every disposer,
  // because unloading the plugin does not dispose agent-scoped effects.
  const linkedContextDisposers = new Map();

  function disposeLinkedContext(agentId) {
    const disposer = linkedContextDisposers.get(agentId);
    if (disposer === undefined) return;
    linkedContextDisposers.delete(agentId);
    try {
      disposer();
    } catch (error) {
      // The agent context may already have been torn down; a redundant dispose
      // is harmless and must not break the rest of the teardown.
      log(`task-board: disposing the linked-task prompt section failed: ${error?.message ?? String(error)}`);
    }
  }

  async function registerLinkedTaskContext(agent) {
    const agentId = typeof agent?.id === 'string' ? agent.id.trim() : '';
    if (agentId === '' || linkedContextDisposers.has(agentId)) return;
    // The board loads lazily; an agent created at startup would otherwise race
    // the first state read and miss its linked task.
    await board.ready();
    if (board.taskForSession(agentId) === null) return;
    const agentCtx = agent?.ctx;
    if (agentCtx === undefined || agentCtx === null
      || typeof agentCtx.effect !== 'function'
      || agentCtx.systemPrompt === undefined
      || typeof agentCtx.systemPrompt.section !== 'function') {
      log(`task-board: agent ${agentId} cannot host a linked-task prompt section`);
      return;
    }
    const disposer = agentCtx.effect(
      () => agentCtx.systemPrompt.section({
        name: 'task-board-session',
        order: 56,
        // Called on every prompt assembly; must stay synchronous and bounded.
        text: () => board.sessionContext(agentId),
        // Task titles are user text; strict interpolation would break a turn on "{{...}}".
        interpolate: false,
      }),
      'task-board: linked task context',
    );
    if (typeof disposer === 'function') linkedContextDisposers.set(agentId, disposer);
  }

  ctx.on('agent/created', ({ agent } = {}) => {
    // The loop awaits agent/created listeners before queued input runs; a
    // registration failure is logged and never fails agent creation.
    return registerLinkedTaskContext(agent).catch(error => {
      log(`task-board: cannot attach the linked-task prompt section: ${error?.message ?? String(error)}`);
    });
  });

  ctx.on('agent/disposed', ({ agent } = {}) => {
    const agentId = typeof agent?.id === 'string' ? agent.id.trim() : '';
    if (agentId !== '') disposeLinkedContext(agentId);
  });

  ctx.effect(() => () => {
    for (const agentId of [...linkedContextDisposers.keys()]) disposeLinkedContext(agentId);
  }, 'task-board: linked task prompt sections');

  // `ctx.connection.rpc.handle('/task-board', …)` is not usable from an
  // installed plugin in this Harness release (it resolves `webServer` through
  // the connection plugin's own, non-injecting fiber). host/rpc.js registers
  // the same route on webServer and reuses Connection's admission fence.
  ctx.effect(
    () => {
      const route = createRpcRoute({
        connection: ctx.connection,
        handleRpc: (endpoint, payload, signal) => board.handleRpc(endpoint, payload, signal),
        handleUpload: createAttachmentUpload({
          saveImage: input => board.saveImageAttachment(input),
          saveFile: input => board.saveFileAttachment(input),
          imageLimitBytes: attachmentsService?.imageLimits?.maxImageBytes,
          log,
        }),
        log,
      });
      // The desktop renderer's document origin is `dsh-app:///app`, so its
      // absolute `/task-board` URL is actually `/app/task-board`. Register both
      // the root route (Web profile) and the `/app` route (desktop shell); the
      // client resolves the latter from location.origin.
      const root = ctx.webServer.register(route);
      const app = ctx.webServer.register({ ...route, path: '/app' + route.path });
      return () => {
        app();
        root();
      };
    },
    'task-board: rpc route',
  );

  ctx.systemPrompt.section({
    name: 'task-board',
    order: 55,
    text: () => board.promptText(),
    // The summary embeds user-written task titles; prompt interpolation is
    // strict, so a title containing {{...}} would otherwise fail the whole turn.
    interpolate: false,
  });

  ctx.tools.register(createTaskBoardTool({ board }));

  /**
   * Run one digest check. `board.maybeRunDigest()` never rejects (it logs its
   * own failure and leaves the stamp for a retry); the extra catch is a guard
   * so an unexpected throw cannot become an unhandled rejection on a timer.
   */
  function digestTick() {
    void board.maybeRunDigest().catch(error => {
      log(`task-board: weekly digest tick failed: ${error?.message ?? String(error)}`);
    });
  }

  /**
   * Start the hourly timer as an owned effect. The timer service is injected
   * (`ctx.timer`, DESIGN-V3-P1 §P1.5); a plain interval is the fallback so a
   * profile without the timer row still runs the digest, and either way the
   * disposer is returned to Cordis. A registration failure is logged, never
   * thrown into plugin activation.
   */
  function startDigestTimer(callback, delay) {
    let timerService = null;
    try {
      timerService = ctx.timer ?? (typeof ctx.get === 'function' ? ctx.get('timer') : null);
    } catch {
      timerService = null;
    }
    if (timerService !== null && typeof timerService.interval === 'function') {
      return timerService.interval(callback, delay);
    }
    const handle = setInterval(callback, delay);
    if (typeof handle?.unref === 'function') handle.unref();
    return () => clearInterval(handle);
  }

  board.start();

  ctx.effect(() => {
    try {
      const dispose = startDigestTimer(digestTick, DIGEST_CHECK_INTERVAL_MS);
      if (typeof dispose !== 'function') return () => {};
      // A timer owned by the timer service may already be torn down by the
      // time this plugin unloads; a redundant dispose must not throw.
      return () => {
        try {
          dispose();
        } catch (error) {
          log(`task-board: disposing the weekly digest timer failed: ${error?.message ?? String(error)}`);
        }
      };
    } catch (error) {
      log(`task-board: cannot start the weekly digest timer: ${error?.message ?? String(error)}`);
      return () => {};
    }
  }, 'task-board: weekly digest timer');

  // One initial check after activation. It waits for the lazy state load so the
  // "first activation stamps without a model call" rule sees the real settings.
  void board.ready().then(ready => {
    if (ready) digestTick();
  }).catch(error => {
    log(`task-board: the initial weekly digest check failed: ${error?.message ?? String(error)}`);
  });
}
