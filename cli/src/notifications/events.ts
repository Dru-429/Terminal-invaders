import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { APP_DIR } from "../utils/config.js";
import { atomicWrite, isAlive, withLock } from "./files.js";

export type Agent = "codex" | "claude";
export interface AgentNotification {
  id: string;
  agent: Agent;
  type: "agent-complete";
  message: string;
  timestamp: number;
}
export const messages = {
  codex: "Codex finished responding!",
  claude: "Claude Code finished responding!",
} as const;
export const MAX_EVENT_BYTES = 1024 * 1024;
const MAX_LINE_BYTES = 4096;
interface Cursor { pid: number; generation: string; offset: number }
interface EventState { generation: string; identity?: string; readers: Record<string, Cursor> }
async function fileIdentity(file: string): Promise<string> {
  const stat = await fs.stat(file);
  return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
}

export function validateEvent(value: unknown, now = Date.now()): AgentNotification | undefined {
  if (!value || typeof value !== "object") return;
  const event = value as AgentNotification;
  if (event.agent !== "codex" && event.agent !== "claude") return;
  if (event.type !== "agent-complete" || typeof event.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,128}$/.test(event.id) || !Number.isSafeInteger(event.timestamp) ||
      event.timestamp < 0 || event.timestamp > now + 60_000) return;
  // Never trust stored text: only our fixed messages reach the renderer.
  return { id: event.id, agent: event.agent, type: "agent-complete",
    message: messages[event.agent], timestamp: event.timestamp };
}

export function completionEvent(agent: Agent, payload?: unknown): AgentNotification | undefined {
  let id = randomUUID() as string;
  if (payload !== undefined) {
    if (!payload || typeof payload !== "object") return;
    const input = payload as Record<string, unknown>;
    if (agent === "codex" && input.type !== "agent-turn-complete") return;
    if (agent === "claude" && input.hook_event_name !== "Stop") return;
    // Codex supplies stable turn identity. Hash identifiers; never persist conversations.
    if (agent === "codex" && typeof input["thread-id"] === "string" &&
        typeof input["turn-id"] === "string") {
      id = createHash("sha256").update(JSON.stringify([input["thread-id"], input["turn-id"]])).digest("hex");
    }
  }
  return { id, agent, type: "agent-complete", message: messages[agent], timestamp: Date.now() };
}

// The file and reader positions share a short cross-process lock. At the cap,
// rotate only after EVERY live game has read the file; otherwise drop new events.
// This bounds storage even if a game is suspended, without removing unread events.
async function accessStore<T>(directory: string, action: (file: string, state: EventState, size: number) => Promise<T>): Promise<T> {
  return withLock(directory, "events", async () => {
    const file = path.join(directory, "events.jsonl");
    const metadata = path.join(directory, "event-readers.json");
    const handle = await fs.open(file, "a", 0o600);
    await handle.close();
    let state: EventState;
    try { state = JSON.parse(await fs.readFile(metadata, "utf8")); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      state = { generation: randomUUID(), readers: {} };
    }
    if (!state || typeof state.generation !== "string" || !state.readers || typeof state.readers !== "object") {
      throw new Error("Invalid notification reader metadata");
    }
    const identity = await fileIdentity(file);
    if (state.identity && state.identity !== identity) state.generation = randomUUID();
    state.identity = identity;
    for (const [id, cursor] of Object.entries(state.readers)) {
      if (!cursor || !isAlive(cursor.pid)) delete state.readers[id];
    }
    const result = await action(file, state, (await fs.stat(file)).size);
    state.identity = await fileIdentity(file);
    await atomicWrite(metadata, JSON.stringify(state));
    return result;
  });
}

export async function appendEvent(event: AgentNotification, directory = APP_DIR): Promise<boolean> {
  const valid = validateEvent(event);
  if (!valid) return false;
  const line = JSON.stringify(valid) + "\n";
  return accessStore(directory, async (file, state, size) => {
    if (size + Buffer.byteLength(line) > MAX_EVENT_BYTES) {
      if (Object.values(state.readers).some(reader => reader.generation !== state.generation || reader.offset < size)) return false;
      // Replacing the file is atomic. New inode identity detects a crash before
      // the generation metadata is saved (size alone cannot detect every reset).
      await atomicWrite(file, "");
      state.generation = randomUUID();
    }
    await fs.appendFile(file, line, { mode: 0o600 });
    return true;
  });
}

export async function startListener(onEvent: (event: AgentNotification) => void, directory = APP_DIR,
    intervalMs = 250): Promise<() => Promise<void>> {
  const id = randomUUID();
  const started = Date.now();
  let generation = "";
  let pending = Buffer.alloc(0);
  let discarding = false;
  const seen = new Set<string>();
  await accessStore(directory, async (_file, state, size) => {
    generation = state.generation;
    state.readers[id] = { pid: process.pid, generation, offset: size };
  });
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  let inFlight: Promise<void> = Promise.resolve();
  const poll = async () => {
    const chunk = await accessStore(directory, async (file, state, size) => {
      const cursor = state.readers[id];
      if (!cursor) throw new Error("Notification listener was removed");
      if (cursor.generation !== state.generation || cursor.offset > size) {
        cursor.generation = state.generation;
        cursor.offset = 0;
      }
      if (generation !== cursor.generation) {
        generation = cursor.generation;
        pending = Buffer.alloc(0);
        discarding = false;
      }
      const buffer = Buffer.alloc(Math.min(64 * 1024, size - cursor.offset));
      const handle = await fs.open(file, "r");
      try {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, cursor.offset);
        cursor.offset += bytesRead;
        return buffer.subarray(0, bytesRead);
      } finally { await handle.close(); }
    });
    let data = Buffer.concat([pending, chunk]);
    let newline: number;
    while ((newline = data.indexOf(10)) !== -1) {
      const line = data.subarray(0, newline);
      data = data.subarray(newline + 1);
      if (!discarding && line.length <= MAX_LINE_BYTES) {
        try {
          const event = validateEvent(JSON.parse(line.toString("utf8")));
          if (event && event.timestamp >= started && !seen.has(event.id)) {
            seen.add(event.id);
            if (seen.size > 4096) seen.delete(seen.values().next().value!);
            if (!closed) onEvent(event);
          }
        } catch { /* Partial, malformed and untrusted lines never stop the game. */ }
      }
      discarding = false;
    }
    if (data.length > MAX_LINE_BYTES) discarding = true;
    pending = discarding ? Buffer.alloc(0) : Buffer.from(data);
  };
  const schedule = () => {
    timer = setTimeout(() => {
      inFlight = poll().catch(() => {}).finally(() => { if (!closed) schedule(); });
    }, intervalMs);
    timer.unref();
  };
  schedule();
  return async () => {
    closed = true;
    clearTimeout(timer);
    await inFlight;
    await accessStore(directory, async (_file, state) => { delete state.readers[id]; }).catch(() => {});
  };
}
