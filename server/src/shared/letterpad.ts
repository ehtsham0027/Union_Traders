import { z } from 'zod';

export const letterpadMarginsSchema = z.object({
  top: z.number().finite().min(15).default(40),
  bottom: z.number().finite().min(10).max(50).default(25),
  left: z.number().finite().min(10).max(30).default(15),
  right: z.number().finite().min(10).max(30).default(15),
}).refine(margins => margins.top + margins.bottom < 297, {
  path: ['top'], message: 'Top and bottom blank space must leave room for content on the 297 mm A4 page.',
});
export type LetterpadMargins = z.infer<typeof letterpadMarginsSchema>;
