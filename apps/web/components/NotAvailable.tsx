import { P } from '@pvs/shared';
import Link from 'next/link';

/** G5.3: identical for "doesn't exist" and "not allowed"; no data is sent. */
export function NotAvailable() {
  return (
    <section className="section">
      <h1 tabIndex={-1}>{P.notAvailableTitle}</h1>
      <p>{P.notAvailableLine}</p>
      <div>
        <Link href="/app/inventory" className="btn btn-secondary">
          {P.goToInventory}
        </Link>
      </div>
    </section>
  );
}
