export type Pilot = "organisers" | "venues" | "pricing" | "updates" | "markets";

// Build-time switches only. No secrets, authorisation decisions or customer data here.
export function pilotEnabled(pilot: Pilot) {
  return (process.env.NEXT_PUBLIC_WG_PILOTS ?? "").split(",").some(value => value.trim() === pilot);
}
