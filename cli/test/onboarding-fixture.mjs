import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { APP_DIR } from '../dist/utils/config.js';
import { runSetup } from '../dist/integrations/setup.js';
import { loadPreferences } from '../dist/integrations/configuration.js';

Object.defineProperty(process.stdin, 'isTTY', { value: true });
Object.defineProperty(process.stdout, 'isTTY', { value: true });
process.env.PATH = '';
const write = process.stdout.write.bind(process.stdout);
let output = '', prompts = 0;
process.stdout.write = text => { output += text; return true; };
readline.createInterface = () => ({
  question: async () => { prompts++; return ''; },
  close: () => {},
});
await runSetup('onboarding');
assert.equal(output, '');
assert.equal(prompts, 0);
assert.equal((await loadPreferences()).onboardingCompleted, true);

// An existing player updating to this version gets exactly one optional screen.
await fs.unlink(path.join(APP_DIR, 'integrations.json'));
await fs.writeFile(path.join(APP_DIR, 'player.json'), JSON.stringify({ username: 'existing-player' }));
await fs.mkdir(process.env.CODEX_HOME, { recursive: true });
await runSetup('onboarding');
assert.ok(output.includes('AGENT INTEGRATION'));
assert.equal(prompts, 1);
await runSetup('onboarding');
assert.equal(prompts, 1);
assert.equal(await fs.stat(path.join(process.env.CODEX_HOME, 'config.toml')).then(() => true, () => false), false);
write('onboarding verified\n');
