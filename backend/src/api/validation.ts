import { z } from 'zod';

/** Today's date in the last time zone to reach it (UTC-12), so no user's "today" is refused. */
function earliestToday(): string {
  return new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** ISO dates (YYYY-MM-DD) sort correctly as plain strings. */
export const searchSchema = z
  .object({
    city: z
      .string('City is required')
      .trim()
      .min(1, 'City is required')
      .max(80, 'City is too long'),
    checkIn: z.iso.date('Check-in must be a date like 2027-01-15'),
    checkOut: z.iso.date('Check-out must be a date like 2027-01-17'),
  })
  .refine(({ checkIn }) => checkIn >= earliestToday(), 'Check-in cannot be in the past')
  .refine(
    ({ checkIn, checkOut }) => checkOut > checkIn,
    'Check-out must be after check-in',
  );
