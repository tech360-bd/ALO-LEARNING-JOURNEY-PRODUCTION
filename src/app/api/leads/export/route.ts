import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiTenant } from '@/lib/tenant-auth';
import { emitEvent } from '@/lib/events';

// GET /api/leads/export — download all leads as CSV
export async function GET(req: NextRequest) {
  try {
    const tenant = await resolveApiTenant(req);
    if (!tenant.ok) return tenant.response;
    const payload = tenant.tenant;

    const leads = await db.mosLead.findMany({
      where: { companyId: payload.companyId },
      orderBy: { createdAt: 'desc' },
      include: { tags: true },
    });

    const headers = ['Name', 'Email', 'Phone', 'Company', 'Source', 'Status', 'Score', 'Notes', 'Tags', 'Created At'];
    const escape = (val: any) => {
      if (val === null || val === undefined) return '';
      const s = String(val);
      // CSV escape: wrap in quotes if contains comma, quote, or newline
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const rows = leads.map((l) =>
      [
        escape(l.name),
        escape(l.email),
        escape(l.phone),
        escape(l.companyName),
        escape(l.source),
        escape(l.status),
        escape(l.score),
        escape(l.notes),
        escape(l.tags.map((t) => t.name).join('; ')),
        escape(l.createdAt.toISOString()),
      ].join(','),
    );

    const csv = [headers.join(','), ...rows].join('\n');

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="leads-export-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/leads/export]', err);
    return NextResponse.json({ error: 'Failed to export leads' }, { status: 500 });
  }
}
