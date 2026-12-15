import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { statusLine } from './statusline.ts';
import { PI_DIST } from './pi-dist.mjs';

const { loadExtensions } = await import(join(PI_DIST, 'core/extensions/loader.js'));

const root = dirname(fileURLToPath(import.meta.url));
const templates = process.env.SC_TEMPLATE_DIR ?? join(root, '../../herdr-core/templates');

for (const role of ['pi-worker', 'pi-verifier']) {
  test(`${role} allows both self-compaction tools`, () => {
    const template = readFileSync(join(templates, `${role}.md`), 'utf8');
    const tools = template.match(/^command: .* --tools (\S+)/m)?.[1].split(',') ?? [];
    for (const name of ['self_compact', 'view_context']) {
      assert.ok(tools.includes(name), `${role} lacks ${name}`);
    }
  });
}

test('every pi template finds pi-worker without ~/.local/bin on PATH', () => {
  for (const role of ['pi-worker', 'pi-verifier', 'pi-orch']) {
    const command = readFileSync(join(templates, `${role}.md`), 'utf8').match(/^command: (.*)$/m)?.[1] ?? '';
    assert.match(command, /^env PATH="\$HOME\/\.local\/bin:\$PATH" pi-worker /, `${role} does not prepend ~/.local/bin`);
  }
});

test('adapter owns footer, keeps Token Weather status and passes manual/overflow to native Pi', async () => {
  const loaded = await loadExtensions([join(root, 'adapter.ts'), join(root, '../../pi/agent/extensions/token-weather.ts')], root);
  assert.deepEqual(loaded.errors, []);
  const [adapter, weather] = loaded.extensions;
  for (const [name, value] of Object.entries({ 'compact-soft-at': '100k', 'compact-at': '120k', 'compact-buffer': '20k' })) loaded.runtime.flagValues.set(name, value);
  const statuses = new Map();
  let footer;
  let appended = 0;
  const entries = [];
  loaded.runtime.appendEntry = (customType, data) => { appended++; entries.push({ customType, data }); };
  const ctx = {
    cwd: root, mode: 'tui', hasUI: true,
    model: { id: 'test', provider: 'fake', contextWindow: 200000 },
    sessionManager: { getBranch: () => [] },
    getContextUsage: () => ({ tokens: 1000, contextWindow: 200000, percent: 0.5 }),
    isIdle: () => true,
    ui: { setFooter: factory => { footer = factory({ requestRender() {} }, undefined, { getExtensionStatuses: () => statuses }); }, setStatus: (key, value) => statuses.set(key, value), notify() {} },
  };
  const emit = async (extension, name, data) => {
    let result;
    for (const handler of extension.handlers.get(name) ?? []) result = await handler(data, ctx);
    return result;
  };
  try {
    await emit(adapter, 'session_start', { reason: 'startup' });
    await emit(weather, 'session_start', { reason: 'startup' });
    const line = statusLine({ tokens: 1000, cachedTokens: 0, warnTokens: 120000, forcedTokens: 140000, noColor: true });
    const rendered = footer.render(80).map(stripVTControlCharacters);
    assert.equal(rendered[0], 'test' + line.padStart(76));
    assert.match(line, /^▓░{16}╏░┃ /);
    assert.ok(statuses.get('token-weather').includes('smart zone'));
    assert.equal(statuses.has('self-compact'), false);
    assert.equal(rendered.length, 2, 'footer renders the extension status line');
    assert.equal(rendered[1], statuses.get('token-weather'));
    await adapter.commands.get('self-compact-info').handler('', ctx);
    const thresholds = entries.at(-1).data.thresholds;
    assert.equal(thresholds.softTokens, 100000);
    assert.equal(thresholds.warnTokens, 120000);
    assert.equal(thresholds.forcedTokens, 140000);
    const before = appended;
    assert.equal(await emit(adapter, 'session_before_compact', { reason: 'overflow' }), undefined);
    assert.equal(await emit(adapter, 'session_before_compact', { reason: 'manual' }), undefined);
    assert.equal(appended, before, 'native compaction passes through without upstream lock writes');
    assert.equal(await emit(adapter, 'session_before_compact', { reason: 'threshold' }), undefined);
    const tool = adapter.tools.get('self_compact').definition;
    await assert.rejects(() => tool.execute('invalid', { note_to_self: 'NEXT ACTION: guess' }, undefined, undefined, ctx), /VERIFIED PROGRESS/);
    await assert.rejects(() => tool.execute('empty-goal', { note_to_self: 'GOAL:\nCONSTRAINTS: scoped\nVERIFIED PROGRESS: none\nBLOCKER: none\nNEXT ACTION: test' }, undefined, undefined, ctx), /VERIFIED PROGRESS/);
  } finally {
    await emit(adapter, 'session_shutdown', { reason: 'quit' });
  }
});
