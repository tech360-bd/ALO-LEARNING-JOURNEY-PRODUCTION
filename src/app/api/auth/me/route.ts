import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiTenant } from '@/lib/tenant-auth';

export async function GET(req: NextRequest) {
  try {
    const tenant = await resolveApiTenant(req);
    if (!tenant.ok) return tenant.response;
    const payload = tenant.tenant;

    const user = await db.user.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const companyUser = await db.companyUser.findFirst({
      where: { userId: user.id, companyId: payload.companyId || '' },
      include: { company: true },
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: companyUser?.role || 'viewer',
        companyId: companyUser?.companyId || '',
        companyName: companyUser?.company.name || '',
        plan: companyUser?.company.plan || 'free',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
