import type { GroupBy, Priority, TaskItem } from "./types.js";

const PRIORITY_ORDER: Priority[] = ["high", "medium", "low"];
const PRIORITY_LABEL: Record<Priority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};
const DATE_ORDER = [
  "Overdue",
  "Today",
  "This week",
  "Later",
  "No data",
  "Done",
];
const DEFAULT_PROJECT = "Inbox";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseDate(text: string): Date {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

function daysFromToday(text: string): number {
  return Math.round(
    (parseDate(text).getTime() - startOfToday().getTime()) / MS_PER_DAY,
  );
}

function dateBucket(task: TaskItem): string {
  if (task.completed) return "Done";
  if (task.dueDate === null) return "No date";
  const days = daysFromToday(task.dueDate);
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days <= 7) return "This week";
  return "Later";
}

function dueLabel(dueDate: string): string {
  const days = daysFromToday(dueDate);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  const date = parseDate(dueDate);
  if (days > 1 && days < 7)
    return date.toLocaleDateString("en-US", { weekday: "short" });
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface Group {
  key: string;
  label: string;
  tasks: TaskItem[];
}

function buildGroups(tasks: TaskItem[], groupBy: GroupBy): Group[] {
  const topLevel = tasks.filter((t) => t.parentId === null);

  if (groupBy === "priority") {
    return PRIORITY_ORDER.map((p) => ({
      key: p,
      label: PRIORITY_LABEL[p],
      tasks: topLevel.filter((t) => t.priority === p),
    })).filter((g) => g.tasks.length > 0);
  }

  if (groupBy === "date") {
    return DATE_ORDER.map((name) => ({
      key: name,
      label: name,
      tasks: topLevel.filter((t) => dateBucket(t) === name),
    })).filter((g) => g.tasks.length > 0);
  }

  const projects = [...new Set(topLevel.map((t) => t.project))].sort((a, b) => {
    if (a === DEFAULT_PROJECT) return -1;
    if (b === DEFAULT_PROJECT) return 1;
    return a.localeCompare(b);
  });
  return projects.map((name) => ({
    key: name,
    label: name,
    tasks: topLevel.filter((t) => t.project === name),
  }));
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export class TaskList {
  private tasks: TaskItem[] = [];
  private groupBy: GroupBy = "project";
  private collapsed = new Set<string>();
  private selectedId: number | null = null;

  constructor(
    private tree: HTMLElement,
    private counts: HTMLElement,
    private onToggle: (id: number) => void,
  ) {}

  setTasks(tasks: TaskItem[]): void {
    this.tasks = tasks;
    this.render();
  }

  setGroupBy(groupBy: GroupBy): void {
    this.groupBy = groupBy;
    this.render();
  }

  private render(): void {
    this.tree.replaceChildren();

    if (this.tasks.length === 0) {
      this.tree.append(
        element(
          "div",
          "empty",
          'No tasks yet. Try Saying: "Add Buy grocery to my home list."',
        ),
      );
    }

    for (const group of buildGroups(this.tasks, this.groupBy)) {
      this.tree.append(this.renderGroup(group));
    }

    const done = this.tasks.filter((t) => t.completed).length;
    this.counts.textContent = `${this.tasks.length - done} open, ${done} done`;
  }

  private renderGroup(group: Group): HTMLElement {
    const collapseKey = `${this.groupBy}:${group.key}`;
    const isCollapsed = this.collapsed.has(collapseKey);
    const wrap = element("div", isCollapsed ? "group closed" : "group");
    const title = element("div", "group-title");

    title.tabIndex = 0;
    title.setAttribute("role", "button");
    title.setAttribute("aria-expanded", String(!isCollapsed));
    title.append(
      element("span", "arrow", "▼"),
      element("span", undefined, group.label),
      element("span", "n", String(group.tasks.length)),
    );

    const toggle = () => {
      if (this.collapsed.has(collapseKey)) this.collapsed.delete(collapseKey);
      else this.collapsed.add(collapseKey);
      this.render;
    };

    title.addEventListener("click", toggle);
    title.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
    wrap.append(title);

    const list = element("div", "tasks");
    for (const task of group.tasks) {
      const children = this.tasks.filter((t) => t.parentId === task.id);
      list.append(this.renderTask(task, false, children));
      for (const child of children) {
        list.append(this.renderTask(child, true, []));
      }
    }
    wrap.append(list);
    return wrap;
  }

  private renderTask(
    task: TaskItem,
    isSubtask: boolean,
    children: TaskItem[],
  ): HTMLElement {
    const classes = ["task"];
    if (isSubtask) classes.push("sub");
    if (task.completed) classes.push("done");
    if (task.id === this.selectedId) classes.push("selected");

    const row = element("div", classes.join(" "));
    const box = element("button", "box", task.completed ? "✓" : "");
    box.type = "button";
    box.setAttribute(
      "aria-label",
      `${task.completed ? "Mark open" : "Mark done"}: ${task.name}`,
    );
    box.addEventListener("click", (e) => {
      e.stopPropagation();
      this.onToggle(task.id);
    });

    const priority = element("span", "prio");
    priority.style.background = `var(--${priorityColor(task.priority)})`;
    priority.title = `${PRIORITY_LABEL[task.priority]} priority`;

    const name = element("span", "name", task.name);
    let metaText = task.dueDate === null ? "" : dueLabel(task.dueDate);
    if (children.length > 0) {
      metaText = `${children.filter((c) => c.completed).length}/${children.length}`;
    }
    const meta = element("span", "meta", metaText);
    if (
      !task.completed &&
      task.dueDate !== null &&
      children.length === 0 &&
      daysFromToday(task.dueDate) < 0
    ) {
      meta.classList.add("overdue");
    }

    row.append(box, priority, name, meta);
    row.addEventListener("click", () => {
      this.selectedId = task.id;
      this.render();
    });
    return row;
  }
}

function priorityColor(priority: Priority): string {
  return priority === "medium" ? "med" : priority;
}
