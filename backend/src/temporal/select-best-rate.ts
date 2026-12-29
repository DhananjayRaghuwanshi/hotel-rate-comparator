import type { BestRate, Hotel, SupplierId } from '../types';

export interface SupplierOffer {
  supplier: SupplierId;
  hotels: Hotel[];
}

/**
 * Returns the cheapest hotel across all offers, or undefined when there are none.
 *
 * Ties are deterministic: only a strictly lower price replaces the current best, so the
 * supplier that comes first in `offers` wins. Callers pass offers in SUPPLIERS order,
 * never in the order the responses arrived.
 */
export function selectBestRate(offers: SupplierOffer[]): BestRate | undefined {
  let best: BestRate | undefined;

  for (const { supplier, hotels } of offers) {
    for (const hotel of hotels) {
      if (!best || hotel.price < best.price) {
        best = { ...hotel, supplier };
      }
    }
  }

  return best;
}
