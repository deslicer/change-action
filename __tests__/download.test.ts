import { ChildProcess, spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { withVerifiedCosign } from '../src/lib/cosign';
import { verifyCosignSignature, verifySha256File } from '../src/lib/download';

jest.mock('node:child_process', () => ({
  ...jest.requireActual<typeof import('node:child_process')>('node:child_process'),
  spawn: jest.fn(),
}));
jest.mock('../src/lib/cosign');

const mockedSpawn = jest.mocked(spawn);
const mockedWithCosign = jest.mocked(withVerifiedCosign);

function exitWith(code: number): ChildProcess {
  const child = new ChildProcess();
  setImmediate(() => child.emit('close', code));
  return child;
}

describe('verifySha256File', () => {
  it('accepts matching checksum sidecar', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deslicer-action-test-'));
    const archivePath = path.join(dir, 'deslicer-x86_64-unknown-linux-musl.tar.gz');
    const shaPath = `${archivePath}.sha256`;
    const payload = Buffer.from('test archive');
    await fs.writeFile(archivePath, payload);
    const hash = crypto.createHash('sha256').update(payload).digest('hex');
    await fs.writeFile(shaPath, `${hash}  ${path.basename(archivePath)}\n`);
    await expect(verifySha256File(archivePath, shaPath)).resolves.toBeUndefined();
  });

  it('rejects tampered archive', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deslicer-action-test-'));
    const archivePath = path.join(dir, 'deslicer-x86_64-unknown-linux-musl.tar.gz');
    const shaPath = `${archivePath}.sha256`;
    await fs.writeFile(archivePath, Buffer.from('tampered'));
    await fs.writeFile(shaPath, `${'a'.repeat(64)}  ${path.basename(archivePath)}\n`);
    await expect(verifySha256File(archivePath, shaPath)).rejects.toThrow(/SHA-256 checksum mismatch/);
  });
});

describe('verifyCosignSignature', () => {
  beforeEach(() => {
    mockedSpawn.mockReset();
    mockedWithCosign.mockImplementation((run) => run('/runner temp/cosign'));
  });

  it('accepts releases signed by the main release workflow', async () => {
    mockedSpawn.mockImplementation(() => exitWith(0));

    await verifyCosignSignature('/archive', '/signature', '/certificate', 'v1.5.0');

    expect(mockedSpawn).toHaveBeenCalledWith(
      '/runner temp/cosign',
      expect.arrayContaining([
        '--certificate-identity=https://github.com/deslicer/cli/.github/workflows/release.yml@refs/heads/main',
      ]),
      { stdio: 'inherit' },
    );
  });

  it('falls back to the tag workflow identity', async () => {
    mockedSpawn.mockImplementationOnce(() => exitWith(1)).mockImplementationOnce(() => exitWith(0));

    await verifyCosignSignature('/archive', '/signature', '/certificate', 'v1.3.2');

    expect(mockedSpawn).toHaveBeenLastCalledWith(
      '/runner temp/cosign',
      expect.arrayContaining([
        '--certificate-identity=https://github.com/deslicer/cli/.github/workflows/release.yml@refs/tags/v1.3.2',
      ]),
      { stdio: 'inherit' },
    );
  });

  it('passes a Windows cache path as one executable path', async () => {
    const binary = 'C:\\runner temp\\cosign.exe';
    mockedWithCosign.mockImplementationOnce((run) => run(binary));
    mockedSpawn.mockImplementation(() => exitWith(0));

    await verifyCosignSignature('/archive', '/signature', '/certificate', 'v1.5.0');

    expect(mockedSpawn).toHaveBeenCalledWith(binary, expect.any(Array), { stdio: 'inherit' });
  });

  it('does not execute Cosign if its checksum verification fails', async () => {
    mockedWithCosign.mockRejectedValueOnce(new Error('SHA-256 checksum mismatch for Cosign'));

    await expect(verifyCosignSignature('/archive', '/signature', '/certificate', 'v1.5.0'))
      .rejects.toThrow('SHA-256 checksum mismatch for Cosign');
    expect(mockedSpawn).not.toHaveBeenCalled();
  });
});
