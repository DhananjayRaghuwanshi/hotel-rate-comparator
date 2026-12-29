// Shapes shared by the API, the workflow, the activities and the frontend.
// Keep this file free of imports: it is also loaded inside the Temporal workflow sandbox.

/**
 * The order matters: when two suppliers quote the same price, the one listed first wins.
 */
export const SUPPLIERS = ['A', 'B'] as const;

export type SupplierId = (typeof SUPPLIERS)[number];

export interface HotelSearch {
  city: string;
  /** YYYY-MM-DD */
  checkIn: string;
  /** YYYY-MM-DD */
  checkOut: string;
}

export interface Hotel {
  hotelId: string;
  name: string;
  /** Price per night in INR */
  price: number;
}

export interface BestRate extends Hotel {
  supplier: SupplierId;
}

/** What happened with one supplier during a search. */
export interface SupplierReport {
  supplier: SupplierId;
  status: 'ok' | 'empty' | 'failed' | 'timed_out';
  hotelCount: number;
}

export type SearchResult =
  | { status: 'found'; best: BestRate; suppliers: SupplierReport[] }
  | { status: 'no_hotels'; message: string; suppliers: SupplierReport[] };

/** Error type the workflow fails with when no supplier gave a usable answer. */
export const ALL_SUPPLIERS_FAILED = 'AllSuppliersFailed';

/** Body of every non-2xx response from the API. */
export interface ApiError {
  error: { code: string; message: string };
}
