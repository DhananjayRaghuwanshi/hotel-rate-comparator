import { HotelSearch } from './hotel-search';

export default function Page() {
  return (
    <main>
      <h1>Find the best hotel rate</h1>
      <p className="intro">We ask two suppliers at once and show you the cheaper one.</p>
      <HotelSearch />
    </main>
  );
}
