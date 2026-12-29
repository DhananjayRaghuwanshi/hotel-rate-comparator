/** The mock suppliers behave differently for each of these (backend/src/suppliers/scenarios.ts). */
const DEMO_CITIES = [
  ['Delhi', 'Supplier A is cheaper'],
  ['Mumbai', 'Supplier B is cheaper'],
  ['Jaipur', 'Same rate from both'],
  ['Goa', 'Supplier A is down'],
  ['Pune', 'Both are down'],
  ['Shimla', 'Supplier A has no hotels'],
  ['Leh', 'Neither has hotels'],
  ['Chennai', 'Supplier A takes 8 seconds'],
  ['Hyderabad', 'Supplier A never answers'],
  ['Kolkata', 'Supplier A fails twice, then answers'],
  ['Bengaluru', 'Both take 4 seconds (try Cancel)'],
] as const;

interface Props {
  disabled: boolean;
  onPick: (city: string) => void;
}

export function DemoCities({ disabled, onPick }: Props) {
  return (
    <details>
      <summary>Demo cities</summary>
      <p>The mock suppliers behave differently for each city. Pick one, then search.</p>
      <ul>
        {DEMO_CITIES.map(([city, scenario]) => (
          <li key={city}>
            <button type="button" className="secondary" disabled={disabled} onClick={() => onPick(city)}>
              {city}
            </button>
            {scenario}
          </li>
        ))}
      </ul>
    </details>
  );
}
