import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_REPORT_FROM,
  describeReportPage,
  P,
  reportPageName,
  reportSubject,
  submitSupportReport,
  type SupportReportInput,
  type SupportReportStore,
} from '../src';

// PVS-033 (BRIEF-033; Session 8, ticket 15): database-first support reports, then Resend.

function fakeStore(opts: { failInsert?: boolean } = {}) {
  const calls: string[] = [];
  const statuses: { id: string; status: string; error: string | null }[] = [];
  const rows: unknown[] = [];
  const store: SupportReportStore = {
    async insert(row) {
      calls.push('insert');
      if (opts.failInsert) return null;
      rows.push(row);
      return { id: 'report-1' };
    },
    async setEmailStatus(id, status, error) {
      calls.push(`status:${status}`);
      statuses.push({ id, status, error });
    },
  };
  return { store, calls, statuses, rows };
}

const base: SupportReportInput = {
  clinicId: 'a0000000-0000-4000-8000-00000000000a',
  clinicName: 'Clinic A',
  userId: 'user-1',
  userName: 'Test Staff Member',
  userEmail: 'staff@clinic-a.pvs.test',
  userRole: 'staff_member',
  kind: 'issue',
  screen: '/app/inventory',
  details: 'The list did not load.',
};

const configured = {
  RESEND_API_KEY: 'test-key',
  PVS_REPORT_INBOX: 'inbox@example.test',
};

function okFetch() {
  return vi.fn(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
}

describe('PVS-033 delivery: database first, then Resend', () => {
  it('saves first, then sends, and records sent when Resend succeeds', async () => {
    const f = fakeStore();
    const fetchFn = okFetch();
    const res = await submitSupportReport(f.store, base, configured, fetchFn);
    expect(res).toEqual({ submitted: true, emailStatus: 'sent' });
    expect(f.calls).toEqual(['insert', 'status:sent']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.resend.com/emails');
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual(['inbox@example.test']);
    expect(body.from).toBe(DEFAULT_REPORT_FROM);
    expect(body.reply_to).toBe('staff@clinic-a.pvs.test');
    expect(body.subject).toBe('[Report an issue] /app/inventory · Clinic A');
  });

  it('uses PVS_REPORT_FROM when set', async () => {
    const f = fakeStore();
    const fetchFn = okFetch();
    await submitSupportReport(
      f.store,
      base,
      { ...configured, PVS_REPORT_FROM: 'PVS <sender@example.test>' },
      fetchFn,
    );
    const [, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body)).from).toBe('PVS <sender@example.test>');
  });

  it('still counts as submitted when Resend answers with an error, and records failed', async () => {
    const f = fakeStore();
    const fetchFn = vi.fn(
      async () => new Response('nope', { status: 500 }),
    ) as unknown as typeof fetch;
    const res = await submitSupportReport(f.store, base, configured, fetchFn);
    expect(res).toEqual({ submitted: true, emailStatus: 'failed' });
    expect(f.statuses).toEqual([
      { id: 'report-1', status: 'failed', error: 'Resend responded 500' },
    ]);
  });

  it('still counts as submitted when the Resend request throws, without storing secrets', async () => {
    const f = fakeStore();
    const fetchFn = vi.fn(async () => {
      throw new TypeError('network down test-key');
    }) as unknown as typeof fetch;
    const res = await submitSupportReport(f.store, base, configured, fetchFn);
    expect(res.submitted).toBe(true);
    expect(res.emailStatus).toBe('failed');
    expect(f.statuses[0]?.error).not.toContain('test-key');
  });

  it('cuts a long stored error to 500 characters', async () => {
    const f = fakeStore();
    const fetchFn = vi.fn(
      async () => new Response('', { status: Number(`4${'0'.repeat(600)}`) }),
    ) as unknown as typeof fetch;
    await submitSupportReport(f.store, base, configured, fetchFn);
    expect((f.statuses[0]?.error ?? '').length).toBeLessThanOrEqual(500);
  });

  it.each([[{ PVS_REPORT_INBOX: 'inbox@example.test' }], [{ RESEND_API_KEY: 'test-key' }], [{}]])(
    'skips email and still counts as submitted when not configured: %o',
    async (env) => {
      const f = fakeStore();
      const fetchFn = okFetch();
      const res = await submitSupportReport(f.store, base, env, fetchFn);
      expect(res).toEqual({ submitted: true, emailStatus: 'skipped' });
      expect(fetchFn).not.toHaveBeenCalled();
      expect(f.calls).toEqual(['insert', 'status:skipped']);
    },
  );

  it('saves thumbs up to the database only, with no email', async () => {
    const f = fakeStore();
    const fetchFn = okFetch();
    const res = await submitSupportReport(
      f.store,
      { ...base, kind: 'thumbs_up', details: null },
      configured,
      fetchFn,
    );
    expect(res).toEqual({ submitted: true, emailStatus: 'skipped' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns an error only when the database save fails, and sends nothing', async () => {
    const f = fakeStore({ failInsert: true });
    const fetchFn = okFetch();
    const res = await submitSupportReport(f.store, base, configured, fetchFn);
    expect(res).toEqual({ submitted: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('omits Reply-To when the staff login email is not available', async () => {
    const f = fakeStore();
    const fetchFn = okFetch();
    await submitSupportReport(f.store, { ...base, userEmail: null }, configured, fetchFn);
    const [, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).not.toHaveProperty('reply_to');
  });
});

describe('PVS-033 subject tags and copy', () => {
  it('tags each type', () => {
    expect(reportSubject('something_wrong', '/app/locations', 'Clinic A')).toBe(
      "[Something's wrong] /app/locations · Clinic A",
    );
    expect(reportSubject('issue', '/app/inventory', 'Clinic A')).toBe(
      '[Report an issue] /app/inventory · Clinic A',
    );
    expect(reportSubject('low_rating', '/app/users', 'Clinic A')).toBe(
      '[Low rating] /app/users · Clinic A',
    );
  });

  it('has the approved privacy reminder, button label and low-rating prompt', () => {
    expect(P.reportPrivacyReminder).toBe('Please do not include pet-owner or patient names.');
    expect(P.somethingWrong).toBe("Something's wrong");
    expect(P.reportPageIssue).toBe('Report an issue with this page');
  });
});

// PVS-033C: reports record the page they were submitted from.
describe('PVS-033C page of a submitted report', () => {
  it.each([
    ['/app/inventory', 'Inventory'],
    ['/app/inventory/new', 'Add item'],
    ['/app/inventory/0b6f3c1e-1111-4222-8333-444455556666', 'Item details'],
    ['/app/inventory/0b6f3c1e-1111-4222-8333-444455556666/edit', 'Edit item'],
    ['/app/locations', 'Locations'],
    ['/app/users', 'Users and roles'],
    ['/app/settings', 'Clinic settings'],
    ['/app/account', 'Account settings'],
    ['/app/choose-clinic', 'Choose a clinic'],
  ])('names %s as %s, with the path', (path, name) => {
    expect(reportPageName(path)).toBe(name);
    expect(describeReportPage(path)).toBe(`${name} (${path})`);
  });

  it('falls back to the path alone for an unknown page', () => {
    expect(reportPageName('/app/unknown-page')).toBeNull();
    expect(describeReportPage('/app/unknown-page')).toBe('/app/unknown-page');
    expect(describeReportPage('/app')).toBe('/app');
  });

  it.each(['issue', 'something_wrong'] as const)(
    'puts the page name and path in the saved row and the email subject and body (%s)',
    async (kind) => {
      const f = fakeStore();
      const fetchFn = okFetch();
      const path = '/app/locations';
      await submitSupportReport(
        f.store,
        {
          ...base,
          kind,
          screen: describeReportPage(path),
          metadata: { pathname: path, page: reportPageName(path)! },
        },
        configured,
        fetchFn,
      );
      expect(f.rows[0]).toMatchObject({
        kind,
        screen: 'Locations (/app/locations)',
        metadata: { pathname: '/app/locations', page: 'Locations' },
      });
      const [, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
        string,
        RequestInit,
      ];
      const body = JSON.parse(String(init.body));
      expect(body.subject).toContain('Locations (/app/locations)');
      expect(body.text).toContain('Screen: Locations (/app/locations)');
      expect(body.text).toContain('pathname: /app/locations');
      expect(body.text).toContain('page: Locations');
    },
  );
});
