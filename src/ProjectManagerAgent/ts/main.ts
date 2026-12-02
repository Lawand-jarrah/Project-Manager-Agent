import {
  getTasks,
  sendChat,
  sendVoice,
  startSession,
  toggleTask,
} from "./api.js";
import { Chat } from "./chat.js";
import { TaskList } from "./tasks.js";
import { initTheme } from "./theme.js";
import type { GroupBy } from "./types.js";
import { PushToTalk, playAudio, unlockAudio, type Recording } from "./voice.js";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const input = byId<HTMLInputElement>("msg");
const sendButton = byId<HTMLButtonElement>("send");
const micButton = byId<HTMLButtonElement>("mic");
const tip = byId("tip");

const IDLE_TIP =
  "Hold the mic button or the Space key to talk. Release to send.";

const chat = new Chat(byId("chat"));
const taskList = new TaskList(byId("tree"), byId("counts"), onToggleTask);
let busy = false;

function setTip(text: string, isError = false): void {
  tip.textContent = text;
  tip.classList.toggle("error", isError);
}

function setBusy(value: boolean): void {
  busy = value;
  input.disabled = value;
  sendButton.disabled = value;
  micButton.disabled = value || !PushToTalk.isSupported();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

async function onToggleTask(id: number): Promise<void> {
  try {
    taskList.setTasks(await toggleTask(id));
  } catch (error) {
    setTip(messageOf(error), true);
  }
}

document
  .querySelectorAll<HTMLButtonElement>(".views button")
  .forEach((button) => {
    button.addEventListener("click", () => {
      document
        .querySelectorAll(".views button")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      taskList.setGroupBy(button.dataset.group as GroupBy);
    });
  });

async function sendText(): Promise<void> {
  const text = input.value.trim();
  if (!text || busy) return;

  input.value = "";
  chat.add("me", text);
  chat.showPending("Thinking…");
  setBusy(true);
  setTip(IDLE_TIP);

  try {
    const response = await sendChat(text);
    chat.clearPending();
    chat.addToolCalls(response.toolCalls);
    chat.add("ai", response.reply);
    taskList.setTasks(response.tasks);
  } catch (error) {
    chat.clearPending();
    chat.add("error", messageOf(error));
  } finally {
    setBusy(false);
    input.focus();
  }
}

sendButton.addEventListener("click", () => void sendText());
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") void sendText();
})

async function sendRecording(recording: Recording): Promise<void> {
  setBusy(true);
  chat.showPending("Listening…");
  setTip("Transcribing…");

  try {
    const response = await sendVoice(recording.blob, recording.extension);
    chat.clearPending();
    if (response.transcript) chat.add("me", response.transcript);
    chat.addToolCalls(response.toolCalls);
    chat.add("ai", response.reply);
    taskList.setTasks(response.tasks);

    if (response.audio) {
      setTip("Speaking…");
      const played = await playAudio(response.audio);
      setTip(
        played
          ? IDLE_TIP
          : "The browser blocked the audio. Click the page once and try again.",
        !played,
      );
    } else {
      setTip(IDLE_TIP);
    }
  } catch (error) {
    chat.clearPending();
    chat.add("error", messageOf(error));
    setTip(IDLE_TIP);
  } finally {
    setBusy(false);
  }
}

const pushToTalk = new PushToTalk({
  onStart: () => {
    micButton.classList.add("listening");
    setTip("Listening… release to send.");
  },
  onStop: () => micButton.classList.remove("listening"),
  onRecording: (recording) => void sendRecording(recording),
  onTooShort: () =>
    setTip("That was too short. Hold the button while you speak."),
  onMicReady: () =>
    setTip("Microphone is ready. Now hold the button and talk."),
  onError: (message) => setTip(message, true),
});

function startTalking(): void {
  if (busy) return;
  unlockAudio();
  void pushToTalk.press();
}

if (PushToTalk.isSupported()) {
  micButton.addEventListener("pointerdown", (e) => {
    micButton.setPointerCapture(e.pointerId);
    startTalking();
  });
  micButton.addEventListener("pointerup", () => pushToTalk.release());
  micButton.addEventListener("pointercancel", () => pushToTalk.release());
  window.addEventListener("blur", () => pushToTalk.release());

  const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || isTyping(e.target)) return;
    e.preventDefault();
    startTalking();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || isTyping(e.target)) return;
    e.preventDefault();
    pushToTalk.release();
  });
} else {
  micButton.disabled = true;
  setTip(
    "Voice input needs a browser with microphone support. You can still type.",
    true,
  );
}

async function start(): Promise<void> {
  initTheme(byId("theme"));
  byId("today").textContent = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  try {
    await startSession(); // every page load starts a fresh conversation
    taskList.setTasks(await getTasks());
  } catch (error) {
    setTip(`Could not reach the server. ${messageOf(error)}`, true);
  }
}

void start();
