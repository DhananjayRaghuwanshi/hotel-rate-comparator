/**
 * The whole backend with nothing faked: HTTP request -> API -> workflow -> activity ->
 * mock supplier API. Each city triggers one supplier scenario (see src/suppliers/scenarios.ts).
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Worker } from '@temporalio/worker';
import { createApp } from '../../src/api/app';
import { createActivities } from '../../src/temporal/activities';
import { createSearchService } from '../../src/temporal/search-service';
import type { SearchResult } from '../../src/types';
import { search } from '../fixtures';
import { SETUP_TIMEOUT_MS, startTemporal, type TemporalEnv } from './temporal-env';

jest.setTimeout(30_000);

const TASK_QUEUE = 'end-to-end';

let temporal: TemporalEnv;
let server: Server;
let baseUrl: string;
let worker: Worker;
let workerDone: Promise<void>;

beforeAll(async () => {
  temporal = await startTemporal();

  server = createApp(createSearchService(temporal.env.client, TASK_QUEUE)).listen(0);
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;

  worker = await temporal.createWorker(TASK_QUEUE, createActivities(baseUrl));
  workerDone = worker.run();
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  worker?.shutdown();
  await workerDone;
  server?.closeAllConnections();
  server?.close();
  await temporal?.env.teardown();
});

const searchUrl = (city: string) =>
  `${baseUrl}/api/search-hotels?${new URLSearchParams({ ...search, city })}`;

describe('search API with real workflows and mock suppliers', () => {
  it.each([
    ['Delhi', 'A is cheaper', 'A', 4200, ['ok', 'ok']],
    ['Mumbai', 'B is cheaper', 'B', 6400, ['ok', 'ok']],
    ['Jaipur', 'same rate', 'A', 3500, ['ok', 'ok']],
    ['Goa', 'A is down', 'B', 2900, ['failed', 'ok']],
    ['Shimla', 'A is empty', 'B', 3100, ['empty', 'ok']],
    ['Kolkata', 'A fails twice, then answers', 'A', 2800, ['ok', 'ok']],
    ['Chennai', 'A takes 8 seconds', 'B', 3300, ['timed_out', 'ok']],
    ['Hyderabad', 'A never answers', 'B', 3700, ['timed_out', 'ok']],
  ])('%s: %s', async (city, _scenario, supplier, price, statuses) => {
    const response = await fetch(searchUrl(city));
    const result = (await response.json()) as SearchResult;

    expect(response.status).toBe(200);
    expect(result).toMatchObject({ status: 'found', best: { supplier, price } });
    expect(result.suppliers.map((report) => report.status)).toEqual(statuses);
  });

  it('Pune: both are down', async () => {
    const response = await fetch(searchUrl('Pune'));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'SUPPLIERS_UNAVAILABLE' } });
  });

  it('Leh: neither has hotels', async () => {
    const response = await fetch(searchUrl('Leh'));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: 'no_hotels',
      message: 'No hotels found',
    });
  });

  it('Bengaluru: disconnecting cancels the workflow', async () => {
    const { client } = temporal.env;
    const start = jest.spyOn(client.workflow, 'start');
    const abort = new AbortController();

    const pending = fetch(searchUrl('Bengaluru'), { signal: abort.signal });
    const settled = expect(pending).rejects.toThrow();
    // Long enough for the workflow to start, well short of the suppliers' 4 second delay.
    setTimeout(() => abort.abort(), 1000);
    await settled;

    const handle = await start.mock.results[0]!.value;
    await expect(handle.result()).rejects.toMatchObject({ cause: { name: 'CancelledFailure' } });
    expect((await handle.describe()).status.name).toBe('CANCELLED');
  });
});
