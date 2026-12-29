import type { AddressInfo } from 'node:net';
import { ServiceError, WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, RetryState, TimeoutFailure, TimeoutType } from '@temporalio/common';
import request from 'supertest';
import { createApp } from '../../src/api/app';
import type { RunningSearch, SearchService } from '../../src/temporal/search-service';
import { ALL_SUPPLIERS_FAILED, type SearchResult } from '../../src/types';
import { hotel, isoDate, search, waitUntil } from '../fixtures';

const found: SearchResult = {
  status: 'found',
  best: { ...hotel(100), supplier: 'A' },
  suppliers: [
    { supplier: 'A', status: 'ok', hotelCount: 1 },
    { supplier: 'B', status: 'empty', hotelCount: 0 },
  ],
};

function fakeService(running: Partial<RunningSearch>) {
  const cancel = jest.fn().mockResolvedValue(undefined);
  const start = jest.fn<ReturnType<SearchService['start']>, Parameters<SearchService['start']>>(
    async () => ({ id: 'search-1', result: async () => found, cancel, ...running }),
  );
  return { start, cancel };
}

const failWith = (cause: Error) =>
  fakeService({
    result: () =>
      Promise.reject(new WorkflowFailedError('Workflow failed', cause, RetryState.TIMEOUT)),
  });

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('GET /api/search-hotels', () => {
  it('starts a search and returns its result', async () => {
    const service = fakeService({});

    const response = await request(createApp(service)).get('/api/search-hotels').query(search);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(found);
    expect(service.start).toHaveBeenCalledWith(search);
    expect(service.cancel).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing city', { city: '' }, 'City is required'],
    ['no city at all', { city: undefined }, 'City is required'],
    ['a bad date', { checkIn: 'tomorrow' }, 'Check-in must be a date like 2027-01-15'],
    ['a past check-in', { checkIn: isoDate(-3) }, 'Check-in cannot be in the past'],
    [
      'check-out on the check-in date',
      { checkOut: search.checkIn },
      'Check-out must be after check-in',
    ],
  ])('answers 400 for %s', async (_case, change, message) => {
    const service = fakeService({});

    const response = await request(createApp(service))
      .get('/api/search-hotels')
      .query({ ...search, ...change });

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({ code: 'INVALID_SEARCH', message });
    expect(service.start).not.toHaveBeenCalled();
  });

  it('answers 502 when every supplier failed', async () => {
    const service = failWith(
      ApplicationFailure.nonRetryable('No supplier could be reached', ALL_SUPPLIERS_FAILED),
    );

    const response = await request(createApp(service)).get('/api/search-hotels').query(search);

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe('SUPPLIERS_UNAVAILABLE');
  });

  it('answers 504 when the workflow timed out', async () => {
    const service = failWith(
      new TimeoutFailure('Workflow execution timed out', undefined, TimeoutType.START_TO_CLOSE),
    );

    const response = await request(createApp(service)).get('/api/search-hotels').query(search);

    expect(response.status).toBe(504);
    expect(response.body.error.code).toBe('SEARCH_TIMED_OUT');
  });

  it('answers 500 without leaking details on an unexpected error', async () => {
    const service = { start: () => Promise.reject(new Error('secret detail')) };

    const response = await request(createApp(service)).get('/api/search-hotels').query(search);

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('secret detail');
  });

  it('answers 503 when Temporal cannot be reached', async () => {
    const unreachable = Object.assign(new Error('14 UNAVAILABLE'), {
      code: 14,
      details: 'No connection established',
      metadata: {},
    });
    const service = {
      start: () =>
        Promise.reject(new ServiceError('Failed to start Workflow', { cause: unreachable })),
    };

    const response = await request(createApp(service)).get('/api/search-hotels').query(search);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SEARCH_UNAVAILABLE');
  });

  it('cancels the search when the client disconnects', async () => {
    const service = fakeService({ result: () => new Promise(() => {}) });
    const server = createApp(service).listen(0);
    const { port } = server.address() as AddressInfo;
    const abort = new AbortController();

    const pending = fetch(
      `http://localhost:${port}/api/search-hotels?${new URLSearchParams({ ...search })}`,
      { signal: abort.signal },
    );
    const settled = expect(pending).rejects.toThrow();
    await waitUntil(() => service.start.mock.calls.length === 1);
    abort.abort();

    await settled;
    await waitUntil(() => service.cancel.mock.calls.length === 1);
    server.closeAllConnections();
    server.close();
  });
});
