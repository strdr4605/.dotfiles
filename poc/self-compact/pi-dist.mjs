import { join } from 'node:path';

// Homebrew keeps pi under a versioned Cellar directory. Set PI_ROOT for another install.
const PI_ROOT = process.env.PI_ROOT ?? '/opt/homebrew/Cellar/pi-coding-agent/1.6.0/libexec/lib/node_modules/@earendil-works/pi-coding-agent';

export const PI_DIST = join(PI_ROOT, 'dist');
export const PI_NODE = process.env.PI_NODE ?? process.execPath;
