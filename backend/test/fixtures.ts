import type { Hotel, HotelSearch } from '../src/types';

export const search: HotelSearch = {
  city: 'Delhi',
  checkIn: isoDate(30),
  checkOut: isoDate(32),
};

export function isoDate(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function hotel(price: number, name = 'Test Hotel'): Hotel {
  return { hotelId: `H-${name}`, name, price };
}

/** Resolves once `condition` holds, so tests wait for an event instead of a fixed time. */
export async function waitUntil(condition: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Condition not met within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
