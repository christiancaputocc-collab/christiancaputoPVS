import type { SupportReportStore } from '@pvs/shared';
import { supabaseServer } from './supabase/server';

/** PVS-033: database calls for support reports, run as the signed-in person (RLS applies). */
export async function supportReportStore(): Promise<SupportReportStore> {
  const supabase = await supabaseServer();
  return {
    async insert(row) {
      const { data, error } = await supabase
        .from('support_reports')
        .insert(row)
        .select('id')
        .single();
      if (error || !data) return null;
      return { id: (data as { id: string }).id };
    },
    async setEmailStatus(id, status, error) {
      await supabase.rpc('set_support_report_email_status', {
        p_id: id,
        p_status: status,
        p_error: error,
      });
    },
  };
}
