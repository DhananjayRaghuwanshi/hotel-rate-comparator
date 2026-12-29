import { setTimeout as sleep } from 'node:timers/promises';
import { NativeConnection, Worker } from '@temporalio/worker';
import { config, heartbeatOptions, TASK_QUEUE } from '../config';
import { createActivities } from './activities';

const CONNECT_ATTEMPTS = 60;

async function main() {
  const connection = await connectWithRetry();
  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: require.resolve('./workflows'),
    activities: createActivities(config.supplierBaseUrl),
    ...heartbeatOptions,
    // Lets activities that are still running finish or abort on Ctrl+C.
    shutdownGraceTime: '5 seconds',
  });

  console.log(`Worker ready on task queue "${TASK_QUEUE}"`);
  try {
    await worker.run();
  } finally {
    await connection.close();
  }
}

/** `npm run dev` starts everything at once, so the Temporal server may not be up yet. */
async function connectWithRetry(): Promise<NativeConnection> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await NativeConnection.connect({ address: config.temporalAddress });
    } catch (err) {
      if (attempt === CONNECT_ATTEMPTS) throw err;
      if (attempt === 1) console.log(`Waiting for Temporal at ${config.temporalAddress}...`);
      await sleep(2000);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
