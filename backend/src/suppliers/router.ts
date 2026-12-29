import { Router, type Request, type Response } from 'express';
import { SUPPLIERS } from '../types';
import { SCENARIOS, type Behaviour } from './scenarios';

/** Two mock suppliers: GET /supplierA/hotels and GET /supplierB/hotels. */
export function suppliersRouter(scenarios = SCENARIOS): Router {
  const router = Router();

  for (const supplier of SUPPLIERS) {
    // How often each search was refused so far, for the flaky behaviour.
    const failuresByRequest = new Map<string, number>();

    router.get(`/supplier${supplier}/hotels`, (req, res) => {
      const { city } = req.query;
      if (typeof city !== 'string' || !city) {
        res.status(400).json({ error: 'city is required' });
        return;
      }

      const behaviour = scenarios[city.toLowerCase()]?.[supplier];
      if (!behaviour) {
        res.json([]);
        return;
      }
      act(behaviour, req, res, failuresByRequest);
    });
  }

  return router;
}

function act(
  behaviour: Behaviour,
  req: Request,
  res: Response,
  failuresByRequest: Map<string, number>,
) {
  switch (behaviour.kind) {
    case 'respond': {
      const timer = setTimeout(() => res.json(behaviour.hotels), behaviour.delayMs ?? 0);
      res.on('close', () => clearTimeout(timer));
      return;
    }

    case 'flaky': {
      const requestId = req.get('x-request-id') ?? 'anonymous';
      const failures = failuresByRequest.get(requestId) ?? 0;
      if (failures < behaviour.failures) {
        failuresByRequest.set(requestId, failures + 1);
        res.status(500).json({ error: 'Temporary supplier error' });
        return;
      }
      failuresByRequest.delete(requestId);
      res.json(behaviour.hotels);
      return;
    }

    case 'error':
      res.status(behaviour.status).json({ error: 'Supplier error' });
      return;

    case 'hang':
      return;
  }
}
