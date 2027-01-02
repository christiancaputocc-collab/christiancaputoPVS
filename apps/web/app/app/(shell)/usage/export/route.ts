import {
  csvAmount,
  csvDateTimeInZone,
  csvDocument,
  isAdminRole,
  isUsageRange,
  itemLabel,
  topEntriesFilename,
  topItemLabel,
  topSummaryFilename,
  usageEntriesFilename,
  usageSummaryFilename,
  type ItemUsage,
  type UsageEntry,
  type UsageRange,
} from '@pvs/shared';
import { NextResponse } from 'next/server';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import {
  loadItemUsage,
  loadItemUsageEntries,
  loadTopDispensed,
  loadTopDispensedEntries,
  loadUsagePreferences,
} from '@/lib/usageData';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csvResponse(filename: string, body: string) {
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

function forbidden() {
  return new NextResponse('Forbidden', { status: 403 });
}

export async function GET(request: Request) {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return forbidden();

  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') ?? '';
  const choice = url.searchParams.get('choice') ?? '';

  if (kind === 'item') {
    const itemId = url.searchParams.get('item') ?? '';
    const range = url.searchParams.get('range') ?? '30d';
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (!UUID.test(itemId) || !isUsageRange(range)) {
      return new NextResponse('Bad request', { status: 400 });
    }
    const supabase = await supabaseServer();
    const { data: item } = await supabase
      .from('items')
      .select('id, name, product_group, strength, dosage_form, unit')
      .eq('id', itemId)
      .eq('clinic_id', clinic.id)
      .maybeSingle();
    if (!item) return new NextResponse('Not found', { status: 404 });
    const label = itemLabel({
      name: item.name as string,
      product_group: item.product_group as 'not_medication',
      strength: item.strength as string | null,
      dosage_form: item.dosage_form as string | null,
    });
    const prefs = await loadUsagePreferences();
    if (!prefs) return new NextResponse('Error', { status: 500 });

    if (choice === 'screen') {
      if (!prefs.show_dispensed && !prefs.show_wasted) {
        return new NextResponse('Bad request', { status: 400 });
      }
      const usage = await loadItemUsage(clinic.id, itemId, range as UsageRange, from, to);
      if (!usage) return new NextResponse('Error', { status: 500 });
      return csvResponse(
        usageSummaryFilename(label, itemId, usage.from, usage.to),
        itemSummaryCsv(label, usage, prefs.show_dispensed, prefs.show_wasted),
      );
    }

    if (choice === 'entries') {
      const packed = await loadItemUsageEntries(clinic.id, itemId, range as UsageRange, from, to);
      if (!packed) return new NextResponse('Error', { status: 500 });
      return csvResponse(
        usageEntriesFilename(label, itemId, packed.from, packed.to),
        entriesCsv(label, packed.time_zone, packed.entries, true, true),
      );
    }
    return new NextResponse('Bad request', { status: 400 });
  }

  if (kind === 'top') {
    const unit = url.searchParams.get('unit') ?? '';
    const top = await loadTopDispensed(clinic.id);
    if (!top) return new NextResponse('Error', { status: 500 });
    const tab = top.units.find((u) => u.unit === unit) ?? top.units[0];
    if (!tab) return new NextResponse('Bad request', { status: 400 });

    if (choice === 'screen') {
      const rows = tab.items.map((item) => [
        item.rank,
        topItemLabel(item),
        csvAmount(Number(item.amount)),
        item.unit,
      ]);
      return csvResponse(
        topSummaryFilename(tab.unit, top.from, top.to),
        csvDocument(['rank', 'item', 'dispensed', 'unit'], rows),
      );
    }
    if (choice === 'entries') {
      const packed = await loadTopDispensedEntries(clinic.id, tab.unit);
      if (!packed) return new NextResponse('Error', { status: 500 });
      const ids = [...new Set(packed.entries.map((e) => e.item_id).filter(Boolean))] as string[];
      const labels = new Map<string, string>();
      if (ids.length) {
        const supabase = await supabaseServer();
        const { data: items } = await supabase
          .from('items')
          .select('id, name, product_group, strength, dosage_form')
          .eq('clinic_id', clinic.id)
          .in('id', ids);
        for (const item of items ?? []) {
          labels.set(
            item.id as string,
            itemLabel({
              name: item.name as string,
              product_group: item.product_group as 'not_medication',
              strength: item.strength as string | null,
              dosage_form: item.dosage_form as string | null,
            }),
          );
        }
      }
      const labeled = packed.entries.map((e) => ({
        ...e,
        item: (e.item_id && labels.get(e.item_id)) || e.item,
      }));
      return csvResponse(
        topEntriesFilename(tab.unit, packed.from, packed.to),
        entriesCsv('', packed.time_zone, labeled, true, false),
      );
    }
    return new NextResponse('Bad request', { status: 400 });
  }

  return new NextResponse('Bad request', { status: 400 });
}

function itemSummaryCsv(
  label: string,
  usage: ItemUsage,
  showDispensed: boolean,
  showWasted: boolean,
): string {
  const headers = ['item', 'period_start', 'period_end'];
  if (showDispensed) headers.push('dispensed');
  if (showWasted) headers.push('wasted');
  headers.push('unit');
  const rows = usage.buckets.map((b) => {
    const row: (string | number)[] = [label, b.period_start, b.period_end];
    if (showDispensed) row.push(csvAmount(Number(b.dispensed)));
    if (showWasted) row.push(csvAmount(Number(b.wasted)));
    row.push(usage.unit);
    return row;
  });
  return csvDocument(headers, rows);
}

function entriesCsv(
  fallbackItem: string,
  timeZone: string,
  entries: UsageEntry[],
  includeDispensed: boolean,
  includeWasted: boolean,
): string {
  const rows = entries
    .filter((e) => (e.reason === 'dispensed' ? includeDispensed : includeWasted))
    .map((e) => {
      const stamp = csvDateTimeInZone(e.recorded_at, timeZone);
      return [
        e.item ?? fallbackItem,
        stamp.date_time,
        timeZone,
        stamp.utc_offset,
        e.reason === 'waste' ? 'Wasted' : 'Dispensed',
        csvAmount(Number(e.amount)),
        e.unit,
        e.location ?? '',
      ];
    });
  return csvDocument(
    ['item', 'date_time', 'time_zone', 'utc_offset', 'type', 'amount', 'unit', 'location'],
    rows,
  );
}
