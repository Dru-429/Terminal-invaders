import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "smol-toml";
import { APP_DIR } from "../utils/config.js";
import { atomicWrite, readOptional, withLock } from "../notifications/files.js";
import type { Agent } from "../notifications/events.js";

export const agentNames = { codex: "Codex CLI", claude: "Claude Code" } as const;
const marker = "# Terminal Invaders completion hook (managed)\n";
const cliPath = fileURLToPath(new URL("../index.js", import.meta.url));
type Hook = { type: "command"; command: string; args: string[]; timeout: number };
interface OwnedIntegration { file: string; command: string[] | Hook }
export interface Preferences {
  onboardingCompleted?: boolean;
  integrations: Partial<Record<Agent, OwnedIntegration>>;
  pending?: Partial<Record<Agent, OwnedIntegration>>;
}
export interface AgentInfo { agent: Agent; file: string; detected: boolean }

export function configPaths(env = process.env, home = os.homedir()): Record<Agent, string> {
  return {
    codex: path.join(path.resolve(env.CODEX_HOME || path.join(home, ".codex")), "config.toml"),
    claude: path.join(path.resolve(env.CLAUDE_CONFIG_DIR || path.join(home, ".claude")), "settings.json"),
  };
}

async function onPath(name: string): Promise<boolean> {
  const extensions = process.platform === "win32" ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";") : [""];
  for (const directory of (process.env.PATH || "").split(path.delimiter)) {
    if (!directory) continue;
    for (const extension of extensions) {
      try {
        await fs.access(path.join(directory.replace(/^"|"$/g, ""), name + extension),
          process.platform === "win32" ? fs.constants.F_OK : fs.constants.X_OK);
        return true;
      } catch { /* Detection never executes an agent. */ }
    }
  }
  return false;
}

export async function detectAgents(paths = configPaths()): Promise<AgentInfo[]> {
  return Promise.all((["codex", "claude"] as Agent[]).map(async agent => ({ agent, file: paths[agent],
    detected: await fs.stat(paths[agent]).then(() => true, () => false) ||
      await fs.stat(path.dirname(paths[agent])).then(() => true, () => false) || await onPath(agent),
  })));
}

export async function loadPreferences(directory = APP_DIR): Promise<Preferences> {
  const raw = await readOptional(path.join(directory, "integrations.json"));
  if (raw === undefined) return { integrations: {} };
  const value = JSON.parse(raw);
  if (!isObject(value) || !isObject(value.integrations)) throw new Error("Invalid integrations.json; preserve it and repair it before setup.");
  return value as unknown as Preferences;
}

export async function completeOnboarding(directory = APP_DIR): Promise<void> {
  await withLock(directory, "integrations", async () => {
    const preferences = await loadPreferences(directory);
    preferences.onboardingCompleted = true;
    await atomicWrite(path.join(directory, "integrations.json"), JSON.stringify(preferences, null, 2));
  });
}

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseConfig(agent: Agent, raw: string): Record<string, any> {
  let value: unknown;
  try { value = agent === "codex" ? parse(raw, { integersAsBigInt: true }) : JSON.parse(raw); }
  catch { throw new Error("Cannot parse agent configuration; file left unchanged."); }
  if (!isObject(value)) throw new Error("Configuration must contain an object.");
  if (agent === "claude" && value.hooks !== undefined) {
    if (!isObject(value.hooks) || (value.hooks.Stop !== undefined &&
        (!Array.isArray(value.hooks.Stop) || value.hooks.Stop.some((entry: unknown) =>
          !isObject(entry) || !Array.isArray(entry.hooks) || entry.hooks.some((hook: unknown) => !isObject(hook)))))) {
      throw new Error("Cannot safely parse existing Claude Stop hooks.");
    }
  }
  return value;
}

function commandFor(agent: Agent): string[] | Hook {
  const args = [cliPath, "notify", agent, "--terminal-invaders-hook"];
  return agent === "codex" ? [process.execPath, ...args] :
    { type: "command", command: process.execPath, args, timeout: 5 };
}

function hasOwned(agent: Agent, config: Record<string, any>, owned?: OwnedIntegration): boolean {
  if (!owned) return false;
  if (agent === "codex") return isDeepStrictEqual(config.notify, owned.command);
  return config.hooks?.Stop?.some((entry: any) => entry.hooks.some((hook: unknown) => isDeepStrictEqual(hook, owned.command))) ?? false;
}

async function updateConfig(file: string, before: string | undefined, after: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(file).catch(error => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (stat && (!stat.isFile() || stat.isSymbolicLink())) throw new Error("Refusing to replace a symlink or non-file configuration.");
  if (await readOptional(file) !== before) throw new Error("Configuration changed during setup; retry.");
  if (before !== undefined) {
    await fs.writeFile(`${file}.terminal-invaders-${Date.now()}-${randomUUID()}.bak`, before, { flag: "wx", mode: 0o600 });
  }
  // Recheck after backup. Agent editors do not share our advisory setup lock.
  if (await readOptional(file) !== before) throw new Error("Configuration changed during backup; retry.");
  await atomicWrite(file, after, stat ? stat.mode & 0o777 : 0o600);
}

function removeCodex(raw: string, config: Record<string, any>, command: unknown): string {
  const block = marker + `notify = ${JSON.stringify(command)}\n`;
  if (raw.startsWith(block)) {
    const rest = raw.slice(block.length);
    const expected = Object.assign(Object.create(null), config);
    delete expected.notify;
    if (isDeepStrictEqual(parse(rest, { integersAsBigInt: true }), expected)) return rest;
  }
  // User reformatted the managed key. A real TOML parser/serializer preserves
  // every setting, including nested tables; comments may be reformatted here.
  delete config.notify;
  return stringify(config);
}

export async function integrationStatus(info: AgentInfo, directory = APP_DIR): Promise<string> {
  try {
    const preferences = await loadPreferences(directory);
    const raw = await readOptional(info.file);
    const config = parseConfig(info.agent, raw ?? (info.agent === "codex" ? "" : "{}"));
    const owned = [preferences.integrations[info.agent], preferences.pending?.[info.agent]];
    if (owned.some(entry => entry?.file === info.file && hasOwned(info.agent, config, entry))) return "enabled";
    if (info.agent === "codex" && config.notify !== undefined) return "existing notify command (left unchanged)";
    return info.detected ? "detected; not enabled" : "not detected";
  } catch (error) { return `unavailable: ${(error as Error).message}`; }
}

export async function configureAgent(info: AgentInfo, remove = false, directory = APP_DIR): Promise<string> {
  return withLock(directory, "integrations", async () => {
    const preferences = await loadPreferences(directory);
    const saved = preferences.integrations[info.agent] ?? preferences.pending?.[info.agent];
    // Disconnect also works after custom config env vars have changed.
    const file = remove && saved ? saved.file : info.file;
    if (!remove && saved && saved.file !== file) throw new Error("A different configuration directory is already connected. Disconnect it first.");
    const raw = await readOptional(file);
    const config = parseConfig(info.agent, raw ?? (info.agent === "codex" ? "" : "{}"));
    const actual = [preferences.integrations[info.agent], preferences.pending?.[info.agent]]
      .find(entry => entry?.file === file && hasOwned(info.agent, config, entry));
    const owned = !!actual;
    if (remove && !owned) return "No unchanged Terminal Invaders hook found; settings left unchanged.";
    const command = commandFor(info.agent);
    if (!remove && owned && isDeepStrictEqual(actual?.command, command)) return "Already enabled.";
    let after: string;
    if (info.agent === "codex") {
      if (!remove && config.notify !== undefined && !owned) throw new Error("Existing Codex notify command conflicts; left unchanged.");
      const base = owned ? removeCodex(raw ?? "", config, actual!.command) : raw ?? "";
      after = remove ? base : marker + `notify = ${JSON.stringify(command)}\n` + base;
      parse(after, { integersAsBigInt: true }); // Validate without rounding existing TOML integers.
    } else {
      if (owned) {
        config.hooks.Stop = config.hooks.Stop.flatMap((entry: any) => {
          if (!entry.hooks.some((hook: unknown) => isDeepStrictEqual(hook, actual!.command))) return [entry];
          const hooks = entry.hooks.filter((hook: unknown) => !isDeepStrictEqual(hook, actual!.command));
          return hooks.length || Object.keys(entry).some(key => key !== "hooks") ? [{ ...entry, hooks }] : [];
        });
      }
      if (!remove) {
        config.hooks ??= {};
        config.hooks.Stop ??= [];
        config.hooks.Stop.push({ hooks: [command] });
      }
      after = JSON.stringify(config, null, 2) + "\n";
    }
    if (!remove) {
      // Persist exact ownership before installing: recovery/disconnect remains
      // possible if the process exits between the two atomic file replacements.
      preferences.pending ??= {};
      preferences.pending[info.agent] = { file, command };
      await atomicWrite(path.join(directory, "integrations.json"), JSON.stringify(preferences, null, 2));
    }
    await updateConfig(file, raw, after);
    if (remove) {
      delete preferences.integrations[info.agent];
    } else preferences.integrations[info.agent] = { file, command };
    if (preferences.pending) delete preferences.pending[info.agent];
    await atomicWrite(path.join(directory, "integrations.json"), JSON.stringify(preferences, null, 2));
    return remove ? "Disconnected. Restart the agent to reload hooks." : "Enabled. Restart the agent; review Claude hooks in /hooks if requested.";
  });
}
