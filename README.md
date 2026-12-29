# Hotel Rate Comparator

Search hotels by city and dates and get the cheapest rate from two suppliers. A Temporal workflow
calls both suppliers in parallel, retries the ones that fail, gives up on the ones that are too
slow, and returns the best rate from whoever answered.

**Stack:** Next.js (React, TypeScript), Node.js, Express 5, Temporal TypeScript SDK, Jest

## Setup

You need **Node.js 20.9 or newer** (22 or 24 recommended) and an internet connection for the first
run. Docker and the Temporal CLI are not needed.

```bash
npm install
npm run dev
```

Then open **http://localhost:3000**. The first start takes a little longer, because it downloads
the Temporal dev server. Wait for `Worker ready on task queue "hotel-search"` in the terminal.

| What | Where |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:4000/api/search-hotels |
| Mock suppliers | http://localhost:4000/supplierA/hotels, http://localhost:4000/supplierB/hotels |
| Temporal web UI | http://localhost:8233 |

### Run each part on its own

`npm run dev` starts all four processes. To run them in separate terminals:

| Script | Starts |
| --- | --- |
| `npm run temporal` | Local Temporal server and its web UI |
| `npm run worker` | Temporal worker (workflow and activities) |
| `npm run api` | Backend API and the mock suppliers |
| `npm run web` | Frontend |

If you already run Temporal on port 7233, `npm run temporal` detects it and uses that one.

### Settings

Everything has a default. Override with environment variables if you need to:

| Variable | Default | Used by |
| --- | --- | --- |
| `API_PORT` | `4000` | API, worker |
| `WEB_ORIGIN` | `http://localhost:3000` | API (CORS) |
| `TEMPORAL_ADDRESS` | `127.0.0.1:7233` | API, worker |
| `TEMPORAL_NAMESPACE` | `default` | API, worker |
| `SUPPLIER_BASE_URL` | `http://localhost:4000` | Worker |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Frontend |
| `TEMPORAL_CLI_PATH` | not set (downloads the CLI) | Dev server, tests |

## Try the scenarios

The mock suppliers behave differently for each city, so every scenario can be shown from the search
form. The same list is under **Demo cities** on the page.

| City | Suppliers | Result |
| --- | --- | --- |
| Delhi | A is cheaper | Supplier A, ₹4,200 |
| Mumbai | B is cheaper | Supplier B, ₹6,400 |
| Jaipur | Same rate | Supplier A, ₹3,500 |
| Goa | A returns HTTP 500 | Supplier B, ₹2,900 |
| Pune | Both return errors | Error message |
| Shimla | A returns an empty list | Supplier B, ₹3,100 |
| Leh | Both return empty lists | "No hotels found" |
| Chennai | A takes 8 seconds | Supplier B, ₹3,300, after 5 seconds |
| Hyderabad | A never answers | Supplier B, ₹3,700, after 5 seconds |
| Kolkata | A fails twice, then answers | Supplier A, ₹2,800 |
| Bengaluru | Both take 4 seconds | Press **Cancel** to stop the search |

Any other city has no hotels at either supplier.

## How it works

```
Browser ──GET /api/search-hotels──▶ Express API ──start / cancel──▶ Temporal server
                                                                         │
                                                                         ▼
                                                    Worker: searchHotels workflow
                                                      │                       │
                                              activity (A)               activity (B)
                                                      ▼                       ▼
                                            /supplierA/hotels        /supplierB/hotels
```

| File | Role |
| --- | --- |
| `backend/src/temporal/workflows.ts` | The workflow: parallel calls, deadline, cancellation, result |
| `backend/src/temporal/activities.ts` | The HTTP call to one supplier |
| `backend/src/temporal/select-best-rate.ts` | Picks the cheapest hotel (pure function) |
| `backend/src/temporal/search-service.ts` | Starts and cancels workflows for the API |
| `backend/src/api/app.ts` | The endpoint, error mapping, cancel on disconnect |
| `backend/src/suppliers/` | The mock supplier APIs and their scenarios |
| `frontend/app/hotel-search.tsx` | The form and its loading, result, error and cancelled states |

### Design decisions

- **One deadline per supplier.** Each supplier gets 5 seconds in total, retries included. A
  `CancellationScope.withTimeout` cancels the activity when time is up, so a search never waits much
  longer than 5 seconds.
- **Retries.** Up to 3 attempts, starting 200 ms apart and doubling. A 4xx from a supplier is not
  retried, because the same request would be refused again.
- **One bad supplier never fails the search.** Each supplier's failure becomes a status (`failed`,
  `timed_out`) instead of an exception. The workflow only fails when no supplier answered.
- **Ties are deterministic.** Results are compared in a fixed supplier order, not in the order they
  arrive, and only a strictly lower price replaces the current best. Supplier A wins a tie.
- **Cancelling reaches the supplier call.** Cancel closes the browser's request. The API sees the
  disconnect and cancels the workflow, the workflow cancels its activities, and each activity learns
  about it from its heartbeat and aborts its HTTP request. The workflow closes as *Cancelled*.

### API

`GET /api/search-hotels?city=Delhi&checkIn=2027-01-15&checkOut=2027-01-17`

```json
{
  "status": "found",
  "best": { "hotelId": "DEL-1", "name": "Lodhi Garden Stay", "price": 4200, "supplier": "A" },
  "suppliers": [
    { "supplier": "A", "status": "ok", "hotelCount": 2 },
    { "supplier": "B", "status": "ok", "hotelCount": 2 }
  ]
}
```

| Case | HTTP | Body |
| --- | --- | --- |
| Rate found | 200 | `status: "found"` |
| No hotels | 200 | `status: "no_hotels"`, `message: "No hotels found"` |
| Invalid input | 400 | `error.code: "INVALID_SEARCH"` |
| Every supplier failed | 502 | `error.code: "SUPPLIERS_UNAVAILABLE"` |
| Temporal is down | 503 | `error.code: "SEARCH_UNAVAILABLE"` |
| No worker finished the search in 20 seconds | 504 | `error.code: "SEARCH_TIMED_OUT"` |

## Tests

```bash
npm test                 # everything (about a minute)
npm run test:unit        # backend units and frontend, no Temporal server needed
npm run test:workflow    # workflow and end-to-end tests
npm run test:coverage    # backend tests with a coverage report
npm run typecheck
```

The workflow tests start their own local Temporal server on a free port. Nothing has to be running.

| Scenario | Workflow test (`search-hotels.test.ts`) | End-to-end test (`end-to-end.test.ts`) |
| --- | --- | --- |
| Supplier A cheaper | returns A's hotel when supplier A is cheaper | Delhi |
| Supplier B cheaper | returns B's hotel when supplier B is cheaper | Mumbai |
| Same rate | returns supplier A on a tie, even when B answers first | Jaipur |
| A fails, B succeeds | returns B's hotel when supplier A keeps failing | Goa |
| Both fail | fails when both suppliers fail | Pune |
| One returns empty | uses the other supplier when one returns nothing | Shimla |
| Both return empty | returns "No hotels found" when both return nothing | Leh |
| One takes more than 5 seconds | cancels a supplier that takes more than 5 seconds and uses the other one | Chennai, Hyderabad |
| A fails twice, then succeeds | retries a supplier that fails twice before it succeeds | Kolkata |
| User cancels | stops gracefully when the user cancels | Bengaluru |

The coverage report shows a low number for `workflows.ts`. Workflow code runs inside Temporal's
sandbox, where Jest cannot measure it. The scenarios above are its real coverage.

The unit tests cover rate selection, the supplier activity, the mock suppliers, the API's responses
and the search page.

## Assumptions

- A search returns the single cheapest hotel in the city, not a full list.
- Both suppliers quote INR per night on the same basis, so prices are compared directly.
- When one supplier returns nothing and the other fails, the answer is "No hotels found", and the
  supplier list shows which one failed.
- Dates are validated and passed to the suppliers, but the mock prices do not depend on them.

## Known limitations

- The API holds the HTTP request open until the workflow finishes. That suits searches of up to 5
  seconds. Slower ones would need a search ID and polling, or server-sent events.
- The mock suppliers run inside the API process, to keep the setup small.
- Results are not cached, so every search calls both suppliers.
- There is no authentication or rate limiting.
- `npm install` reports audit warnings from Jest's jsdom environment, which is only used in tests.
  `npm audit --omit=dev` reports none.
- The dev server keeps workflow history in memory and loses it when it stops.
