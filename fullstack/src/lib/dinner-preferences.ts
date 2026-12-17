import { z } from "zod";

// Accept the same optional fields in new ballots and existing SQLite records.
export const dinnerPreferenceFields = {
  maxPerPerson: z.number().int().min(1).max(9999).optional(),
  dietary: z.enum(["vegetarian", "vegan", "gluten-free"]).optional()
};
