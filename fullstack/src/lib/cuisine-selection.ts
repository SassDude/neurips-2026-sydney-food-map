// Single selections retain the existing deep link format.
export function selectedCuisines(value: string): string[] {
  return [...new Set(value.split("|").map(s => s.trim()).filter(s => s && s.toLowerCase() !== "all"))];
}

export function toggleCuisine(value: string, label: string): string {
  if (label === "All") return "All";
  const selected = new Set(selectedCuisines(value));
  if (!selected.delete(label)) selected.add(label);
  return [...selected].join("|") || "All";
}
