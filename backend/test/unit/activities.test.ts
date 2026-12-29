import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MockActivityEnvironment } from '@temporalio/testing';
import { DefaultLogger } from '@temporalio/worker';
import { createActivities } from '../../src/temporal/activities';
import { hotel, search, waitUntil } from '../fixtures';

let server: Server | undefined;

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

/** Failures are expected here, so the SDK's failure logs are only noise. */
const mockEnvironment = () =>
  new MockActivityEnvironment(undefined, { logger: new DefaultLogger('ERROR') });

/** Starts a throwaway supplier and returns the activity that talks to it. */
async function activityFor(supplier: RequestListener) {
  server = createServer(supplier);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return createActivities(`http://127.0.0.1:${port}`).fetchSupplierHotels;
}

describe('fetchSupplierHotels', () => {
  it('calls the right supplier with the search and returns its hotels', async () => {
    let requestedUrl = '';
    const fetchSupplierHotels = await activityFor((req, res) => {
      requestedUrl = req.url ?? '';
      res.end(JSON.stringify([hotel(100)]));
    });

    const hotels = await mockEnvironment().run(fetchSupplierHotels, 'B', search);

    expect(hotels).toEqual([hotel(100)]);
    expect(requestedUrl).toBe(
      `/supplierB/hotels?city=Delhi&checkIn=${search.checkIn}&checkOut=${search.checkOut}`,
    );
  });

  it('throws a retryable error on a 5xx', async () => {
    const fetchSupplierHotels = await activityFor((_req, res) => {
      res.writeHead(503).end();
    });

    await expect(
      mockEnvironment().run(fetchSupplierHotels, 'A', search),
    ).rejects.toMatchObject({ type: 'SupplierUnavailable', nonRetryable: false });
  });

  it('throws a non-retryable error on a 4xx', async () => {
    const fetchSupplierHotels = await activityFor((_req, res) => {
      res.writeHead(400).end();
    });

    await expect(
      mockEnvironment().run(fetchSupplierHotels, 'A', search),
    ).rejects.toMatchObject({ type: 'SupplierRejectedRequest', nonRetryable: true });
  });

  it('rejects a malformed response instead of passing it on', async () => {
    const fetchSupplierHotels = await activityFor((_req, res) => {
      res.end(JSON.stringify([{ hotelId: 'H1', name: 'No price' }]));
    });

    await expect(
      mockEnvironment().run(fetchSupplierHotels, 'A', search),
    ).rejects.toThrow(/price/);
  });

  it('aborts the HTTP request when it is cancelled', async () => {
    let requestStarted = false;
    let requestAborted = false;
    const fetchSupplierHotels = await activityFor((_req, res) => {
      requestStarted = true;
      res.on('close', () => (requestAborted = true));
    });
    const env = mockEnvironment();

    const running = env.run(fetchSupplierHotels, 'A', search);
    const settled = expect(running).rejects.toThrow();
    await waitUntil(() => requestStarted);
    env.cancel();

    await settled;
    await waitUntil(() => requestAborted);
  });

  it('sends heartbeats while it waits', async () => {
    let heartbeats = 0;
    const fetchSupplierHotels = await activityFor((_req, res) => {
      setTimeout(() => res.end('[]'), 1200);
    });
    const env = mockEnvironment();
    env.on('heartbeat', () => heartbeats++);

    await env.run(fetchSupplierHotels, 'A', search);

    expect(heartbeats).toBeGreaterThanOrEqual(2);
  });
});
