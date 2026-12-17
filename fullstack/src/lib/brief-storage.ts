import type { CitySlug } from "./cities";

export const defaultBriefName = "Dinner";
export function briefName(input: string) {
  const name = input.trim().replace(/\s+/g, " ") || defaultBriefName;
  return /^[\p{L}\p{M}\d _-]{1,40}$/u.test(name) ? name : undefined;
}

// The default keeps the original key so a single saved brief needs no migration.
export function briefKey(city: CitySlug, name = defaultBriefName) {
  const base = "wg-dinner-brief-v1-" + city;
  return name.toLowerCase() === defaultBriefName.toLowerCase() ? base : base + ":" + name;
}

export function savedBriefNames(city: CitySlug, storage: Storage) {
  const base = briefKey(city);
  const names: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === base) names.push(defaultBriefName);
    else if (key?.startsWith(base + ":")) {
      const name = key.slice(base.length + 1);
      if (briefName(name) === name && briefKey(city, name) === key) names.push(name);
    }
  }
  return names.sort();
}
