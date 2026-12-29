import { bundleWorkflowCode, DefaultLogger, Runtime, Worker } from '@temporalio/worker';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { devServerExecutable } from '../../scripts/temporal-executable';
import { heartbeatOptions } from '../../src/config';
import type { SupplierActivities } from '../../src/temporal/activities';

export interface TemporalEnv {
  env: TestWorkflowEnvironment;
  createWorker(taskQueue: string, activities: SupplierActivities): Promise<Worker>;
}

/** Starts a real local Temporal server. The first run downloads it, so allow it some time. */
export async function startTemporal(): Promise<TemporalEnv> {
  // Supplier failures are part of these tests, so their warnings are only noise.
  Runtime.install({ logger: new DefaultLogger('ERROR') });

  const env = await TestWorkflowEnvironment.createLocal({
    server: { startupTimeout: '60 seconds', ...devServerExecutable() },
  });
  const workflowBundle = await bundleWorkflowCode({
    workflowsPath: require.resolve('../../src/temporal/workflows'),
    logger: new DefaultLogger('ERROR'),
  });

  return {
    env,
    createWorker: (taskQueue, activities) =>
      Worker.create({
        connection: env.nativeConnection,
        namespace: env.namespace,
        taskQueue,
        workflowBundle,
        activities,
        ...heartbeatOptions,
      }),
  };
}

export const SETUP_TIMEOUT_MS = 180_000;
