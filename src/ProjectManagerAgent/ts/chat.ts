import type { ToolCallInfo } from "./types.js";

export type MessageKind = "me" | "ai" | "error";
const MAX_CALL_LENGTH = 140;

export class Chat {
  private pending: HTMLElement | null = null;

  constructor(private container: HTMLElement) {}

  private append(el: HTMLElement): void {
    this.container.append(el);
    this.container.scrollTop = this.container.scrollHeight;
  }

  add(kind: MessageKind, text: string): void {
    const el = document.createElement("div");
    el.className = kind === "error" ? "msg ai error" : `msg ${kind}`;
    el.textContent = text;
    this.append(el);
  }

  addToolCalls(calls: ToolCallInfo[]): void {
    for (const call of calls) {
      const text = `${call.name}(${call.arguments})`;
      const el = document.createElement("div");
      el.className = "call";
      el.textContent =
        text.length > MAX_CALL_LENGTH
          ? text.slice(0, MAX_CALL_LENGTH) + "…"
          : text;
      this.append(el);
    }
  }

  clearPending(): void {
    this.pending?.remove();
    this.pending = null;
  }

  showPending(text: string): void {
    this.clearPending();
    this.pending = document.createElement("div");
    this.pending.className = "msg ai pending";
    this.pending.textContent = text;
    this.append(this.pending);
  }
}
