import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

const LINK_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const targetEmail =
      typeof body?.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : '';
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const currentUser = await adminAuth.getUser(decoded.uid);
    if (!currentUser.phoneNumber) {
      return NextResponse.json(
        { error: 'This account does not have a verified phone number to link.' },
        { status: 400 }
      );
    }

    let targetUser;
    try {
      targetUser = await adminAuth.getUserByEmail(targetEmail);
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found') {
        return NextResponse.json(
          { error: 'No existing Schmoopie account was found with that email.' },
          { status: 404 }
        );
      }
      throw err;
    }

    if (targetUser.uid === currentUser.uid) {
      return NextResponse.json(
        { error: 'That email is already linked to this exact account.' },
        { status: 400 }
      );
    }

    // Create an unguessable 192-bit link token stored server-side only
    const linkId = crypto.randomBytes(24).toString('base64url');
    const expiresAt = Date.now() + LINK_TTL_MS;

    await adminDb.collection('account_link_requests').doc(linkId).set({
      phoneUid: currentUser.uid,
      phoneNumber: currentUser.phoneNumber,
      targetUid: targetUser.uid,
      targetEmail,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      expiresAt,
    });

    return NextResponse.json({
      linkId,
      targetEmail,
      expiresAt,
    });
  } catch (error: any) {
    console.error('[request-link] Error:', error);
    return NextResponse.json(
      { error: 'Could not start account linking right now. Please try again.' },
      { status: 500 }
    );
  }
}
