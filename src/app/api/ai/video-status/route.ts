import { NextRequest, NextResponse } from 'next/server';
import { resolveApiTenant } from '@/lib/tenant-auth';
import { createApprovedZai } from '@/lib/approved-zai';
export async function GET(req: NextRequest) {
  try {
    const tenant = await resolveApiTenant(req);
    if (!tenant.ok) return tenant.response;
    const payload = tenant.tenant;
    const taskId = new URL(req.url).searchParams.get('taskId');
    if (!taskId) return NextResponse.json({ error: 'taskId required' }, { status: 400 });
    try {
      const zai = await createApprovedZai();
      const result = await zai.async.result.query(taskId);
      const videoUrl = result.video_result?.[0]?.url || result.video_url || result.url || null;
      return NextResponse.json({ data: { taskId, status: result.task_status, videoUrl, isReady: result.task_status === 'SUCCESS' && !!videoUrl } });
    } catch {
      return NextResponse.json({ data: { taskId, status: 'UNKNOWN', videoUrl: null, isReady: false } });
    }
  } catch { return NextResponse.json({ error: 'Failed' }, { status: 500 }); }
}
