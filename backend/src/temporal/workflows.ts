import {
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  log,
  proxyActivities,
} from '@temporalio/workflow';
import type { SupplierActivities } from './activities';
import { selectBestRate } from './select-best-rate';
import {
  ALL_SUPPLIERS_FAILED,
  SUPPLIERS,
  type Hotel,
  type HotelSearch,
  type SearchResult,
  type SupplierId,
  type SupplierReport,
} from '../types';

/** Total time one supplier gets, retries included. */
const SUPPLIER_DEADLINE = '5 seconds';

const { fetchSupplierHotels } = proxyActivities<SupplierActivities>({
  // Backstops for a crashed worker. The deadline above is what stops a slow supplier.
  startToCloseTimeout: '10 seconds',
  heartbeatTimeout: '3 seconds',
  retry: {
    maximumAttempts: 3,
    initialInterval: '200 milliseconds',
    backoffCoefficient: 2,
  },
});

interface SupplierOutcome {
  report: SupplierReport;
  hotels: Hotel[];
}

export async function searchHotels(search: HotelSearch): Promise<SearchResult> {
  // Promise.all keeps SUPPLIERS order, whichever supplier answers first.
  const outcomes = await Promise.all(
    SUPPLIERS.map((supplier) => querySupplier(supplier, search)),
  );
  const suppliers = outcomes.map((outcome) => outcome.report);

  const everySupplierFailed = suppliers.every(
    ({ status }) => status === 'failed' || status === 'timed_out',
  );
  if (everySupplierFailed) {
    throw ApplicationFailure.nonRetryable(
      'No supplier could be reached',
      ALL_SUPPLIERS_FAILED,
      suppliers,
    );
  }

  const best = selectBestRate(
    outcomes.map(({ report, hotels }) => ({ supplier: report.supplier, hotels })),
  );

  return best
    ? { status: 'found', best, suppliers }
    : { status: 'no_hotels', message: 'No hotels found', suppliers };
}

/**
 * Asks one supplier for rates and turns a failure or a timeout into a normal outcome,
 * so that one bad supplier never fails the whole search.
 */
async function querySupplier(
  supplier: SupplierId,
  search: HotelSearch,
): Promise<SupplierOutcome> {
  try {
    // When the deadline passes, this scope cancels the activity, retries included.
    const hotels = await CancellationScope.withTimeout(SUPPLIER_DEADLINE, () =>
      fetchSupplierHotels(supplier, search),
    );
    return outcome(supplier, hotels.length > 0 ? 'ok' : 'empty', hotels);
  } catch (err) {
    if (!isCancellation(err)) {
      log.warn('Supplier failed', { supplier, error: String(err) });
      return outcome(supplier, 'failed');
    }
    // Two things can cancel the activity. If the workflow itself was cancelled, the user
    // stopped the search: rethrow, so the workflow closes as Cancelled.
    if (CancellationScope.current().consideredCancelled) {
      throw err;
    }
    log.warn('Supplier missed the deadline', { supplier, deadline: SUPPLIER_DEADLINE });
    return outcome(supplier, 'timed_out');
  }
}

function outcome(
  supplier: SupplierId,
  status: SupplierReport['status'],
  hotels: Hotel[] = [],
): SupplierOutcome {
  return { report: { supplier, status, hotelCount: hotels.length }, hotels };
}
