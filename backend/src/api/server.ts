import { Client, Connection } from '@temporalio/client';
import { config } from '../config';
import { createSearchService } from '../temporal/search-service';
import { createApp } from './app';

// Lazy: the API starts even when Temporal is not up yet, and connects on the first search.
const connection = Connection.lazy({ address: config.temporalAddress });
const client = new Client({ connection, namespace: config.temporalNamespace });

const server = createApp(createSearchService(client)).listen(config.apiPort, (err?: Error) => {
  if (err) {
    console.error(`Could not start the API on port ${config.apiPort}: ${err.message}`);
    process.exit(1);
  }
  console.log(`API ready on http://localhost:${config.apiPort}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void connection.close());
    server.closeAllConnections();
  });
}
