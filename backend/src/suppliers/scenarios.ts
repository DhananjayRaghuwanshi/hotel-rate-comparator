import type { Hotel, SupplierId } from '../types';

/** How a mock supplier behaves for a city. */
export type Behaviour =
  | { kind: 'respond'; hotels: Hotel[]; delayMs?: number }
  /** Fails `failures` times for each search, then responds. */
  | { kind: 'flaky'; failures: number; hotels: Hotel[] }
  | { kind: 'error'; status: number }
  /** Accepts the request and never answers. */
  | { kind: 'hang' };

const respond = (hotels: Hotel[], delayMs?: number): Behaviour => ({
  kind: 'respond',
  hotels,
  delayMs,
});
const empty = respond([]);
const serverError: Behaviour = { kind: 'error', status: 500 };

const hotel = (hotelId: string, name: string, price: number): Hotel => ({ hotelId, name, price });

/**
 * Each city triggers one scenario, so any of them can be shown from the search form.
 * Cities that are not listed have no hotels at either supplier.
 */
export const SCENARIOS: Record<string, Record<SupplierId, Behaviour>> = {
  // Supplier A is cheaper
  delhi: {
    A: respond([hotel('DEL-1', 'Lodhi Garden Stay', 4200), hotel('DEL-2', 'Janpath House', 5600)]),
    B: respond([hotel('DEL-1', 'Lodhi Garden Stay', 4650), hotel('DEL-2', 'Janpath House', 5400)]),
  },
  // Supplier B is cheaper
  mumbai: {
    A: respond([hotel('BOM-1', 'Marine Drive Rooms', 7800), hotel('BOM-2', 'Bandra Nest', 6900)]),
    B: respond([hotel('BOM-1', 'Marine Drive Rooms', 7500), hotel('BOM-2', 'Bandra Nest', 6400)]),
  },
  // Same rate from both
  jaipur: {
    A: respond([hotel('JAI-1', 'Amber View Haveli', 3500)]),
    B: respond([hotel('JAI-1', 'Amber View Haveli', 3500)]),
  },
  // Supplier A is down
  goa: {
    A: serverError,
    B: respond([hotel('GOI-1', 'Palolem Beach Huts', 2900)]),
  },
  // Both are down
  pune: { A: serverError, B: { kind: 'error', status: 503 } },
  // Supplier A has nothing
  shimla: {
    A: empty,
    B: respond([hotel('SLV-1', 'Mall Road Cottage', 3100)]),
  },
  // Neither has anything
  leh: { A: empty, B: empty },
  // Supplier A answers after the 5 second deadline, with a price that would have won
  chennai: {
    A: respond([hotel('MAA-1', 'Mylapore Residency', 2500)], 8000),
    B: respond([hotel('MAA-1', 'Mylapore Residency', 3300)]),
  },
  // Supplier A never answers
  hyderabad: {
    A: { kind: 'hang' },
    B: respond([hotel('HYD-1', 'Charminar Suites', 3700)]),
  },
  // Supplier A fails twice, then answers with the best price
  kolkata: {
    A: { kind: 'flaky', failures: 2, hotels: [hotel('CCU-1', 'Park Street Inn', 2800)] },
    B: respond([hotel('CCU-1', 'Park Street Inn', 3400)]),
  },
  // Both are slow but within the deadline: time to press Cancel
  bengaluru: {
    A: respond([hotel('BLR-1', 'Indiranagar Lofts', 5200)], 4000),
    B: respond([hotel('BLR-1', 'Indiranagar Lofts', 4900)], 4000),
  },
};
