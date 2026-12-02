export interface Recording {
  blob: Blob;
  extension: string;
}

export interface PushToTalkEvents {
  onStart(): void;
  onStop(): void;
  onRecording(recording: Recording): void;
  onTooShort(): void;
  onMicReady(): void;
  onError(message: string): void;
}

const MIN_RECORDING_MS = 400;
const MAX_RECORDING_MS = 60_000;
const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

function pickMimeType(): string | undefined {
  return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionFor(mimeType: string): string {
  if (mimeType.includes("webm")) return "webm";
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("wav")) return "wav";
  return "webm";
}

function describeMicError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Microphone access is blocked. Allow it in your browser's site settings and in System Settings > Privacy & Security > Microphone, then try again.";
  }
  if (name === "NotFoundError") {
    return "No microphone was found.";
  }
  return "The microphone could not be started.";
}

export class PushToTalk {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private held = false;
  private pressedAt = 0;
  private startedAt = 0;
  private maxTimer: number | undefined;
  private micReady = false;

  constructor(private events: PushToTalkEvents) {}

  static isSupported(): boolean {
    return (
      typeof MediaRecorder !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia
    );
  }

  get isHeld(): boolean {
    return this.held;
  }

  async press(): Promise<void> {
    if (this.held) return;
    this.held = true;
    this.pressedAt = performance.now();
    this.events.onStart();

    const alreadyAllowed = await this.isMicAllowed();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      this.held = false;
      this.events.onStop();
      this.events.onError(describeMicError(error));
      return;
    }
    this.micReady = true;

    if (!alreadyAllowed) {
      this.held = false;
      this.closeStream();
      this.events.onStop();
      this.events.onMicReady();
      return;
    }

    if (!this.held) {
      this.closeStream();
      this.reportEarlyRelease();
      return;
    }

    const mimeType = pickMimeType();
    this.chunks = [];
    this.recorder = new MediaRecorder(
      this.stream,
      mimeType ? { mimeType } : undefined,
    );
    this.recorder.addEventListener("dataavailable", (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    });
    this.recorder.addEventListener("stop", () => this.finish());
    this.startedAt = performance.now();
    this.recorder.start();
    this.maxTimer = window.setTimeout(() => this.release(), MAX_RECORDING_MS);
  }

  release(): void {
    if (!this.held) return;
    this.held = false;
    this.events.onStop();
    window.clearTimeout(this.maxTimer);

    if (this.recorder?.state === "recording") {
      this.recorder.stop();
    } else {
      this.closeStream();
    }
  }

  private async isMicAllowed(): Promise<boolean> {
    if (this.micReady) return true;
    try {
      const status = await navigator.permissions.query({
        name: "microphone" as PermissionName,
      });
      return status.state === "granted";
    } catch {
      return false;
    }
  }

  private reportEarlyRelease(): void {
    if (performance.now() - this.pressedAt > MIN_RECORDING_MS) {
      this.events.onMicReady();
    } else {
      this.events.onTooShort();
    }
  }

  private finish(): void {
    const mimeType = this.recorder?.mimeType ?? "";
    const duration = performance.now() - this.startedAt;
    this.recorder = null;
    this.closeStream();

    if (duration < MIN_RECORDING_MS || this.chunks.length === 0) {
      this.events.onTooShort();
      return;
    }
    const blob = new Blob(this.chunks, { type: mimeType });
    this.events.onRecording({ blob, extension: extensionFor(mimeType) });
  }

  private closeStream(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}

const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const player = new Audio();

export function unlockAudio(): void {
  player.src = SILENCE;
  player.play().catch(() => {
  });
}

export async function playAudio(base64Mp3: string): Promise<boolean> {
  try {
    player.src = `data:audio/mpeg;base64,${base64Mp3}`;
    await player.play();
    await new Promise<void>((resolve) => {
      player.addEventListener("ended", () => resolve(), { once: true });
      player.addEventListener("error", () => resolve(), { once: true });
    });
    return true;
  } catch {
    return false;
  }
}
