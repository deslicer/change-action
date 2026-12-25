export const CLI_REPO_OWNER = 'deslicer';
export const CLI_REPO_NAME = 'cli';
export const GITHUB_API = 'https://api.github.com';
export const RELEASE_WORKFLOW_IDENTITY_PREFIX =
  'https://github.com/deslicer/cli/.github/workflows/release.yml@refs/tags/';
export const RELEASE_WORKFLOW_MAIN_IDENTITY =
  'https://github.com/deslicer/cli/.github/workflows/release.yml@refs/heads/main';
export const COSIGN_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
export const COSIGN_VERSION = '2.4.1';

// Update these pins with COSIGN_VERSION using the upstream release checksum list:
// https://github.com/sigstore/cosign/releases/download/v2.4.1/cosign_checksums.txt
export const COSIGN_BINARIES: Readonly<Partial<Record<string, { name: string; sha256: string }>>> = {
  'linux-x64': {
    name: 'cosign-linux-amd64',
    sha256: '8b24b946dd5809c6bd93de08033bcf6bc0ed7d336b7785787c080f574b89249b',
  },
  'linux-arm64': {
    name: 'cosign-linux-arm64',
    sha256: '3b2e2e3854d0356c45fe6607047526ccd04742d20bd44afb5be91fa2a6e7cb4a',
  },
  'darwin-x64': {
    name: 'cosign-darwin-amd64',
    sha256: '666032ca283da92b6f7953965688fd51200fdc891a86c19e05c98b898ea0af4e',
  },
  'darwin-arm64': {
    name: 'cosign-darwin-arm64',
    sha256: '13343856b69f70388c4fe0b986a31dde5958e444b41be22d785d3dc5e1a9cc62',
  },
  'win32-x64': {
    name: 'cosign-windows-amd64.exe',
    sha256: '8d57f8a42a981d27290c4227271fa9f0f62ca6630eb4a21d316bd6b01405b87c',
  },
};
