import { ServiceError, WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, TimeoutFailure } from '@temporalio/common';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import { config } from '../config';
import { suppliersRouter } from '../suppliers/router';
import type { SearchService } from '../temporal/search-service';
import { ALL_SUPPLIERS_FAILED, type ApiError } from '../types';
import { searchSchema } from './validation';

export function createApp(searches: SearchService): Express {
  const app = express();
  app.use(suppliersRouter());
  app.use(cors({ origin: config.webOrigin }));

  app.get('/api/search-hotels', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    const parsed = searchSchema.safeParse(req.query);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid search';
      return sendError(res, 400, 'INVALID_SEARCH', message);
    }

    // The connection closing before we answered means the user cancelled or left the page.
    let clientLeft = false;
    let cancelSearch = () => {};
    res.on('close', () => {
      if (res.writableFinished) return;
      clientLeft = true;
      cancelSearch();
    });

    try {
      const search = await searches.start(parsed.data);
      cancelSearch = () => {
        search.cancel().catch((err) => console.error(`Could not cancel ${search.id}`, err));
      };
      // The user may have left while the workflow was still starting.
      if (clientLeft) cancelSearch();

      const result = await search.result();
      res.json(result);
    } catch (err) {
      if (clientLeft) return;
      const { status, code, message } = describeFailure(err);
      if (status >= 500) console.error(`Search failed: ${code}`, err);
      sendError(res, status, code, message);
    }
  });

  app.use(handleUnexpectedError);
  return app;
}

function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } } satisfies ApiError);
}

function describeFailure(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof WorkflowFailedError) {
    if (err.cause instanceof ApplicationFailure && err.cause.type === ALL_SUPPLIERS_FAILED) {
      return {
        status: 502,
        code: 'SUPPLIERS_UNAVAILABLE',
        message: 'Both suppliers are unavailable right now. Please try again in a moment.',
      };
    }
    if (err.cause instanceof TimeoutFailure) {
      return {
        status: 504,
        code: 'SEARCH_TIMED_OUT',
        message: 'The search took too long. Please try again.',
      };
    }
  }
  // Temporal could not be reached.
  if (err instanceof ServiceError) {
    return {
      status: 503,
      code: 'SEARCH_UNAVAILABLE',
      message: 'Search is temporarily unavailable. Please try again in a moment.',
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Please try again.',
  };
}

const handleUnexpectedError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  console.error(err);
  sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
};
