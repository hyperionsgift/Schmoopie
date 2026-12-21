import { NextResponse } from 'next/server';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

export interface AdminErrorLog {
  id: string;
  timestamp: string | null;
  context: string;
  errorMessage: string;
  pageUrl: string;
  userName: string;
  userEmail: string;
}

export async function GET(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('error_logs')
      .orderBy('timestamp', 'desc')
      .limit(200)
      .get();

    const logs: AdminErrorLog[] = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.timestamp?.toDate?.();
      return {
        id: d.id,
        timestamp: ts ? ts.toISOString() : null,
        context: String(data.context || 'unknown'),
        errorMessage: String(data.errorMessage || ''),
        pageUrl: String(data.pageUrl || ''),
        userName: String(data.userName || 'Anonymous'),
        userEmail: String(data.userEmail || ''),
      };
    });

    return NextResponse.json({ logs });
  } catch (error: any) {
    console.error('[admin/error-logs GET] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load error logs.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim();
    const clearAll = searchParams.get('all') === 'true';
    const adminDb = getAdminDb();

    if (id) {
      await adminDb.collection('error_logs').doc(id).delete();
      return NextResponse.json({ success: true, deleted: 1 });
    }

    if (clearAll) {
      const snap = await adminDb.collection('error_logs').get();
      if (snap.empty) {
        return NextResponse.json({ success: true, deleted: 0 });
      }
      let batch = adminDb.batch();
      let ops = 0;
      let total = 0;
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
        ops++;
        total++;
        if (ops >= 400) {
          await batch.commit();
          batch = adminDb.batch();
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
      return NextResponse.json({ success: true, deleted: total });
    }

    return NextResponse.json(
      { error: 'Specify ?id=<logId> or ?all=true.' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('[admin/error-logs DELETE] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not delete error logs.' },
      { status: 500 }
    );
  }
}
