import pkg from "terminal-kit";
import { setupControls } from "./controls.js";
import { resetGame, gameLoop, stopGameLoop, clampShip } from "./gameLoop.js";
import { initializePlayer } from "../services/player.service.js";
import { runSetup } from "../integrations/setup.js";
import { startListener } from "../notifications/events.js";
import { notifications } from "../notifications/manager.js";

const { terminal: term } = pkg;

export async function launch(): Promise<void> {
  await runSetup("onboarding");
  await initializePlayer();

  const stopListener = await startListener(event => notifications.receive(event)).catch(() => undefined);
  let exiting = false;
  const quit = async () => {
    if (exiting) return;
    exiting = true;
    stopGameLoop();
    await stopListener?.();
    term.grabInput(false);
    term.hideCursor(false);
    term.styleReset();
    process.exit();
  };
  process.once("SIGINT", quit);
  process.once("SIGTERM", quit);
  process.once("exit", () => { term.hideCursor(false); });

  term.hideCursor(true);
  term.grabInput(true);
  setupControls(resetGame, clampShip, () => { void quit(); });
  resetGame();
  gameLoop();
}
