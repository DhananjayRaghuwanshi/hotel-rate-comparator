import type { SearchResult } from '../lib/search-hotels';

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const STATUS_TEXT: Record<SearchResult['suppliers'][number]['status'], string> = {
  ok: 'responded',
  empty: 'had no hotels',
  failed: 'was unavailable',
  timed_out: 'took too long, so we skipped it',
};

export function SearchOutcome({ result }: { result: SearchResult }) {
  return (
    <>
      {result.status === 'found' ? (
        <article className="best">
          <div>
            <h2>{result.best.name}</h2>
            <p>from Supplier {result.best.supplier}</p>
          </div>
          <p className="price">
            {rupees.format(result.best.price)} <span>per night</span>
          </p>
        </article>
      ) : (
        <p className="note">{result.message}. Try another city.</p>
      )}

      <ul className="suppliers">
        {result.suppliers.map(({ supplier, status }) => (
          <li key={supplier}>
            Supplier {supplier} {STATUS_TEXT[status]}
          </li>
        ))}
      </ul>
    </>
  );
}
