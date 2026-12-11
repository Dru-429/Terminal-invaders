// Run in a subprocess with an isolated home; score reads never touch real data.
import assert from 'node:assert/strict';
import pkg from 'terminal-kit';
import figlet from 'figlet';
import { render } from '../dist/game/renderer.js';
import { resetGame, gameLoop, stopGameLoop } from '../dist/game/gameLoop.js';
import { setupControls } from '../dist/game/controls.js';
import { game } from '../dist/game/state.js';
import { notifications } from '../dist/notifications/manager.js';
import { completionEvent, startListener } from '../dist/notifications/events.js';
import { setTimeout as delay } from 'node:timers/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const term = pkg.terminal;
let width = 100, height = 30;
Object.defineProperty(term, 'width', { get: () => width });
Object.defineProperty(term, 'height', { get: () => height });
const frames = [];
Object.defineProperty(term, 'moveTo', { value: () => {
  assert.fail('Canvas and overlays must be buffered into the same terminal write');
} });
const originalWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = text => {
  const frame = String(text).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  for (const line of frame.split('\n')) assert.ok(line.length < width);
  assert.ok(frame.split('\n').length <= height);
  frames.push(frame);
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
assert.ok(frames.some(frame => frame.includes('Codex finished!')));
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
frames.length = 0;
notifications.current(Date.now() + 5001);
render();
assert.ok(!frames.some(frame => frame.includes('finished!')));

game.gameOver = true;
frames.length = 0;
render();
assert.equal(frames.length, 1, 'Game-over canvas and overlay are emitted in one write');
const gameOverLines = figlet.textSync('GAME OVER').split('\n');
const assertGameOver = frame => {
  const rows = frame.split('\n');
  for (let i = 0; i < gameOverLines.length; i++) {
    assert.equal(rows[5 + i].slice(9, 9 + gameOverLines[i].length), gameOverLines[i]);
  }
};
assertGameOver(frames[0]);
for (let i = 0; i < 30; i++) render();
assert.equal(frames.length, 1, 'An unchanged game-over screen is not repeatedly erased');

notifications.receive(completionEvent('claude'));
render();
assert.equal(frames.length, 2);
assert.ok(frames[1].includes('Claude Code finished!'));
assertGameOver(frames[1]);
render();
assert.equal(frames.length, 2);
notifications.current(Date.now() + 5001);
render();
assert.equal(frames.length, 3, 'Notification expiry repaints a static game-over screen');
assert.ok(!frames[2].includes('finished!'));
assertGameOver(frames[2]);

width = 18; height = 8;
render();
assert.equal(frames.length, 4);
width = 100; height = 30;
render();
assert.equal(frames.length, 5);
assertGameOver(frames[4]);
height = 31;
render();
assert.equal(frames.length, 6, 'Resize repaints even when composed text is unchanged');
term.emit('key', 'r');
assert.equal(game.gameOver, false);
render();
assert.equal(frames.length, 7);
assert.notEqual(frames[6].split('\n')[5].slice(9, 9 + gameOverLines[0].length), gameOverLines[0]);
term.emit('key', 'CTRL_C');
assert.ok(quit);
await stop();
originalWrite('renderer verified\n');
