import { randomUUID } from 'node:crypto';
import type { Client } from '@temporalio/client';
import { TASK_QUEUE } from '../config';
import type { HotelSearch, SearchResult } from '../types';
import type { searchHotels } from './workflows';

const START_DEADLINE_MS = 5000;

export interface RunningSearch {
  id: string;
  result(): Promise<SearchResult>;
  cancel(): Promise<unknown>;
}

export interface SearchService {
  start(search: HotelSearch): Promise<RunningSearch>;
}

/** The only place where the API touches Temporal. Tests replace it with a fake. */
export function createSearchService(client: Client, taskQueue = TASK_QUEUE): SearchService {
  return {
    async start(search) {
      const startWorkflow = () =>
        client.workflow.start<typeof searchHotels>('searchHotels', {
          workflowId: `hotel-search-${randomUUID()}`,
          taskQueue,
          args: [search],
          // Stops a request from hanging forever, for example when no worker is running.
          workflowExecutionTimeout: '20 seconds',
        });

      // Without a deadline the client keeps retrying for about 20 seconds when Temporal is down.
      const handle = await client.withDeadline(Date.now() + START_DEADLINE_MS, startWorkflow);

      return {
        id: handle.workflowId,
        result: () => handle.result(),
        cancel: () => handle.cancel(),
      };
    },
  };
}
