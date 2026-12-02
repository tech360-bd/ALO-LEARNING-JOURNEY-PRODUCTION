import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiTenant } from '@/lib/tenant-auth';

// GET /api/settings/sessions — list user's sessions
export async function GET(req: NextRequest) {
  try {
    const tenant = await resolveApiTenant(req);
    if (!tenant.ok) return tenant.response;
    const payload = tenant.tenant;

    const sessions = await db.userSession.findMany({
      where: { userId: payload.userId },
      orderBy: { lastActiveAt: 'desc' },
      take: 20,
    });

    return NextResponse.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        device: s.deviceInfo,
        ip: s.ipAddress || '—',
        location: s.location || 'Unknown',
        lastActive: timeAgo(s.lastActiveAt),
        current: s.id === payload.sid,
      })),
    });
  } catch (err) {
    console.error('[GET /api/settings/sessions]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function timeAgo(d: Date): string {
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return 'Now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
  return `${Math.floor(seconds / 86400)} days ago`;
}
