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
let previousFrame = "";
let previousWidth = 0;
let previousHeight = 0;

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

  // Keep the fixed game canvas inside the visible terminal after a resize.
  // Leave its last column/row unused to avoid automatic wrapping and scrolling.
  const visibleRows = Math.min(maxLines, Math.max(0, term.height - 1));
  const visibleCols = Math.max(0, term.width - 1);
  const frame = Array.from({ length: visibleRows }, () => Array<string>(visibleCols).fill(" "));
  for (let y = 0; y < visibleRows; y++) {
    const aLine = alienLines[y] || "";
    const sLine = shipLines[y] || "";
    const nLine = nukeLines[y] || "";

    const maxCols = Math.min(Math.max(aLine.length, sLine.length, nLine.length), visibleCols);

    for (let x = 0; x < maxCols; x++) {
      const sChar = sLine[x];
      const aChar = aLine[x];
      const nChar = nLine[x];

      if (!isBlank(sChar)) {
        frame[y]![x] = chalk.yellow(sChar);
      } else if (!isBlank(nChar)) {
        if (y > 0 && isBlank(nLine[x])) {
          frame[y]![x] = chalk.magenta(nChar);
        } else {
          frame[y]![x] = chalk.red(nChar);
        }
      } else if (!isBlank(aChar)) {
        frame[y]![x] = chalk.white(aChar);
      }
    }
  }

  const writeAt = (x: number, y: number, color: "white" | "brightBlue" | "brightGreen" | "red", text: string) => {
    const row = frame[y - 1];
    if (!row) return;
    for (let i = 0; i < text.length && x - 1 + i < visibleCols; i++) {
      row[x - 1 + i] = term.str[color](text[i]!);
    }
  };
  const highestScore = getStats().highestScore;
  writeAt(28, 2, "white", "← → Move | Auto Fire | R Restart");
  writeAt(2, 1, "brightBlue", ` SCORE: ${String(game.score).padStart(5, "0")} `);
  writeAt(60, 1, "brightGreen", `HIGHEST SCORE: ${String(highestScore).padStart(5, "0")} `);

  if (game.gameOver) {
    const msg = figlet.textSync("GAME OVER");
    const lines = msg.split("\n");

    lines.forEach((line, index) => {
      writeAt(10, 6 + index, "red", line);
    });
    writeAt(30, 12, "brightBlue", `SCORE: ${game.score}`);
    writeAt(30, 13, "brightGreen", `HIGHEST SCORE: ${highestScore}`);
  }

  const notification = notifications.current();
  const banner = notification ? bannerText(notification.message, term.width, term.height) : "";
  if (banner) writeAt(2, 2, "brightGreen", banner);

  // Composite the HUD and overlays before writing: the terminal must never see
  // an intermediate canvas that erases GAME OVER. Static frames need no output,
  // but notification changes, restart and resizing still trigger a repaint.
  const rendered = frame.map(row => row.join("")).join("\n");
  if (rendered !== previousFrame || term.width !== previousWidth || term.height !== previousHeight) {
    process.stdout.write(term.str.moveTo(1, 1) + rendered);
    previousFrame = rendered;
    previousWidth = term.width;
    previousHeight = term.height;
  }
}
