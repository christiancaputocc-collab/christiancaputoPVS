'use client';

import { P, PRODUCT_GROUPS } from '@pvs/shared';
import { usePathname, useRouter } from 'next/navigation';
import { SelectField } from '@/components/forms';

/** Desktop filter bar (S3): applied at once, combined, reset when leaving the screen. */
export function InventoryFilters({
  locations,
  location,
  group,
}: {
  locations: { id: string; name: string }[];
  location: string | null;
  group: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const go = (next: { location?: string | null; group?: string | null }) => {
    const q = new URLSearchParams();
    const l = next.location !== undefined ? next.location : location;
    const g = next.group !== undefined ? next.group : group;
    if (l) q.set('location', l);
    if (g) q.set('group', g);
    router.push(q.toString() ? `${pathname}?${q}` : pathname, { scroll: false });
  };
  return (
    <div className="filter-bar">
      <SelectField
        name="location"
        label={P.location}
        defaultValue={location ?? ''}
        key={`l-${location}`}
        options={[
          { value: '', label: P.all },
          ...locations.map((l) => ({ value: l.id, label: l.name })),
        ]}
        onChange={(v) => go({ location: v || null })}
      />
      <SelectField
        name="group"
        label={P.productGroup}
        defaultValue={group ?? ''}
        key={`g-${group}`}
        options={[
          { value: '', label: P.all },
          ...PRODUCT_GROUPS.map((g) => ({ value: g, label: P.productGroups[g] })),
        ]}
        onChange={(v) => go({ group: v || null })}
      />
      {location || group ? (
        <button
          type="button"
          className="btn btn-tertiary"
          onClick={() => router.push(pathname, { scroll: false })}
        >
          {P.clearFilters}
        </button>
      ) : null}
    </div>
  );
}
