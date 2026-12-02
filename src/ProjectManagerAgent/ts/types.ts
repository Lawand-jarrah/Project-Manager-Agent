type Priority = "low" | "medium" | "high";
type GroupBy = "project" | "date" | "priority";

interface TaskItem {
  id: number;
  name: string;
  completed: boolean;
  project: string;
  priority: Priority;
  dueDate: string | null;
  parentId: number | null;
  createdAt: string;
}

interface ToolCallInfo {
  name: string;
  arguments: string;
}

interface ChatResponse {
  reply: string;
  toolCalls: ToolCallInfo[];
  tasks: TaskItem[];
}

interface VoiceResponse {
  transcript: string;
  reply: string;
  audio: string | null;
  toolCalls: ToolCallInfo[];
  tasks: TaskItem[];
}

export type {
  Priority,
  GroupBy,
  TaskItem,
  ToolCallInfo,
  ChatResponse,
  VoiceResponse,
};
