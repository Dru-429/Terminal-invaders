#!/usr/bin/env node

// Keep hook execution isolated from terminal-kit, player onboarding and the API.
const [command, ...args] = process.argv.slice(2);
if (command === "notify") {
  try {
    const { notify } = await import("./notifications/command.js");
    await notify(args);
  } catch { /* Completion hooks must never interrupt the agent. */ }
} else if (command === "setup" || command === "disconnect") {
  const { runSetup } = await import("./integrations/setup.js");
  await runSetup(command);
} else if (command === "status") {
  const { showStatus } = await import("./integrations/setup.js");
  await showStatus();
} else if (command) {
  process.stdout.write("Usage: terminal-invaders [notify codex|claude | setup | status | disconnect]\n");
  if (command !== "--help" && command !== "-h") process.exitCode = 1;
} else {
  const { launch } = await import("./game/launch.js");
  await launch();
}
