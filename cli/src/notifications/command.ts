import { appendEvent, completionEvent } from "./events.js";

async function readInput(): Promise<string | undefined> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = (value?: string) => {
      clearTimeout(timer);
      process.stdin.off("data", data);
      process.stdin.off("end", end);
      process.stdin.off("error", failed);
      process.stdin.pause();
      resolve(value);
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1024 * 1024) finish();
      else chunks.push(chunk);
    };
    const end = () => finish(Buffer.concat(chunks).toString("utf8"));
    const failed = () => finish();
    const timer = setTimeout(failed, 500);
    process.stdin.on("data", data).once("end", end).once("error", failed);
    process.stdin.resume();
  });
}

export async function notify(args: string[]): Promise<void> {
  const [agent, ...rest] = args;
  if (agent !== "codex" && agent !== "claude") return;
  const hook = rest[0] === "--terminal-invaders-hook";
  const supplied = hook ? rest.slice(1) : rest;
  let payload: unknown;
  if (agent === "codex") {
    if (supplied.length > 1 || (hook && !supplied.length)) return;
    if (supplied.length) {
      if (supplied[0]!.length > 1024 * 1024) return;
      try { payload = JSON.parse(supplied[0]!); } catch { return; }
    }
  } else {
    if (supplied.length) return;
    if (hook || !process.stdin.isTTY) {
      const raw = await readInput();
      if (raw?.trim()) {
        try { payload = JSON.parse(raw); } catch { return; }
      } else if (hook || raw === undefined) return;
    }
  }
  const event = completionEvent(agent, payload);
  if (event) await appendEvent(event);
}
