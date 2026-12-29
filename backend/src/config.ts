export const config = {
  apiPort: Number(process.env.API_PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
  temporalAddress: process.env.TEMPORAL_ADDRESS ?? '127.0.0.1:7233',
  temporalNamespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  /** The mock suppliers are served by the API process, so they share its port by default. */
  supplierBaseUrl:
    process.env.SUPPLIER_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 4000}`,
};

export const TASK_QUEUE = 'hotel-search';

/**
 * By default the SDK holds heartbeats back for up to 80% of the heartbeat timeout. Sending them
 * sooner leaves room for a busy machine, and lets a cancelled activity stop within half a second.
 */
export const heartbeatOptions = { maxHeartbeatThrottleInterval: '500 milliseconds' } as const;
