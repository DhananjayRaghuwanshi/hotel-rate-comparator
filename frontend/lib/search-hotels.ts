import type { ApiError, HotelSearch, SearchResult } from '../../backend/src/types';

export type { HotelSearch, SearchResult };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** An error whose message is written for the user. */
export class SearchError extends Error {}

/**
 * Calls the backend directly instead of through a Next.js proxy: aborting the request then
 * closes the backend's connection, which is what cancels the workflow.
 */
export async function searchHotels(
  search: HotelSearch,
  signal: AbortSignal,
): Promise<SearchResult> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/search-hotels?${new URLSearchParams({ ...search })}`, {
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new SearchError('Could not reach the search service. Check that it is running.');
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiError | null;
    throw new SearchError(body?.error?.message ?? 'Something went wrong. Please try again.');
  }
  return (await response.json()) as SearchResult;
}
