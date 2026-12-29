import { randomUUID } from 'node:crypto';
import { Context } from '@temporalio/activity';
import { WorkflowFailedError, type WorkflowHandleWithFirstExecutionRunId } from '@temporalio/client';
import { ApplicationFailure, CancelledFailure } from '@temporalio/common';
import { searchHotels } from '../../src/temporal/workflows';
import type { SupplierActivities } from '../../src/temporal/activities';
import { ALL_SUPPLIERS_FAILED, type Hotel, type SupplierId } from '../../src/types';
import { hotel, search, waitUntil } from '../fixtures';
import { SETUP_TIMEOUT_MS, startTemporal, type TemporalEnv } from './temporal-env';

jest.setTimeout(30_000);

let temporal: TemporalEnv;

beforeAll(async () => {
  temporal = await startTemporal();
}, SETUP_TIMEOUT_MS);

afterAll(() => temporal?.env.teardown());

type FakeSupplier = () => Promise<Hotel[]>;
type SearchHandle = WorkflowHandleWithFirstExecutionRunId<typeof searchHotels>;

/** Runs the real workflow against fake suppliers and passes its handle to `check`. */
async function withSearch<T>(
  suppliers: Record<SupplierId, FakeSupplier>,
  check: (handle: SearchHandle) => Promise<T>,
): Promise<T> {
  const taskQueue = `test-${randomUUID()}`;
  const activities: SupplierActivities = {
    fetchSupplierHotels: (supplier) => suppliers[supplier](),
  };
  const worker = await temporal.createWorker(taskQueue, activities);

  return worker.runUntil(async () => {
    const handle = await temporal.env.client.workflow.start(searchHotels, {
      workflowId: `search-${randomUUID()}`,
      taskQueue,
      args: [search],
    });
    return check(handle);
  });
}

const runSearch = (suppliers: Record<SupplierId, FakeSupplier>) =>
  withSearch(suppliers, (handle) => handle.result());

const returns = (...hotels: Hotel[]) => jest.fn(async () => hotels);

const fails = () =>
  jest.fn(async (): Promise<Hotel[]> => {
    throw ApplicationFailure.retryable('Supplier is down', 'SupplierUnavailable');
  });

/** A supplier that never answers. `state` records whether it was started and told to stop. */
function neverAnswers() {
  const state = { started: 0, cancelled: 0 };
  const supplier: FakeSupplier = async () => {
    const context = Context.current();
    const heartbeat = setInterval(() => context.heartbeat(), 200);
    state.started++;
    try {
      return await context.cancelled;
    } catch (err) {
      state.cancelled++;
      throw err;
    } finally {
      clearInterval(heartbeat);
    }
  };
  return { supplier, state };
}

describe('searchHotels workflow: basic scenarios', () => {
  it("returns A's hotel when supplier A is cheaper", async () => {
    const result = await runSearch({ A: returns(hotel(100)), B: returns(hotel(120)) });

    expect(result).toEqual({
      status: 'found',
      best: { ...hotel(100), supplier: 'A' },
      suppliers: [
        { supplier: 'A', status: 'ok', hotelCount: 1 },
        { supplier: 'B', status: 'ok', hotelCount: 1 },
      ],
    });
  });

  it("returns B's hotel when supplier B is cheaper", async () => {
    const result = await runSearch({ A: returns(hotel(120)), B: returns(hotel(100)) });

    expect(result).toMatchObject({ status: 'found', best: { price: 100, supplier: 'B' } });
  });

  it('returns supplier A on a tie, even when B answers first', async () => {
    const slowA = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return [hotel(100)];
    };

    const result = await runSearch({ A: slowA, B: returns(hotel(100)) });

    expect(result).toMatchObject({ status: 'found', best: { price: 100, supplier: 'A' } });
  });

  it("returns B's hotel when supplier A keeps failing", async () => {
    const supplierA = fails();

    const result = await runSearch({ A: supplierA, B: returns(hotel(120)) });

    expect(result).toEqual({
      status: 'found',
      best: { ...hotel(120), supplier: 'B' },
      suppliers: [
        { supplier: 'A', status: 'failed', hotelCount: 0 },
        { supplier: 'B', status: 'ok', hotelCount: 1 },
      ],
    });
    expect(supplierA).toHaveBeenCalledTimes(3);
  });

  it('fails when both suppliers fail', async () => {
    const error = await runSearch({ A: fails(), B: fails() }).catch((err) => err);

    expect(error).toBeInstanceOf(WorkflowFailedError);
    expect(error.cause).toBeInstanceOf(ApplicationFailure);
    expect(error.cause.type).toBe(ALL_SUPPLIERS_FAILED);
  });

  it('uses the other supplier when one returns nothing', async () => {
    const result = await runSearch({ A: returns(), B: returns(hotel(120)) });

    expect(result).toMatchObject({
      status: 'found',
      best: { price: 120, supplier: 'B' },
      suppliers: [{ status: 'empty' }, { status: 'ok' }],
    });
  });

  it('returns "No hotels found" when both return nothing', async () => {
    const result = await runSearch({ A: returns(), B: returns() });

    expect(result).toMatchObject({ status: 'no_hotels', message: 'No hotels found' });
  });

  it('returns "No hotels found" when one returns nothing and the other fails', async () => {
    const result = await runSearch({ A: fails(), B: returns() });

    expect(result).toMatchObject({
      status: 'no_hotels',
      suppliers: [{ status: 'failed' }, { status: 'empty' }],
    });
  });
});

describe('searchHotels workflow: advanced scenarios', () => {
  it('cancels a supplier that takes more than 5 seconds and uses the other one', async () => {
    const slow = neverAnswers();
    const startedAt = Date.now();

    await withSearch({ A: slow.supplier, B: returns(hotel(120)) }, async (handle) => {
      const result = await handle.result();
      const elapsed = Date.now() - startedAt;

      expect(result).toMatchObject({
        status: 'found',
        best: { price: 120, supplier: 'B' },
        suppliers: [{ status: 'timed_out' }, { status: 'ok' }],
      });
      expect(elapsed).toBeGreaterThanOrEqual(5000);
      expect(elapsed).toBeLessThan(8000);

      // The slow activity was really cancelled, not just ignored.
      const { events } = await handle.fetchHistory();
      expect(events?.some((e) => e.activityTaskCancelRequestedEventAttributes)).toBe(true);
      await waitUntil(() => slow.state.cancelled === 1);
    });
  });

  it('fails when both suppliers miss the deadline', async () => {
    const error = await runSearch({
      A: neverAnswers().supplier,
      B: neverAnswers().supplier,
    }).catch((err) => err);

    expect(error).toBeInstanceOf(WorkflowFailedError);
    expect(error.cause.type).toBe(ALL_SUPPLIERS_FAILED);
  });

  it('retries a supplier that fails twice before it succeeds', async () => {
    const supplierA = returns(hotel(100))
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'));

    const result = await runSearch({ A: supplierA, B: returns(hotel(120)) });

    expect(result).toMatchObject({
      status: 'found',
      best: { price: 100, supplier: 'A' },
      suppliers: [{ status: 'ok' }, { status: 'ok' }],
    });
    expect(supplierA).toHaveBeenCalledTimes(3);
  });

  it('stops gracefully when the user cancels', async () => {
    const a = neverAnswers();
    const b = neverAnswers();

    await withSearch({ A: a.supplier, B: b.supplier }, async (handle) => {
      await waitUntil(() => a.state.started === 1 && b.state.started === 1);
      await handle.cancel();

      const error = await handle.result().catch((err) => err);
      expect(error).toBeInstanceOf(WorkflowFailedError);
      expect(error.cause).toBeInstanceOf(CancelledFailure);

      // Closed as Cancelled, not Failed or Terminated, and both activities were stopped.
      const { status } = await handle.describe();
      expect(status.name).toBe('CANCELLED');
      await waitUntil(() => a.state.cancelled === 1 && b.state.cancelled === 1);
    });
  });
});
