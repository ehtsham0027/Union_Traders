import { z } from 'zod';

export const letterpadMarginsSchema = z.object({
  top: z.number().finite().min(15).max(65).default(40),
  bottom: z.number().finite().min(10).max(50).default(25),
  left: z.number().finite().min(10).max(30).default(15),
  right: z.number().finite().min(10).max(30).default(15),
});
export type LetterpadMargins = z.infer<typeof letterpadMarginsSchema>;
