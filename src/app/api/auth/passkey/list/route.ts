import { NextResponse } from 'next/server';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const snap = await getAdminDb()
      .collection('passkeys')
      .where('uid', '==', decoded.uid)
      .get();

    const passkeys = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          deviceLabel: String(data.deviceLabel || 'Biometric Passkey'),
          credentialDeviceType: data.credentialDeviceType || 'multiDevice',
          credentialBackedUp: Boolean(data.credentialBackedUp),
          createdAtMs: Number(data.createdAtMs || 0),
          lastUsedAtMs: Number(data.lastUsedAtMs || 0),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    return NextResponse.json({ passkeys });
  } catch (error: any) {
    console.error('[passkey/list] GET error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load passkeys.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing passkey id.' }, { status: 400 });
    }

    const ref = getAdminDb().collection('passkeys').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Passkey not found.' }, { status: 404 });
    }
    if (snap.data()?.uid !== decoded.uid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await ref.delete();
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('[passkey/list] DELETE error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not remove passkey.' },
      { status: 500 }
    );
  }
}
