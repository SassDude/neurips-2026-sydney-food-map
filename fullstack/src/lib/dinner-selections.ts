import { z } from "zod";
import type { DinnerVote } from "./group-dinner";

// Vote positions are immutable. Table numbers can change after any new vote.
export const venueSelection = z.strictObject({
  seats: z.array(z.number().int().min(0).max(239)).min(2).max(12)
    .refine(values => values.every((v, i) => !i || v > values[i - 1])),
  cuisine: z.string().min(1).max(100),
  venueId: z.string().min(1).max(200).regex(/^[^\s\p{C}]+$/u)
});
export type VenueSelection = z.infer<typeof venueSelection>;

export function tableIdentity(votes: DinnerVote[], table: { cuisine: string; members: DinnerVote[] }) {
  return { cuisine: table.cuisine, seats: table.members.map(m => votes.indexOf(m)).sort((a, b) => a - b) };
}

export function sameTable(a: Omit<VenueSelection, "venueId">, b: Omit<VenueSelection, "venueId">) {
  return a.cuisine === b.cuisine && a.seats.join() === b.seats.join();
}
