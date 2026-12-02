import type { ChatResponse, TaskItem, VoiceResponse } from "./types.js";

const SESSION_HEADER = "X-Session-Id";

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let sessionId: string | null = null;

async function startSession(): Promise<void> {
  const response = await fetch("/api/session", { method: "POST" });
  if (!response.ok) {
    throw new ApiError("Could not start a session.", response.status);
  }
  const body = (await response.json()) as { sessionId: string };
  sessionId = body.sessionId;
}

async function readError(response: Response): Promise<ApiError> {
  let message = `The server answered with status ${response.status}.`;
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) {
      message = body.error;
    }
  } catch {}
  return new ApiError(message, response.status);
}

async function sessionRequest<T>(
  path: string,
  body: BodyInit,
  contentType?: string,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (sessionId === null) {
      await startSession();
    }

    const headers: Record<string, string> = { [SESSION_HEADER]: sessionId! };
    if (contentType) {
      headers["Content-Type"] = contentType;
    }

    const response = await fetch(path, { method: "POST", headers, body });
    if (response.status === 404 && attempt === 0) {
      sessionId = null;
      continue;
    }
    if (!response.ok) {
      throw await readError(response);
    }
    return (await response.json()) as T;
  }
  throw new ApiError("Could not reach a session.", 404);
}

async function getTasks(): Promise<TaskItem[]> {
  const response = await fetch("/api/tasks");
  if (!response.ok) {
    throw await readError(response);
  }
  return (await response.json()) as TaskItem[];
}

async function toggleTask(id: number): Promise<TaskItem[]> {
  const response = await fetch(`/api/tasks/${id}/toggle`, { method: "POST" });
  if (!response.ok) {
    throw await readError(response);
  }
  return (await response.json()) as TaskItem[];
}

function sendChat(message: string): Promise<ChatResponse> {
  return sessionRequest<ChatResponse>(
    "/api/chat/",
    JSON.stringify({ message }),
    "application/json",
  );
}

function sendVoice(audio: Blob, extension: string): Promise<VoiceResponse> {
  const form = new FormData();
  form.append("audio", audio, `speech.${extension}`);
  return sessionRequest<VoiceResponse>("/api/voice", form);
}

export { ApiError, startSession, getTasks, toggleTask, sendChat, sendVoice };
