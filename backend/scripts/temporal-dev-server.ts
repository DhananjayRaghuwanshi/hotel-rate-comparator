/**
 * Runs a local Temporal server, with its web UI, for development.
 * The official Temporal CLI is downloaded on the first run, so nothing has to be installed.
 */
import { connect } from 'node:net';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { devServerExecutable } from './temporal-executable';

const HOST = '127.0.0.1';
const PORT = 7233;
const UI_PORT = 8233;

async function main() {
  if (await isListening(PORT)) {
    console.log(`Something is already listening on port ${PORT}. Using it as the Temporal server.`);
    return;
  }

  console.log('Starting Temporal. The first run downloads it, which can take a minute...');
  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      ip: HOST,
      port: PORT,
      uiPort: UI_PORT,
      startupTimeout: '60 seconds',
      ...devServerExecutable(),
    },
  });
  console.log(`Temporal ready on ${HOST}:${PORT}, web UI on http://localhost:${UI_PORT}`);

  // Keeps the process alive until Ctrl+C.
  const keepAlive = setInterval(() => {}, 60_000);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      clearInterval(keepAlive);
      env.teardown().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: HOST, port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

main().catch((err) => {
  console.error('Could not start Temporal:', err);
  process.exit(1);
});
