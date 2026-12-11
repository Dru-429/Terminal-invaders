import pkg from "terminal-kit";
import figlet from "figlet";
import chalk from "chalk";
import {
  alienCanvas,
  alienCtx,
  shipCanvas,
  shipCtx,
  nukeCanvas,
  nukeCtx,
  game,
  BOUNDARY_MIN_X,
  BOUNDARY_MAX_X,
  BOUNDARY_MIN_Y,
  BOUNDARY_MAX_Y,
} from "./state.js";
import { drawShip } from "./ship.js";
import { drawAlien } from "./aliens.js";
import { drawNukes } from "./nukes.js";
import { getStats } from "../services/score.service.js";
import { notifications, bannerText } from "../notifications/manager.js";

const { terminal: term } = pkg;

function isBlank(char: string | undefined): boolean {
  return !char || char === " " || char === "\u2800";
}

export function render(): void {
  alienCtx.clearRect(0, 0, 160, 80);
  shipCtx.clearRect(0, 0, 160, 80);
  nukeCtx.clearRect(0, 0, 160, 80);

  shipCtx.fillRect(
    BOUNDARY_MIN_X,
    BOUNDARY_MIN_Y,
    BOUNDARY_MAX_X - BOUNDARY_MIN_X,
    1
  );
  shipCtx.fillRect(
    BOUNDARY_MIN_X,
    BOUNDARY_MAX_Y,
    BOUNDARY_MAX_X - BOUNDARY_MIN_X,
    1
  );
  shipCtx.fillRect(
    BOUNDARY_MIN_X,
    BOUNDARY_MIN_Y,
    1,
    BOUNDARY_MAX_Y - BOUNDARY_MIN_Y
  );
  shipCtx.fillRect(
    BOUNDARY_MAX_X,
    BOUNDARY_MIN_Y,
    1,
    BOUNDARY_MAX_Y - BOUNDARY_MIN_Y
  );

  game.alienArray.forEach((alien) => {
    if (alien.alive) drawAlien(alienCtx, alien.x, alien.y);
  });

  drawShip(shipCtx, game.ship.x, game.ship.y);

  game.bulletArray.forEach((bullet) => {
    shipCtx.fillRect(bullet.x, bullet.y, 1, 3);
  });

  drawNukes(nukeCtx);

  const alienLines = alienCanvas.toString().split("\n");
  const shipLines = shipCanvas.toString().split("\n");
  const nukeLines = nukeCanvas.toString().split("\n");

  const maxLines = Math.max(
    alienLines.length,
    shipLines.length,
    nukeLines.length
  );

  let rendered = "";

  // Keep the fixed game canvas inside the visible terminal after a resize.
  // Leave its last column/row unused to avoid automatic wrapping and scrolling.
  const visibleRows = Math.min(maxLines, Math.max(0, term.height - 1));
  for (let y = 0; y < visibleRows; y++) {
    const aLine = alienLines[y] || "";
    const sLine = shipLines[y] || "";
    const nLine = nukeLines[y] || "";

    const maxCols = Math.min(Math.max(aLine.length, sLine.length, nLine.length), Math.max(0, term.width - 1));

    for (let x = 0; x < maxCols; x++) {
      const sChar = sLine[x];
      const aChar = aLine[x];
      const nChar = nLine[x];

      if (!isBlank(sChar)) {
        rendered += chalk.yellow(sChar);
      } else if (!isBlank(nChar)) {
        if (y > 0 && isBlank(nLine[x])) {
          rendered += chalk.magenta(nChar);
        } else {
          rendered += chalk.red(nChar);
        }
      } else if (!isBlank(aChar)) {
        rendered += chalk.white(aChar);
      } else {
        rendered += " ";
      }
    }

    if (y + 1 < visibleRows) rendered += "\n";
  }

  term.moveTo(1, 1);
  process.stdout.write(rendered);

  const writeAt = (x: number, y: number, color: string, text: string) => {
    if (y < term.height && x < term.width) term.moveTo(x, y)[color](text.slice(0, term.width - x));
  };
  writeAt(28, 2, "white", "← → Move | Auto Fire | R Restart");
  writeAt(2, 1, "brightBlue", ` SCORE: ${String(game.score).padStart(5, "0")} `);
  writeAt(60, 1, "brightGreen", `HIGHEST SCORE: ${String(getStats().highestScore).padStart(5, "0")} `);

  if (game.gameOver) {
    const msg = figlet.textSync("GAME OVER");
    const lines = msg.split("\n");

    lines.forEach((line, index) => {
      writeAt(10, 6 + index, "red", line);
    });
    writeAt(30, 12, "brightBlue", `SCORE: ${game.score}`);
    writeAt(30, 13, "brightGreen", `HIGHEST SCORE: ${getStats().highestScore}`);
  }

  const notification = notifications.current();
  const banner = notification ? bannerText(notification.message, term.width, term.height) : "";
  if (banner) term.moveTo(2, 2).brightGreen(banner);
}
