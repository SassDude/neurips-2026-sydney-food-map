import type { MenuSnapshot } from "./venue-menus";

export function recheckedSydney(source: Record<string, readonly MenuSnapshot[]>, ...ids: string[]) {
  return Object.fromEntries(ids.map(id => {
    const key = "sydney:" + id;
    const [previous, ...history] = source[key];
    return [key, [{ ...previous, checked: "2026-12-13" }, { ...previous, archived: true }, ...history]];
  }));
}
