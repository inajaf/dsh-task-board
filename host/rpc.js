/**
 * Browser transport for the task board.
 *
 * The Harness `connection.rpc.handle()` helper is not usable from an installed
 * plugin in this release: its route admission resolves `webServer` through the
 * connection plugin's own fiber, which does not inject that service, so every
 * activation fails with `cannot get property "webServer" without inject`.
 * This module therefore registers the same kind of route directly on
 * `webServer` and reuses Connection's authenticated admission fence, which is
 * exactly what the shipped `/api` route does. The wire format stays the one
 * `connection.rpc.call()` uses, so the browser half needs no special casing.
 */

/** Request bodies are small JSON envelopes; anything larger is a client bug. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/** One endpoint segment, mirroring Connection's `ENDPOINT_SEGMENT_PATTERN`. */
const ENDPOINT_PATTERN = /^[A-Za-z0-9_$.-]+$/;

/** JSON failure envelope for a malformed request (no rpcId can be trusted). */
function writeText(res, status, text, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // Stop reading but keep the socket open so the 413 response can reach
        // the caller; destroying here would turn the refusal into a reset.
        req.pause();
        finish(reject, Object.assign(new Error('Request body too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')));
    req.on('error', (error) => finish(reject, error));
    req.on('aborted', () => finish(reject, Object.assign(new Error('Request aborted'), { status: 499 })));
  });
}

/**
 * Build the `/task-board` prefix route.
 *
 * @param {object} options
 * @param {object} options.connection the Host `connection` service (injected)
 * @param {(endpoint: string, payload: unknown, signal: AbortSignal) => Promise<unknown>} options.handleRpc
 * @param {(req: object, res: object, url: URL) => Promise<void>} [options.handleUpload]
 * @param {(message: string) => void} [options.log]
 * @returns {{ kind: 'prefix', path: string, handler: Function }}
 */
export function createRpcRoute({ connection, handleRpc, handleUpload, log }) {
  const path = '/task-board';
  return {
    kind: 'prefix',
    path,
    handler: async (req, res) => {
      // Same fence as the shipped /api route: Host/Origin checks plus the
      // signed browser cookie. A local browser page passes; anything else is
      // refused before a byte of the body is read.
      let rejection;
      try {
        rejection = connection.requestRejection(req);
      } catch (error) {
        log?.(`task-board: admission failed: ${String(error)}`);
        writeText(res, 500, 'admission failure');
        return;
      }
      if (rejection === 401 || rejection === 403) {
        writeText(res, rejection, rejection === 401 ? 'unauthorized' : 'forbidden');
        return;
      }

      if (req.method !== 'POST') {
        writeText(res, 405, 'POST required', { allow: 'POST' });
        return;
      }

      const url = new URL(req.url ?? '/', 'http://task-board.invalid');
      if (!url.pathname.startsWith(`${path}/`)) {
        writeText(res, 404, 'not found');
        return;
      }
      const endpoint = url.pathname.slice(path.length + 1);
      if (!ENDPOINT_PATTERN.test(endpoint)) {
        writeText(res, 404, 'not found');
        return;
      }

      // Raw attachment intake. It shares this route's admission fence but
      // deliberately skips the JSON envelope, so a file is streamed as bytes.
      if (endpoint === 'uploadAttachment' && typeof handleUpload === 'function') {
        await handleUpload(req, res, url);
        return;
      }

      if (
        (req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase() !== 'application/json'
      ) {
        writeText(res, 415, 'content type must be application/json');
        return;
      }

      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (error) {
        writeText(res, error?.status ?? 400, error?.status ? String(error.message) : 'body is not JSON');
        return;
      }

      if (
        typeof body !== 'object' ||
        body === null ||
        body.type !== 'client-request' ||
        typeof body.rpcId !== 'string' ||
        typeof body.method !== 'string'
      ) {
        writeText(res, 400, 'invalid client-request envelope');
        return;
      }
      if (body.method !== endpoint) {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          type: 'server-response',
          rpcId: body.rpcId,
          result: {
            ok: false,
            error: {
              code: 'gateway/bad-request',
              message: `method ${JSON.stringify(body.method)} does not match endpoint ${JSON.stringify(endpoint)}`,
              details: {},
            },
          },
        }));
        return;
      }

      // Abort the pending operation (notably the model call) when the page
      // goes away before the response is written.
      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });

      let result;
      try {
        const value = await handleRpc(endpoint, body.payload, controller.signal);
        result = { ok: true, value };
      } catch (error) {
        if (controller.signal.aborted) return; // peer gone; nobody reads the body
        result = {
          ok: false,
          error: {
            code: typeof error?.code === 'string' ? error.code : 'internal',
            message: String(error?.message ?? error),
            details: {},
          },
        };
      }

      if (res.writableEnded || res.destroyed) return;
      try {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ type: 'server-response', rpcId: body.rpcId, result }));
      } catch (error) {
        log?.(`task-board: response write failed: ${String(error)}`);
      }
    },
  };
}
