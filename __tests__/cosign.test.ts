import * as tc from '@actions/tool-cache';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { COSIGN_BINARIES, COSIGN_VERSION } from '../src/lib/constants';
import { cosignBinaryPath, withVerifiedCosign } from '../src/lib/cosign';

jest.mock('@actions/tool-cache');
jest.mock('../src/lib/constants', () => {
  const release = jest.requireActual<typeof import('../src/lib/constants')>('../src/lib/constants');
  const { createHash } = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  const sha256 = createHash('sha256').update('verified binary fixture').digest('hex');
  return {
    ...release,
    COSIGN_BINARIES: Object.fromEntries(Object.entries(release.COSIGN_BINARIES).map(
      ([platform, asset]) => [platform, { ...asset, sha256 }],
    )),
  };
});

const find = jest.mocked(tc.find);
const downloadTool = jest.mocked(tc.downloadTool);
const cacheFile = jest.mocked(tc.cacheFile);
const releaseBytes = 'verified binary fixture';
const invalidBytes = 'different cache or download fixture';

describe('cosignBinaryPath', () => {
  it('appends cosign on unix', () => {
    expect(cosignBinaryPath('/cache/cosign/2.4.1/x64', 'linux')).toBe('/cache/cosign/2.4.1/x64/cosign');
  });

  it('appends cosign.exe on windows', () => {
    expect(cosignBinaryPath('C:\\cache\\cosign\\2.4.1\\x64', 'win32')).toBe(
      'C:\\cache\\cosign\\2.4.1\\x64\\cosign.exe',
    );
  });
});

describe('withVerifiedCosign', () => {
  let runnerTemp: string;

  beforeEach(async () => {
    jest.resetAllMocks();
    runnerTemp = await fs.mkdtemp(path.join(os.tmpdir(), 'change-action-cosign-test-'));
    jest.replaceProperty(process, 'env', { ...process.env, RUNNER_TEMP: runnerTemp });
    find.mockReturnValue('');
    downloadTool.mockImplementation(async (_url, destination) => {
      await fs.writeFile(destination!, releaseBytes);
      return destination!;
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await fs.rm(runnerTemp, { recursive: true, force: true });
  });

  it('passes verified downloads to the action and cache', async () => {
    const asset = COSIGN_BINARIES[`${process.platform}-${process.arch}`]!;
    const run = jest.fn((binary: string) => fs.readFile(binary, 'utf8'));

    await expect(withVerifiedCosign(run)).resolves.toBe(releaseBytes);

    expect(downloadTool).toHaveBeenCalledWith(
      `https://github.com/sigstore/cosign/releases/download/v${COSIGN_VERSION}/${asset.name}`,
      run.mock.calls[0][0],
    );
    expect(cacheFile).toHaveBeenCalledWith(run.mock.calls[0][0], path.basename(run.mock.calls[0][0]), 'cosign', COSIGN_VERSION);
    expect(await fs.readdir(runnerTemp)).toEqual([]);
  });

  it('uses a verified private copy on a valid cache hit', async () => {
    const cacheDir = await fs.mkdtemp(path.join(runnerTemp, 'cache-'));
    const cachedPath = cosignBinaryPath(cacheDir);
    await fs.writeFile(cachedPath, releaseBytes);
    find.mockReturnValue(cacheDir);

    await expect(withVerifiedCosign(async (binary) => {
      expect(binary).not.toBe(cachedPath);
      await fs.writeFile(cachedPath, invalidBytes);
      return fs.readFile(binary, 'utf8');
    })).resolves.toBe(releaseBytes);

    expect(downloadTool).not.toHaveBeenCalled();
    expect(cacheFile).not.toHaveBeenCalled();
  });

  it('replaces an invalid cache entry with verified bytes', async () => {
    const cacheDir = await fs.mkdtemp(path.join(runnerTemp, 'cache-'));
    await fs.writeFile(cosignBinaryPath(cacheDir), invalidBytes);
    find.mockReturnValue(cacheDir);

    await expect(withVerifiedCosign((binary) => fs.readFile(binary, 'utf8'))).resolves.toBe(releaseBytes);
    expect(downloadTool).toHaveBeenCalledTimes(1);
    expect(cacheFile).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid downloads before caching or running the verifier', async () => {
    downloadTool.mockImplementation(async (_url, destination) => {
      await fs.writeFile(destination!, invalidBytes);
      return destination!;
    });
    const run = jest.fn();

    await expect(withVerifiedCosign(run)).rejects.toThrow('SHA-256 checksum mismatch for Cosign');

    expect(cacheFile).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(await fs.readdir(runnerTemp)).toEqual([]);
  });

  it('rejects platforms without an explicit integrity pin', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { ...platform, value: 'freebsd' });
    try {
      await expect(withVerifiedCosign(jest.fn())).rejects.toThrow('No pinned Cosign binary for freebsd');
    } finally {
      Object.defineProperty(process, 'platform', platform);
    }
    expect(find).not.toHaveBeenCalled();
    expect(downloadTool).not.toHaveBeenCalled();
  });
});
