import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PI_ROOT = process.env.PI_ROOT
  ?? join(homedir(), '.local/share/pi-1.8.0/lib/node_modules/@earendil-works/pi-coding-agent');
const manifest = join(PI_ROOT, 'package.json');
if (!existsSync(manifest) || JSON.parse(readFileSync(manifest, 'utf8')).version !== '1.8.0') {
  throw new Error('Requires Pi 1.8.0; run ./pi/install.sh --self-compact-only or set PI_ROOT');
}

export const PI_DIST = join(PI_ROOT, 'dist');
export const PI_NODE = process.env.PI_NODE ?? process.execPath;
