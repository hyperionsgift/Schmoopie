import { NextResponse } from 'next/server';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

export interface AdminUserRecord {
  uid: string;
  name: string | null;
  email: string | null;
  authEmail: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  authPhoneNumber: string | null;
  profilePictureUrl: string | null;
  providers: string[];
  disabled: boolean;
  coupleId: string | null;
  partnerUid: string | null;
  partnerName: string | null;
  onboardingCompleted: boolean;
  legalAcceptedVersion: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

export async function GET(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    // Fetch all Firebase Auth users (paginated)
    const authUsers = [];
    let pageToken: string | undefined;
    do {
      const page = await adminAuth.listUsers(1000, pageToken);
      authUsers.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);

    // Fetch all Firestore user profile docs
    const profilesSnap = await adminDb.collection('users').get();
    const profileMap = new Map<string, Record<string, any>>();
    profilesSnap.forEach((d) => {
      profileMap.set(d.id, d.data());
    });

    const combined: AdminUserRecord[] = authUsers.map((au) => {
      const profile = profileMap.get(au.uid) || {};
      const providers = au.providerData.map((p) => p.providerId);
      return {
        uid: au.uid,
        name: (profile.name as string) || au.displayName || null,
        email: (profile.email as string) || au.email || null,
        authEmail: au.email || null,
        emailVerified: Boolean(au.emailVerified),
        phoneNumber: (profile.phoneNumber as string) || au.phoneNumber || null,
        authPhoneNumber: au.phoneNumber || null,
        profilePictureUrl: (profile.profilePictureUrl as string) || au.photoURL || null,
        providers,
        disabled: Boolean(au.disabled),
        coupleId: (profile.coupleId as string) || null,
        partnerUid: (profile.partnerUid as string) || null,
        partnerName: null,
        onboardingCompleted: profile.onboardingCompleted === true,
        legalAcceptedVersion: (profile.legalAcceptedVersion as string) || null,
        createdAt: au.metadata.creationTime || null,
        lastSignInAt: au.metadata.lastSignInTime || null,
      };
    });

    // Populate partner names for display
    const byUid = new Map(combined.map((u) => [u.uid, u]));
    for (const u of combined) {
      if (u.partnerUid) {
        const partner = byUid.get(u.partnerUid);
        u.partnerName = partner?.name || partner?.email || partner?.phoneNumber || u.partnerUid;
      }
    }

    // Sort newest first
    combined.sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return bTime - aTime;
    });

    // Also pull recent error logs count for quick visibility
    const errorSnap = await adminDb.collection('error_logs').limit(50).get();

    return NextResponse.json({
      users: combined,
      errorLogCount: errorSnap.size,
    });
  } catch (error: any) {
    console.error('[admin/users GET] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load users.' },
      { status: 500 }
    );
  }
}
