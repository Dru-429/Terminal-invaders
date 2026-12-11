import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { parse } from 'smol-toml';
import { appendEvent, completionEvent, startListener, validateEvent, MAX_EVENT_BYTES } from '../dist/notifications/events.js';
import { NotificationManager, bannerText } from '../dist/notifications/manager.js';
import { configureAgent, integrationStatus, completeOnboarding, loadPreferences, detectAgents, configPaths } from '../dist/integrations/configuration.js';
import { selectIntegrations } from '../dist/integrations/setup.js';
import { withLock } from '../dist/notifications/files.js';

const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const listeners = new WeakMap();
async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'terminal invaders '));
  listeners.set(t, []);
  t.after(async () => {
    for (const stop of listeners.get(t)) await stop();
    await fs.rm(directory, { recursive: true, force: true });
  });
  return directory;
}
async function eventually(check, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail('Timed out waiting for notification');
    await delay(20);
  }
}
function child(args, home, input = '', script = cli) {
  return new Promise((resolve, reject) => {
    const process = spawn(globalThis.process.execPath, [script, ...args], {
      cwd: home, env: { ...globalThis.process.env, HOME: home, USERPROFILE: home,
        CODEX_HOME: path.join(home, 'codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude') },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    process.stdout.on('data', data => { stdout += data; });
    process.stderr.on('data', data => { stderr += data; });
    process.on('error', reject);
    process.on('close', code => resolve({ code, stdout, stderr }));
    process.stdin.on('error', () => {});
    process.stdin.end(input);
  });
}
function info(agent, directory) {
  return { agent, detected: true, file: path.join(directory, agent, agent === 'codex' ? 'config.toml' : 'settings.json') };
}
async function put(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}

test('contracts filter unrelated events and never retain agent text', () => {
  assert.equal(completionEvent('codex', { type: 'approval-requested' }), undefined);
  assert.equal(completionEvent('claude', { hook_event_name: 'SubagentStop' }), undefined);
  assert.equal(completionEvent('codex', null), undefined);
  const payload = { type: 'agent-turn-complete', 'thread-id': 'thread', 'turn-id': 'turn', 'last-assistant-message': 'SECRET\x1b[2J' };
  const event = completionEvent('codex', payload);
  assert.equal(event.id, completionEvent('codex', payload).id);
  assert.ok(!JSON.stringify(event).includes('SECRET'));
  assert.equal(validateEvent({ ...event, message: '\x1b[2J' }).message, 'Codex finished responding!');
  assert.equal(validateEvent({ ...event, id: '\x1b[2J' }), undefined);
  assert.equal(validateEvent({ ...event, timestamp: Date.now() + 120000 }), undefined);
});

test('listener ignores old data, reads partial lines, deduplicates and broadcasts to independent games', async t => {
  const directory = await fixture(t);
  await appendEvent(completionEvent('codex'), directory);
  const first = [], second = [];
  const stop1 = await startListener(event => first.push(event), directory, 20);
  const stop2 = await startListener(event => second.push(event), directory, 20);
  listeners.get(t).push(stop1, stop2);
  await delay(50);
  assert.equal(first.length, 0);
  const event = completionEvent('claude');
  const line = JSON.stringify(event);
  await fs.appendFile(path.join(directory, 'events.jsonl'), 'broken\n' + line.slice(0, 40));
  await delay(80);
  assert.equal(first.length, 0);
  await fs.appendFile(path.join(directory, 'events.jsonl'), line.slice(40) + '\n' + line + '\n');
  await eventually(() => first.length === 1 && second.length === 1);
  assert.equal(first[0].agent, 'claude');
  await stop1(); await stop2();
  const metadata = JSON.parse(await fs.readFile(path.join(directory, 'event-readers.json'), 'utf8'));
  assert.deepEqual(metadata.readers, {});
  await appendEvent(completionEvent('codex'), directory);
  await delay(60);
  assert.equal(first.length, 1);
});

test('oversized and malformed lines do not poison following events', async t => {
  const directory = await fixture(t);
  const received = [];
  const stop = await startListener(event => received.push(event), directory, 10);
  listeners.get(t).push(stop);
  await fs.appendFile(path.join(directory, 'events.jsonl'), 'x'.repeat(70000));
  await delay(80);
  await fs.appendFile(path.join(directory, 'events.jsonl'), '\n{"agent":"evil"}\n');
  await appendEvent(completionEvent('codex'), directory);
  await eventually(() => received.length === 1);
});

test('storage cap preserves unread data and resumes after all games catch up', async t => {
  const directory = await fixture(t);
  const received = [];
  const stop = await startListener(event => received.push(event), directory, 10);
  listeners.get(t).push(stop);
  const event = completionEvent('claude');
  await fs.writeFile(path.join(directory, 'events.jsonl'), 'x'.repeat(MAX_EVENT_BYTES));
  assert.equal(await appendEvent(event, directory), false);
  assert.equal((await fs.stat(path.join(directory, 'events.jsonl'))).size, MAX_EVENT_BYTES);
  await delay(800);
  assert.equal(await appendEvent(event, directory), true);
  await eventually(() => received.length === 1);
  assert.ok((await fs.stat(path.join(directory, 'events.jsonl'))).size < 4096);
});

test('quiet notify subprocesses work from unrelated directories, with concurrent appends and official inputs', async t => {
  const home = await fixture(t);
  const jobs = Array.from({ length: 12 }, (_, i) => child(['notify', i % 2 ? 'claude' : 'codex'], home));
  const results = await Promise.all(jobs);
  for (const result of results) assert.deepEqual(result, { code: 0, stdout: '', stderr: '' });
  const file = path.join(home, '.terminal-invaders', 'events.jsonl');
  let events = (await fs.readFile(file, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(events.length, 12);
  assert.equal(new Set(events.map(event => event.id)).size, 12);
  for (const event of events) assert.ok(validateEvent(event));
  const codex = JSON.stringify({ type: 'agent-turn-complete', 'thread-id': 'a', 'turn-id': 'b', 'input-messages': ['PRIVATE'] });
  assert.equal((await child(['notify', 'codex', '--terminal-invaders-hook', codex], home)).code, 0);
  assert.equal((await child(['notify', 'claude', '--terminal-invaders-hook'], home,
    JSON.stringify({ hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: 'PRIVATE' }))).code, 0);
  await child(['notify', 'codex', '--terminal-invaders-hook', '{bad'], home);
  await child(['notify', 'claude', '--terminal-invaders-hook'], home, '{bad');
  await child(['notify', 'codex', '--terminal-invaders-hook'], home);
  await child(['notify', 'claude', '--terminal-invaders-hook'], home, '{"hook_event_name":"SubagentStop"}');
  const text = await fs.readFile(file, 'utf8');
  assert.equal(text.trim().split('\n').length, 14);
  assert.ok(!text.includes('PRIVATE'));
  assert.equal(await fs.stat(path.join(home, '.terminal-invaders', 'player.json')).then(() => true, () => false), false);
});

test('manager displays each queued event for five seconds with bounded bursts', () => {
  const manager = new NotificationManager();
  const first = completionEvent('codex'), second = completionEvent('claude');
  manager.receive(first); manager.receive(first); manager.receive(second);
  assert.equal(manager.current(0).id, first.id);
  assert.equal(manager.current(4999).id, first.id);
  assert.equal(manager.current(5000).id, second.id);
  assert.equal(manager.current(9999).id, second.id);
  assert.equal(manager.current(10000), undefined);
  for (let i = 0; i < 100; i++) manager.receive(completionEvent('codex'));
  for (let i = 0; i < 8; i++) assert.ok(manager.current(20000 + i * 5000));
  assert.equal(manager.current(60000), undefined);
  assert.equal(bannerText(first.message, 100, 24), '✓ Codex finished!');
  assert.ok(bannerText(second.message, 15, 24).length <= 13);
  assert.equal(bannerText(first.message, 7, 24), '');
  assert.equal(bannerText(first.message, 100, 1), '');
});

test('Codex setup preserves TOML and comments, backs up, stays idempotent, and disconnects surgically', async t => {
  const directory = await fixture(t), agent = info('codex', directory);
  const original = '# Personal comment\nmodel = "custom"\n[projects.\'C:\\work space\']\ntrust_level = "trusted"\n';
  await put(agent.file, original);
  await configureAgent(agent, false, directory);
  const configured = await fs.readFile(agent.file, 'utf8');
  assert.ok(configured.endsWith(original));
  assert.equal(parse(configured).model, 'custom');
  assert.equal(parse(configured).notify[0], process.execPath);
  assert.ok(path.isAbsolute(parse(configured).notify[1]));
  assert.equal(await integrationStatus(agent, directory), 'enabled');
  assert.match(await configureAgent(agent, false, directory), /Already enabled/);
  const backups = (await fs.readdir(path.dirname(agent.file))).filter(file => file.endsWith('.bak'));
  assert.equal(backups.length, 1);
  assert.equal(await fs.readFile(path.join(path.dirname(agent.file), backups[0]), 'utf8'), original);
  await fs.appendFile(agent.file, '\n[newer]\nvalue = 42\n');
  await configureAgent(agent, true, directory);
  assert.equal(await fs.readFile(agent.file, 'utf8'), original + '\n[newer]\nvalue = 42\n');
});

test('Codex refuses existing notification commands and malformed configurations without changing files', async t => {
  const directory = await fixture(t), agent = info('codex', directory);
  for (const text of ['notify = ["existing", "hook"]\nmodel = "keep"\n', 'notify = [\n']) {
    await put(agent.file, text);
    await assert.rejects(configureAgent(agent, false, directory));
    assert.equal(await fs.readFile(agent.file, 'utf8'), text);
  }
});

test('Claude setup preserves other Stop hooks and later edits, uses exec arguments, and disconnects only its own hook', async t => {
  const directory = await fixture(t), agent = info('claude', directory);
  const existing = { type: 'command', command: 'my-existing-hook', timeout: 20 };
  const original = { model: 'keep', hooks: { Stop: [{ hooks: [existing] }, { hooks: [] }], SessionStart: [{ hooks: [existing] }] } };
  await put(agent.file, JSON.stringify(original));
  await configureAgent(agent, false, directory);
  await configureAgent(agent, false, directory);
  const settings = JSON.parse(await fs.readFile(agent.file, 'utf8'));
  assert.equal(settings.hooks.Stop.length, 3);
  assert.deepEqual(settings.hooks.Stop[0].hooks, [existing]);
  const hook = settings.hooks.Stop[2].hooks[0];
  assert.equal(hook.command, process.execPath);
  assert.deepEqual(hook.args.slice(1), ['notify', 'claude', '--terminal-invaders-hook']);
  settings.newSetting = 'keep later edit';
  settings.hooks.Stop[2].hooks.push({ type: 'command', command: 'later-hook' });
  await fs.writeFile(agent.file, JSON.stringify(settings));
  await configureAgent(agent, true, directory);
  const final = JSON.parse(await fs.readFile(agent.file, 'utf8'));
  assert.equal(final.newSetting, 'keep later edit');
  assert.deepEqual(final.hooks.Stop[1], { hooks: [] });
  assert.deepEqual(final.hooks.Stop[2].hooks, [{ type: 'command', command: 'later-hook' }]);
  assert.deepEqual(final.hooks.SessionStart, original.hooks.SessionStart);
});

test('invalid Claude data and failed writes leave user settings untouched', async t => {
  const directory = await fixture(t), agent = info('claude', directory);
  for (const raw of ['', '{oops', '{"hooks":{"Stop":{}}}', '{"hooks":{"Stop":[{"hooks":"invalid"}]}}']) {
    await put(agent.file, raw);
    await assert.rejects(configureAgent(agent, false, directory));
    assert.equal(await fs.readFile(agent.file, 'utf8'), raw);
  }
  await fs.rm(agent.file);
  await fs.mkdir(agent.file);
  await assert.rejects(configureAgent(agent, false, directory));
  assert.ok((await fs.stat(agent.file)).isDirectory());
});

test('missing config directories, custom config paths, onboarding skip, selection and disconnect confirmation', async t => {
  const directory = await fixture(t), agents = [info('codex', directory), info('claude', directory)];
  const custom = configPaths({ CODEX_HOME: path.join(directory, 'custom codex'), CLAUDE_CONFIG_DIR: path.join(directory, 'custom claude') }, directory);
  assert.equal(custom.codex, path.join(directory, 'custom codex', 'config.toml'));
  await selectIntegrations(agents, async () => '', false, () => {}, directory);
  await completeOnboarding(directory);
  assert.equal((await loadPreferences(directory)).onboardingCompleted, true);
  assert.equal(await fs.stat(agents[0].file).then(() => true, () => false), false);
  const answers = ['2', 'y'];
  await selectIntegrations(agents, async () => answers.shift(), false, () => {}, directory);
  assert.equal(await integrationStatus(agents[1], directory), 'enabled');
  assert.equal(await fs.stat(agents[0].file).then(() => true, () => false), false);
  const declined = ['2', 'n'];
  await selectIntegrations(agents, async () => declined.shift(), true, () => {}, directory);
  assert.equal(await integrationStatus(agents[1], directory), 'enabled');
  const confirmed = ['2', 'y'];
  await selectIntegrations(agents, async () => confirmed.shift(), true, () => {}, directory);
  assert.notEqual(await integrationStatus(agents[1], directory), 'enabled');
  await configureAgent(agents[0], false, directory);
  assert.ok(parse(await fs.readFile(agents[0].file, 'utf8')).notify);
  const detected = await detectAgents({ codex: agents[0].file, claude: agents[1].file });
  assert.ok(detected.every(agent => agent.detected));
});

test('status, setup and disconnect commands do not start player onboarding', async t => {
  const home = await fixture(t);
  for (const command of ['status', 'setup', 'disconnect']) {
    const result = await child([command], home);
    assert.equal(result.code, 0);
    assert.ok(!result.stdout.includes('username'));
    assert.equal(result.stderr, '');
  }
});

test('renderer keeps gameplay responsive and game-over frames stable through notifications, expiry, resize and restart', async t => {
  const home = await fixture(t);
  const result = await child([], home, '', fileURLToPath(new URL('./render-fixture.mjs', import.meta.url)));
  assert.deepEqual(result, { code: 0, stdout: 'renderer verified\n', stderr: '' });
});

test('first launch with no agents skips the screen; existing players see setup once and can skip', async t => {
  const home = await fixture(t);
  const result = await child([], home, '', fileURLToPath(new URL('./onboarding-fixture.mjs', import.meta.url)));
  assert.deepEqual(result, { code: 0, stdout: 'onboarding verified\n', stderr: '' });
});

test('dead lock owner is reclaimed safely by concurrent writers', async t => {
  const directory = await fixture(t);
  const lock = path.join(directory, 'events.lock');
  await fs.mkdir(lock);
  await fs.writeFile(path.join(lock, '2147483647-12345678-1234-1234-1234-123456789abc'), '');
  await Promise.all(Array.from({ length: 10 }, () => appendEvent(completionEvent('codex'), directory)));
  assert.equal((await fs.readFile(path.join(directory, 'events.jsonl'), 'utf8')).trim().split('\n').length, 10);
});

test('rotated event file recovers even when a crash leaves old generation metadata', async t => {
  const directory = await fixture(t), received = [];
  await appendEvent(completionEvent('codex'), directory);
  const stop = await startListener(event => received.push(event), directory, 10);
  listeners.get(t).push(stop);
  await withLock(directory, 'events', async () => {
    const replacement = path.join(directory, 'replacement.jsonl');
    await fs.writeFile(replacement, JSON.stringify(completionEvent('claude')) + '\n');
    await fs.rename(replacement, path.join(directory, 'events.jsonl'));
  });
  await eventually(() => received.length === 1);
  assert.equal(received[0].agent, 'claude');
});

test('disconnect recovers exact ownership recorded during an interrupted setup', async t => {
  const directory = await fixture(t), agent = info('claude', directory);
  await configureAgent(agent, false, directory);
  const preferences = await loadPreferences(directory);
  preferences.pending = preferences.integrations;
  preferences.integrations = {};
  await fs.writeFile(path.join(directory, 'integrations.json'), JSON.stringify(preferences));
  assert.equal(await integrationStatus(agent, directory), 'enabled');
  await configureAgent(agent, true, directory);
  assert.notEqual(await integrationStatus(agent, directory), 'enabled');
});
