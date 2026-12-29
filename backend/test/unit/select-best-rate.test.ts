import { selectBestRate } from '../../src/temporal/select-best-rate';
import { hotel } from '../fixtures';

describe('selectBestRate', () => {
  it('returns the cheapest hotel across suppliers', () => {
    const best = selectBestRate([
      { supplier: 'A', hotels: [hotel(300), hotel(250)] },
      { supplier: 'B', hotels: [hotel(200), hotel(400)] },
    ]);

    expect(best).toEqual({ ...hotel(200), supplier: 'B' });
  });

  it('picks supplier A when both quote the same price', () => {
    const best = selectBestRate([
      { supplier: 'A', hotels: [hotel(200)] },
      { supplier: 'B', hotels: [hotel(200)] },
    ]);

    expect(best?.supplier).toBe('A');
  });

  it('ignores a supplier without hotels', () => {
    const best = selectBestRate([
      { supplier: 'A', hotels: [] },
      { supplier: 'B', hotels: [hotel(200)] },
    ]);

    expect(best?.supplier).toBe('B');
  });

  it('returns undefined when nobody has hotels', () => {
    expect(
      selectBestRate([
        { supplier: 'A', hotels: [] },
        { supplier: 'B', hotels: [] },
      ]),
    ).toBeUndefined();
  });
});
