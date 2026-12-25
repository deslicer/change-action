import * as tc from '@actions/tool-cache';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { COSIGN_BINARIES, COSIGN_VERSION } from './constants';

const COSIGN_TOOL_NAME = 'cosign';

function installedName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'cosign.exe' : 'cosign';
}

/** find/cacheFile return the tool directory — append the binary file name. */
export function cosignBinaryPath(toolDir: string, platform: NodeJS.Platform = process.platform): string {
  const name = installedName(platform);
  return platform === 'win32' ? path.win32.join(toolDir, name) : path.posix.join(toolDir, name);
}

async function matchesChecksum(file: string, expected: string): Promise<boolean> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
  }
  return hash.digest('hex') === expected;
}

async function stageCachedBinary(source: string, target: string, expected: string): Promise<boolean> {
  try {
    if (!(await fs.lstat(source)).isFile()) {
      return false;
    }
    await fs.copyFile(source, target);
    if (await matchesChecksum(target, expected)) {
      return true;
    }
  } catch {
    // Missing or unreadable cache entries can be replaced by a verified download.
  }
  await fs.rm(target, { force: true });
  return false;
}

export async function withVerifiedCosign<T>(run: (binary: string) => Promise<T>): Promise<T> {
  const asset = COSIGN_BINARIES[`${process.platform}-${process.arch}`];
  if (!asset) {
    throw new Error(`No pinned Cosign binary for ${process.platform}-${process.arch}`);
  }

  // Run the verified copy from a private directory so the shared cache is never executed directly.
  const tempDir = await fs.mkdtemp(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'change-action-cosign-'));
  try {
    const target = cosignBinaryPath(tempDir);
    const cachedDir = tc.find(COSIGN_TOOL_NAME, COSIGN_VERSION);
    const fromCache = cachedDir !== '' &&
      await stageCachedBinary(cosignBinaryPath(cachedDir), target, asset.sha256);
    if (!fromCache) {
      const url = `https://github.com/sigstore/cosign/releases/download/v${COSIGN_VERSION}/${asset.name}`;
      await tc.downloadTool(url, target);
      if (!(await matchesChecksum(target, asset.sha256))) {
        throw new Error(`SHA-256 checksum mismatch for Cosign ${asset.name} v${COSIGN_VERSION}`);
      }
    }
    if (process.platform !== 'win32') {
      await fs.chmod(target, 0o755);
    }
    if (!fromCache) {
      await tc.cacheFile(target, installedName(process.platform), COSIGN_TOOL_NAME, COSIGN_VERSION);
    }
    return await run(target);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true, maxRetries: 3 });
  }
}
