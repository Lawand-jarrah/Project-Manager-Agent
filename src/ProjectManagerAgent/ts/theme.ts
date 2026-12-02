type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
}

export function initTheme(button: HTMLElement): void {
  const systemPrefersDark = window.matchMedia(
    "(prefers-color-scheme: dark",
  ).matches;
  apply(savedTheme() ?? (systemPrefersDark ? "dark" : "light"));

  button.addEventListener("click", () => {
    apply(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
}
