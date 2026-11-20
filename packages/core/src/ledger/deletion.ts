import { z } from "zod";

export const deletedEventSchema = z.object({
  id: z.string().min(1),
  deletedAt: z.number().int(),
});

export type DeletedEvent = z.infer<typeof deletedEventSchema>;
