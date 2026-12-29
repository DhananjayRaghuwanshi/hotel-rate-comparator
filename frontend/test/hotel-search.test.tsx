import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Page from '../app/page';

const suppliers = [
  { supplier: 'A', status: 'timed_out', hotelCount: 0 },
  { supplier: 'B', status: 'ok', hotelCount: 1 },
];

const found = {
  status: 'found',
  best: { hotelId: 'MAA-1', name: 'Mylapore Residency', price: 3300, supplier: 'B' },
  suppliers,
};

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
});

function answer(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body };
}

async function submitSearch() {
  const user = userEvent.setup();
  render(<Page />);
  await user.type(screen.getByLabelText('City'), 'Chennai');
  fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-02-01' } });
  fireEvent.change(screen.getByLabelText('Check-out date'), { target: { value: '2027-02-03' } });
  await user.click(screen.getByRole('button', { name: 'Search' }));
  return user;
}

it('sends the form to the backend and shows hotel, price and supplier', async () => {
  fetchMock.mockResolvedValue(answer(200, found));

  await submitSearch();

  expect(await screen.findByText('Mylapore Residency')).toBeInTheDocument();
  expect(screen.getByText(/₹3,300/)).toBeInTheDocument();
  expect(screen.getByText('from Supplier B')).toBeInTheDocument();
  expect(screen.getByText(/Supplier A took too long/)).toBeInTheDocument();
  expect(fetchMock.mock.calls[0][0]).toBe(
    'http://localhost:4000/api/search-hotels?city=Chennai&checkIn=2027-02-01&checkOut=2027-02-03',
  );
});

it('shows a loading state while it waits', async () => {
  fetchMock.mockReturnValue(new Promise(() => {}));

  await submitSearch();

  expect(screen.getByText(/Comparing rates/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Searching…' })).toBeDisabled();
});

it('shows the message from the backend when the search fails', async () => {
  fetchMock.mockResolvedValue(
    answer(502, { error: { code: 'SUPPLIERS_UNAVAILABLE', message: 'Both suppliers are down' } }),
  );

  await submitSearch();

  expect(await screen.findByRole('alert')).toHaveTextContent('Both suppliers are down');
});

it('explains when the backend cannot be reached', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

  await submitSearch();

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the search service');
});

it('says so when there are no hotels', async () => {
  fetchMock.mockResolvedValue(
    answer(200, { status: 'no_hotels', message: 'No hotels found', suppliers }),
  );

  await submitSearch();

  expect(await screen.findByText(/No hotels found/)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('aborts the request when the user cancels', async () => {
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementation((_url, options: RequestInit) => {
    signal = options.signal!;
    return new Promise((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason));
    });
  });

  const user = await submitSearch();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));

  await waitFor(() => expect(screen.getByText('Search cancelled.')).toBeInTheDocument());
  expect(signal?.aborted).toBe(true);
});
