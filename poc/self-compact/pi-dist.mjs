import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Homebrew keeps pi under a versioned Cellar directory that changes on upgrade. Set PI_ROOT for another install.
const cellar = '/opt/homebrew/Cellar/pi-coding-agent';
const PI_ROOT = process.env.PI_ROOT
  ?? (existsSync(cellar) ? readdirSync(cellar).sort().reverse() : [])
    .map(version => join(cellar, version, 'libexec/lib/node_modules/@earendil-works/pi-coding-agent'))
    .find(existsSync);

if (!PI_ROOT) throw new Error('pi install not found; set PI_ROOT');

export const PI_DIST = join(PI_ROOT, 'dist');
export const PI_NODE = process.env.PI_NODE ?? process.execPath;
