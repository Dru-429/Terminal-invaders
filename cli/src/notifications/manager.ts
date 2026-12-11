import type { AgentNotification } from "./events.js";

export class NotificationManager {
  private queue: AgentNotification[] = [];
  private seen = new Set<string>();
  private active: { event: AgentNotification; expiresAt: number } | undefined;

  receive(event: AgentNotification): void {
    if (this.seen.has(event.id)) return;
    this.seen.add(event.id);
    if (this.seen.size > 4096) this.seen.delete(this.seen.values().next().value!);
    if (this.queue.length < 8) this.queue.push(event);
  }

  current(now = Date.now()): AgentNotification | undefined {
    if (this.active && now >= this.active.expiresAt) this.active = undefined;
    if (!this.active) {
      const event = this.queue.shift();
      if (event) this.active = { event, expiresAt: now + 5000 };
    }
    return this.active?.event;
  }
}

export const notifications = new NotificationManager();

// Keep the complete score row and controls intact. The left portion of row 2
// is unused by the existing renderer; clamp again on every frame after resize.
export function bannerText(message: string, width: number, height: number): string {
  const available = Math.min(25, Math.floor(width) - 2);
  if (height < 2 || available < 8) return "";
  const text = `✓ ${message.replace(" finished responding!", " finished!")}`;
  return text.length <= available ? text : text.slice(0, available - 1) + "…";
}
