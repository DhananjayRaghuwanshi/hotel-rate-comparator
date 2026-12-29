'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SearchError, searchHotels, type SearchResult } from '../lib/search-hotels';
import { DemoCities } from './demo-cities';
import { SearchOutcome } from './search-outcome';

type SearchState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'done'; result: SearchResult }
  | { phase: 'failed'; message: string }
  | { phase: 'cancelled' };

export function HotelSearch() {
  const [city, setCity] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [state, setState] = useState<SearchState>({ phase: 'idle' });
  const running = useRef<AbortController | null>(null);

  const loading = state.phase === 'loading';

  // Leaving the page cancels a search that is still running.
  useEffect(() => () => running.current?.abort(), []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const controller = new AbortController();
    running.current = controller;
    setState({ phase: 'loading' });

    try {
      const result = await searchHotels({ city, checkIn, checkOut }, controller.signal);
      setState({ phase: 'done', result });
    } catch (err) {
      if (controller.signal.aborted) {
        setState({ phase: 'cancelled' });
        return;
      }
      const message =
        err instanceof SearchError ? err.message : 'Something went wrong. Please try again.';
      setState({ phase: 'failed', message });
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <label className="city">
          City
          <input
            required
            maxLength={80}
            placeholder="Delhi"
            autoComplete="off"
            value={city}
            onChange={(event) => setCity(event.target.value)}
          />
        </label>
        <label>
          Check-in date
          <input
            type="date"
            required
            value={checkIn}
            onChange={(event) => setCheckIn(event.target.value)}
          />
        </label>
        <label>
          Check-out date
          <input
            type="date"
            required
            min={checkIn ? dayAfter(checkIn) : undefined}
            value={checkOut}
            onChange={(event) => setCheckOut(event.target.value)}
          />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      <section className="outcome" aria-live="polite">
        {loading && (
          <div className="loading">
            <span className="spinner" aria-hidden="true" />
            <p>Comparing rates from both suppliers…</p>
            <button type="button" className="secondary" onClick={() => running.current?.abort()}>
              Cancel
            </button>
          </div>
        )}
        {state.phase === 'done' && <SearchOutcome result={state.result} />}
        {state.phase === 'failed' && (
          <p role="alert" className="error">
            {state.message}
          </p>
        )}
        {state.phase === 'cancelled' && <p className="note">Search cancelled.</p>}
      </section>

      <DemoCities disabled={loading} onPick={setCity} />
    </>
  );
}

function dayAfter(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
