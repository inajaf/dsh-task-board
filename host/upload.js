/**
 * Raw attachment intake for the Add task form.
 *
 * The browser posts the exact file bytes to `/task-board/uploadAttachment`,
 * bypassing the JSON RPC envelope so a large file is never base64-inflated in
 * memory. The route is already behind the Connection admission fence; this
 * module only parses the request and hands bytes to the board, which stores
 * them through the Host attachment service.
 */

/** Route suffix under the board's web route. */
export const UPLOAD_PATH_SUFFIX = '/uploadAttachment';

/** Fallback when the attachment service does not publish its image policy. */
export const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Generic files are streamed, but the route still needs a ceiling. */
export const MAX_FILE_UPLOAD_BYTES = 100 * 1024 * 1024;

const MAX_NAME_CHARS = 400;

function writeJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function requestChunks(req, limit) {
  return (async function* chunks() {
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) {
        throw Object.assign(
          new Error(`The file is larger than ${Math.round(limit / (1024 * 1024))} MiB`),
          { code: 'attachment_too_large' },
        );
      }
      yield chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    }
  })();
}

function readBounded(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      fn(value);
    };
    const onData = (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        // Stop consuming but keep the socket alive long enough for the JSON
        // refusal to reach the caller; the route ends the response right after.
        req.pause();
        finish(reject, Object.assign(
          new Error(`The image is larger than ${Math.round(limit / (1024 * 1024))} MiB`),
          { code: 'attachment_too_large' },
        ));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => finish(resolve, new Uint8Array(Buffer.concat(chunks)));
    const onError = (error) => finish(reject, error);
    const onAborted = () => finish(reject, Object.assign(new Error('The upload was aborted'), { code: 'attachment_aborted' }));
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

/**
 * Build the raw upload handler.
 * @param {object} options
 * @param {(input: {data: Uint8Array, mediaType: string, name?: string}) => Promise<object>} options.saveImage
 * @param {(input: {data: AsyncIterable<Uint8Array>, name: string, signal: AbortSignal}) => Promise<object>} options.saveFile
 * @param {number} [options.imageLimitBytes] the attachment service's configured image ceiling
 * @param {number} [options.fileLimitBytes] the route's generic-file ceiling
 * @param {(message: string) => void} [options.log]
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, url: URL) => Promise<void>}
 */
export function createAttachmentUpload({
  saveImage,
  saveFile,
  imageLimitBytes,
  fileLimitBytes,
  log = () => {},
}) {
  const imageLimit = Number.isInteger(imageLimitBytes) && imageLimitBytes > 0
    ? imageLimitBytes
    : MAX_IMAGE_UPLOAD_BYTES;
  const fileLimit = Number.isInteger(fileLimitBytes) && fileLimitBytes > 0
    ? fileLimitBytes
    : MAX_FILE_UPLOAD_BYTES;
  return async function handleAttachmentUpload(req, res, url) {
    if (req.method !== 'POST') {
      writeJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: 'POST required' } });
      return;
    }
    const contentType = (req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase();
    if (contentType !== 'application/octet-stream') {
      writeJson(res, 415, { ok: false, error: { code: 'invalid_content_type', message: 'content type must be application/octet-stream' } });
      return;
    }
    const kind = url.searchParams.get('kind');
    const rawName = url.searchParams.get('name') ?? '';
    const name = rawName.replace(/[\\/]/gu, ' ').trim().slice(0, MAX_NAME_CHARS);
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    try {
      let attachment;
      if (kind === 'image') {
        const mediaType = url.searchParams.get('mediaType') ?? '';
        const data = await readBounded(req, imageLimit);
        attachment = await saveImage({ data, mediaType, ...(name === '' ? {} : { name }) });
      } else if (kind === 'file') {
        attachment = await saveFile({ data: requestChunks(req, fileLimit), name, signal: controller.signal });
      } else {
        writeJson(res, 200, { ok: false, error: { code: 'invalid_attachment_kind', message: 'kind must be image or file' } });
        return;
      }
      if (!res.writableEnded) writeJson(res, 200, { ok: true, value: { attachment } });
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : 'attachment_upload_failed';
      const message = String(error?.message ?? error).slice(0, 500);
      log(`task-board: attachment upload failed: ${message}`);
      if (!res.writableEnded && !res.destroyed) {
        writeJson(res, 200, { ok: false, error: { code, message } });
      }
    }
  };
}
