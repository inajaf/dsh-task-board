/**
 * Durable, atomic Task Board state.
 *
 * The file lives at `$DSH_HOME/task-board/state.json` (default `~/.dsh`). Every
 * write goes through one promise chain and renames a fully written temp file
 * over the target, so a crash can never leave a half-written board. A state
 * file that cannot be read or parsed is never overwritten: the store fails once
 * and every later read/write reports `state_corrupt` with the file path.
 */

import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { BoardError, createEmptyState, normalizeState } from './state.js';

const STATE_DIR_NAME = 'task-board';
const STATE_FILE_NAME = 'state.json';

/** Resolve the state file path from the environment (injectable for tests). */
export function resolveStatePath(env = process.env, home = homedir()) {
  const configured = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : '';
  const root = configured !== '' ? configured : join(home, '.dsh');
  return join(root, STATE_DIR_NAME, STATE_FILE_NAME);
}

function corrupt(statePath, reason) {
  return new BoardError('state_corrupt', `Task board state is corrupt at ${statePath}: ${reason}`, { path: statePath });
}

async function readState(statePath) {
  let raw;
  try {
    raw = await readFile(statePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return createEmptyState();
    throw corrupt(statePath, `cannot read the file (${error?.message ?? String(error)})`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw corrupt(statePath, `invalid JSON (${error?.message ?? String(error)})`);
  }
  try {
    return normalizeState(parsed);
  } catch (error) {
    throw corrupt(statePath, error?.message ?? String(error));
  }
}

async function writeState(statePath, contents, sequence) {
  const directory = dirname(statePath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const tmpPath = `${statePath}.tmp-${process.pid}-${sequence}`;
  let handle;
  try {
    handle = await open(tmpPath, 'w', 0o600);
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(tmpPath, statePath);
  } catch (error) {
    if (handle !== undefined) {
      try {
        await handle.close();
      } catch {
        // The write already failed; a close failure adds no information.
      }
    }
    try {
      await unlink(tmpPath);
    } catch {
      // The temp file may never have been created.
    }
    throw new BoardError('persist_failed', `Cannot save task board state at ${statePath}: ${error?.message ?? String(error)}`, { path: statePath });
  }
}

/**
 * Create the state store: lazy load, serialized atomic saves, one-shot corrupt
 * refusal. All writes are ordered by a single promise chain so two mutations
 * cannot interleave into the file.
 */
export function createStateStore({ statePath = resolveStatePath(), log = () => {} } = {}) {
  let loadPromise = null;
  let failure = null;
  let writeChain = Promise.resolve();
  let writeCounter = 0;

  function load() {
    if (failure !== null) return Promise.reject(failure);
    if (loadPromise === null) {
      loadPromise = readState(statePath).catch(error => {
        failure = error instanceof BoardError
          ? error
          : corrupt(statePath, error?.message ?? String(error));
        try {
          log(failure.message);
        } catch {
          // A logger must never turn a corrupt state into a second failure.
        }
        throw failure;
      });
    }
    return loadPromise;
  }

  function save(state) {
    if (failure !== null) return Promise.reject(failure);
    // Snapshot synchronously so a later mutation cannot change what this write
    // serializes; writes stay ordered by the chain.
    let contents;
    try {
      contents = `${JSON.stringify(state, null, 2)}\n`;
    } catch (error) {
      return Promise.reject(new BoardError('persist_failed', `Task board state is not serializable: ${error?.message ?? String(error)}`, { path: statePath }));
    }
    writeCounter += 1;
    const sequence = writeCounter;
    const attempt = writeChain.then(() => writeState(statePath, contents, sequence));
    writeChain = attempt.then(() => undefined, () => undefined);
    return attempt;
  }

  return { statePath, load, save };
}
