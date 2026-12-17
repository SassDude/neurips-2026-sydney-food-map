export function getBenchBadgeClasses(grade: string): string {
  if (grade === "S") return "bg-matcha text-white border-matcha";
  if (grade === "A") return "bg-matcha-hover text-white border-matcha-hover";
  if (grade === "B") return "bg-ink text-white border-ink";
  return "bg-subtle text-ink border-line";
}
