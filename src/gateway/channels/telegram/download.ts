import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

type GetFileResponse = {
  ok: boolean;
  result?: { file_path?: string };
  description?: string;
};

/**
 * Download a Telegram file (by file_id) to a local directory using the Bot API.
 *
 * Two-step process:
 *  1. getFile resolves the file_id to a temporary file_path on Telegram's servers.
 *  2. The bytes are fetched from the file download endpoint.
 *
 * Returns the local path and the resolved file name.
 */
export async function downloadTelegramFile(params: {
  fileId: string;
  fileName?: string;
  token: string;
  uploadDir: string;
}): Promise<{ path: string; name: string }> {
  const metaRes = await fetch(
    `https://api.telegram.org/bot${params.token}/getFile?file_id=${encodeURIComponent(params.fileId)}`,
  );
  const meta = (await metaRes.json()) as GetFileResponse;
  if (!meta.ok || !meta.result?.file_path) {
    throw new Error(`Telegram getFile failed: ${meta.description ?? 'unknown error'}`);
  }
  const remotePath = meta.result.file_path;

  const fileRes = await fetch(
    `https://api.telegram.org/file/bot${params.token}/${remotePath}`,
  );
  if (!fileRes.ok) {
    throw new Error(`Telegram file download failed: HTTP ${fileRes.status}`);
  }
  const bytes = Buffer.from(await fileRes.arrayBuffer());

  // Prefer the user-provided file name; fall back to the remote path's basename.
  // basename() strips any path components to avoid directory traversal.
  const name = basename(params.fileName?.trim() || remotePath);
  await mkdir(params.uploadDir, { recursive: true });
  const localPath = join(params.uploadDir, name);
  await writeFile(localPath, bytes);

  return { path: localPath, name };
}
