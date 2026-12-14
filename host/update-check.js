/**
 * Read-only release check for the installed Task Board bundle.
 *
 * Version lookup and update eligibility belong to DSH's plugin manager: it
 * knows the profile's registry plan, proxy, compatibility rules and whether the
 * copy can be replaced at all. This module only turns that answer into the
 * small status the board needs, and never changes the profile or package.
 */

import { readFileSync } from 'node:fs';

/** A successful registry check is reused while the board stays open. */
export const UPDATE_CHECK_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Read this package's own name from the manifest beside the Host entry.
 * Development copies and forks have different names; the browser must never
 * be told to open a hard-coded public package name.
 * @returns {string|null}
 */
export function readPackageName(moduleUrl = import.meta.url) {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', moduleUrl), 'utf8'));
    return typeof manifest?.name === 'string' && manifest.name.trim() !== '' ? manifest.name.trim() : null;
  } catch {
    return null;
  }
}

function unsupported(reason) {
  return { status: 'unsupported', reason };
}

function failed() {
  return { status: 'failed' };
}

/**
 * Create the checker used by the board RPC layer.
 *
 * @param {object} options
 * @param {string|null} options.packageName own manifest name, derived from disk
 * @param {() => object|null} [options.pluginManager] late lookup of the optional service
 * @param {() => number} [options.now] clock in milliseconds
 * @param {number} [options.ttlMs] lifetime of a successful check
 * @param {(message: string) => void} [options.log] Host diagnostics sink
 */
export function createUpdateChecker({
  packageName = null,
  pluginManager = () => null,
  now = () => Date.now(),
  ttlMs = UPDATE_CHECK_TTL_MS,
  log = () => {},
} = {}) {
  let cached = null;
  let active = null;

  function manager() {
    try {
      return pluginManager();
    } catch {
      return null;
    }
  }

  async function query(service, name, installedVersion) {
    let listed;
    try {
      listed = await service.listVersions(name);
    } catch (error) {
      log(`task-board: update check failed: ${error?.message ?? String(error)}`);
      return failed();
    }
    if (!listed || typeof listed !== 'object' || typeof listed.status !== 'string') {
      log('task-board: update check returned no version list');
      return failed();
    }
    if (listed.status === 'refused') {
      if (listed.problem === 'not-updatable') return unsupported('not_updatable');
      log(`task-board: update check refused (${String(listed.problem ?? 'unknown')}): ${String(listed.reason ?? '')}`);
      return failed();
    }
    if (listed.status !== 'listed') {
      log(`task-board: update check returned an unknown status: ${listed.status}`);
      return failed();
    }
    const currentVersion = typeof listed.installed === 'string' && listed.installed !== ''
      ? listed.installed
      : installedVersion;
    const versions = Array.isArray(listed.versions) ? listed.versions : [];
    const eligible = versions.find(version => (
      version !== null
      && typeof version === 'object'
      && typeof version.version === 'string'
      && version.version !== ''
      && version.version !== currentVersion
      && version.bundle === true
      && version.prerelease !== true
      && version.deprecated === undefined
      && version.incompatible === undefined
    ));
    if (eligible !== undefined) {
      return {
        status: 'available',
        packageName: name,
        currentVersion,
        version: eligible.version,
      };
    }
    return { status: 'current', currentVersion };
  }

  /**
   * Answer the board's update question. A forced call skips the successful
   * cache; a call already in flight for the same installed version is shared.
   */
  async function check({ force = false } = {}) {
    if (typeof packageName !== 'string' || packageName === '') return unsupported('unreadable');
    const service = manager();
    if (!service || typeof service.listBundles !== 'function' || typeof service.listVersions !== 'function') {
      return unsupported('no_manager');
    }
    let bundles;
    try {
      bundles = await service.listBundles({ names: [packageName] });
    } catch (error) {
      log(`task-board: update check could not read bundles: ${error?.message ?? String(error)}`);
      return failed();
    }
    const bundle = Array.isArray(bundles) ? bundles.find(item => item?.name === packageName) : null;
    if (!bundle || bundle.installed !== true) return unsupported('not_installed');
    if (bundle.update === 'git') return unsupported('git');
    if (bundle.update !== 'registry') {
      const source = typeof bundle.source === 'string' ? bundle.source : '';
      return unsupported(/^(?:link:|file:)/iu.test(source) ? 'linked' : 'not_updatable');
    }
    if (typeof bundle.version !== 'string' || bundle.version === '') return unsupported('unreadable');
    const key = `${packageName}@${bundle.version}`;
    const at = now();
    if (!force && cached !== null && cached.key === key && at < cached.expiresAt) return cached.result;
    if (active !== null && active.key === key) return active.promise;
    const promise = query(service, packageName, bundle.version).then((result) => {
      if (result.status === 'available' || result.status === 'current') {
        cached = { key, result, expiresAt: now() + ttlMs };
      }
      return result;
    }).finally(() => {
      if (active !== null && active.promise === promise) active = null;
    });
    active = { key, promise };
    return promise;
  }

  return { check };
}