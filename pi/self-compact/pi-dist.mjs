import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

const PACKAGE = '@earendil-works/pi-coding-agent';

function isPackageRoot(dir) {
  const manifest = join(dir, 'package.json');
  return Boolean(dir) && existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === PACKAGE;
}

// Walk up from the pi binary and check both Homebrew and npm layouts.
function packageRoot(bin) {
  let dir = dirname(realpathSync(bin));
  for (;;) {
    for (const sub of ['', `lib/node_modules/${PACKAGE}`, `libexec/lib/node_modules/${PACKAGE}`]) {
      const candidate = join(dir, sub);
      if (isPackageRoot(candidate)) return candidate;
    }
    if (dir === dirname(dir)) return '';
    dir = dirname(dir);
  }
}

function findRoot() {
  if (process.env.PI_ROOT) return process.env.PI_ROOT;
  if (process.env.PI_BIN) return packageRoot(process.env.PI_BIN);
  try {
    const bin = execFileSync('sh', ['-c', 'command -v pi'], { encoding: 'utf8' }).trim();
    return bin ? packageRoot(bin) : '';
  } catch {
    return '';
  }
}

const PI_ROOT = findRoot();
if (!isPackageRoot(PI_ROOT)) throw new Error('Pi not found; set PI_ROOT or PI_BIN');

export const PI_DIST = join(PI_ROOT, 'dist');
export const PI_NODE = process.env.PI_NODE ?? process.execPath;
