// Run in a subprocess with an isolated home; score reads never touch real data.
import assert from 'node:assert/strict';
import pkg from 'terminal-kit';
import { render } from '../dist/game/renderer.js';
import { resetGame, gameLoop, stopGameLoop } from '../dist/game/gameLoop.js';
import { setupControls } from '../dist/game/controls.js';
import { game } from '../dist/game/state.js';
import { notifications } from '../dist/notifications/manager.js';
import { startListener } from '../dist/notifications/events.js';
import { setTimeout as delay } from 'node:timers/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const term = pkg.terminal;
let width = 100, height = 30;
Object.defineProperty(term, 'width', { get: () => width });
Object.defineProperty(term, 'height', { get: () => height });
const writes = [];
const colors = Object.fromEntries(['white', 'brightBlue', 'brightGreen', 'red'].map(color =>
  [color, text => { writes.push({ color, text }); }]));
Object.defineProperty(term, 'moveTo', { value: (x, y) => {
  assert.ok(x >= 1 && x <= width && y >= 1 && y <= height);
  return Object.fromEntries(Object.entries(colors).map(([color, fn]) => [color, text => {
    assert.ok(text.length < width - x + 1);
    fn(text);
  }]));
} });
const originalWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = text => {
  for (const line of String(text).split('\n')) assert.ok(line.replace(/\x1b\[[0-9;]*m/g, '').length < width);
  return true;
};
resetGame();
let quit = false;
setupControls(resetGame, () => {}, () => { quit = true; });
const x = game.ship.x;
term.emit('key', 'LEFT');
assert.equal(game.ship.x, x - 4);
const stop = await startListener(event => notifications.receive(event), undefined, 20);
const result = await promisify(execFile)(process.execPath,
  [fileURLToPath(new URL('../dist/index.js', import.meta.url)), 'notify', 'codex']);
assert.equal(result.stdout, '');
assert.equal(result.stderr, '');
await delay(150);
render();
assert.ok(writes.some(write => write.text.includes('Codex finished!')));
gameLoop();
const initialAlienX = game.alienArray[0].x;
await delay(100);
assert.notEqual(game.alienArray[0].x, initialAlienX);
stopGameLoop();
width = 18; height = 8;
render();
width = 6; height = 1;
render();
width = 100; height = 30;
writes.length = 0;
notifications.current(Date.now() + 5001);
render();
assert.ok(!writes.some(write => write.text.includes('finished!')));
term.emit('key', 'CTRL_C');
assert.ok(quit);
await stop();
originalWrite('renderer verified\n');
