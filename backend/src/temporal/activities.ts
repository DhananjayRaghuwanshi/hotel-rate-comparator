import { ApplicationFailure, Context } from '@temporalio/activity';
import { z } from 'zod';
import type { Hotel, HotelSearch, SupplierId } from '../types';

/** Must be well below the workflow's heartbeatTimeout. */
const HEARTBEAT_INTERVAL_MS = 500;

const hotelsSchema = z.array(
  z.object({
    hotelId: z.string().min(1),
    name: z.string().min(1),
    price: z.number().positive(),
  }),
);

/** The base URL is a parameter so that tests can point the activity at their own supplier. */
export function createActivities(supplierBaseUrl: string) {
  return {
    /** Fetches one supplier's hotels. Throws on an HTTP error or a malformed body. */
    async fetchSupplierHotels(supplier: SupplierId, search: HotelSearch): Promise<Hotel[]> {
      const context = Context.current();

      const url = new URL(`/supplier${supplier}/hotels`, supplierBaseUrl);
      url.search = new URLSearchParams({ ...search }).toString();

      // Temporal delivers a cancellation in the reply to a heartbeat, so without these the
      // activity would never learn that the workflow gave up on it.
      const heartbeat = setInterval(() => context.heartbeat(), HEARTBEAT_INTERVAL_MS);

      try {
        const response = await fetch(url, {
          // Aborts the HTTP request as soon as the activity is cancelled.
          signal: context.cancellationSignal,
          headers: { 'x-request-id': context.info.workflowExecution?.workflowId ?? 'unknown' },
        });

        if (!response.ok) {
          const message = `Supplier ${supplier} responded with HTTP ${response.status}`;
          // A 4xx means our request is wrong, so sending it again cannot help.
          throw response.status < 500
            ? ApplicationFailure.nonRetryable(message, 'SupplierRejectedRequest')
            : ApplicationFailure.retryable(message, 'SupplierUnavailable');
        }

        return hotelsSchema.parse(await response.json());
      } finally {
        clearInterval(heartbeat);
      }
    },
  };
}

export type SupplierActivities = ReturnType<typeof createActivities>;
