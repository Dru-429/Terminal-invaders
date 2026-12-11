import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export function isAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== "ESRCH"; }
}

export async function readOptional(file: string): Promise<string | undefined> {
  try { return await fs.readFile(file, "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function atomicWrite(file: string, data: string, mode = 0o600): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, data, { mode, flag: "wx" });
    await fs.rename(temporary, file);
  } finally { await fs.unlink(temporary).catch(() => {}); }
}

// Cooperating CLI processes serialize appends, rotation, cursor updates and setup.
// A live owner is never evicted, even if filesystem operations take a long time.
export async function withLock<T>(directory: string, name: string, action: () => Promise<T>): Promise<T> {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const lock = path.join(directory, `${name}.lock`);
  const owner = `${process.pid}-${randomUUID()}`;
  const prepared = path.join(directory, `.${name}-${owner}.pending`);
  // Publish an already nonempty directory atomically. Renaming onto an existing
  // nonempty lock fails on all supported platforms; there is no empty-owner gap.
  await fs.mkdir(prepared, { mode: 0o700 });
  try {
    await fs.writeFile(path.join(prepared, owner), "", { mode: 0o600 });
    for (let attempt = 0; attempt < 60; attempt++) {
      let acquired = false;
      try { await fs.rename(prepared, lock); acquired = true; }
      catch (error) {
        // Windows reports EPERM for an existing target directory.
        if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      }
      if (acquired) {
        try { return await action(); }
        finally {
          await fs.unlink(path.join(lock, owner)).catch(() => {});
          await fs.rmdir(lock).catch(() => {});
        }
      }
      const owners = await fs.readdir(lock).catch(() => []);
      for (const previous of owners) {
        const match = /^(\d+)-[a-f0-9-]{36}$/.exec(previous);
        if (match && !isAlive(Number(match[1]))) {
          // Only the cleaner that removes this unique owner may remove the
          // directory. Other cleaners cannot delete a newly acquired lock.
          await fs.unlink(path.join(lock, previous)).then(() => fs.rmdir(lock)).catch(() => {});
        }
      }
      // A cleaner may have died after removing its dead owner. Rename can
      // replace that empty directory on POSIX; Windows needs rmdir first.
      if (!owners.length) await fs.rmdir(lock).catch(() => {});
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error("Local notification storage is busy. Try again.");
  } finally {
    await fs.unlink(path.join(prepared, owner)).catch(() => {});
    await fs.rmdir(prepared).catch(() => {});
  }
}
