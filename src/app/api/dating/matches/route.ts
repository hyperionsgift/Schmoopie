import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

function normalizeStr(v?: string | null): string {
  return (v || '').trim().toLowerCase();
}

export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const adminDb = getAdminDb();
    const uid = decoded.uid;
    const url = new URL(request.url);
    const limitParam = Math.min(20, Math.max(1, Number(url.searchParams.get('limit') || 10)));

    // Hard server-side mutual exclusivity: paired users NEVER use Date Mode
    const userSnap = await adminDb.collection('users').doc(uid).get();
    const userData = userSnap.data() || {};
    if (userData.partnerUid) {
      await adminDb
        .collection('dating_profiles')
        .doc(uid)
        .set({ enabled: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        .catch(() => {});
      return NextResponse.json({ enabled: false, paired: true, candidates: [] });
    }

    const myProfileSnap = await adminDb.collection('dating_profiles').doc(uid).get();
    const myProfile = myProfileSnap.data() || {};
    if (!myProfile.enabled || !myProfile.ageConfirmed18Plus) {
      return NextResponse.json({ enabled: false, paired: false, candidates: [] });
    }

    const myBlocked = new Set<string>(
      Array.isArray(myProfile.blockedUids) ? myProfile.blockedUids : []
    );
    const myCity = normalizeStr(myProfile.coarseCity);
    const myState = normalizeStr(myProfile.coarseState);
    const myTags = new Set<string>(
      (Array.isArray(myProfile.tasteTags) ? myProfile.tasteTags : []).map(normalizeStr).filter(Boolean)
    );
    const mySpots = new Set<string>(
      (Array.isArray(myProfile.favoriteSpots) ? myProfile.favoriteSpots : [])
        .map(normalizeStr)
        .filter(Boolean)
    );

    // Fetch already-responded interactions so we don't repeat cards
    const interactionsSnap = await adminDb
      .collection('dating_interactions')
      .where('fromUid', '==', uid)
      .get();
    const alreadySeen = new Set<string>();
    interactionsSnap.docs.forEach((d) => {
      const target = d.data().toUid;
      if (typeof target === 'string') alreadySeen.add(target);
    });

    // Fetch active opted-in profiles
    const activeSnap = await adminDb
      .collection('dating_profiles')
      .where('enabled', '==', true)
      .get();

    const candidates: Array<{
      uid: string;
      displayName: string;
      bio: string;
      coarseArea: string;
      compatibilityScore: number;
      sharedReasons: string[];
      showcasePhotos: string[];
      favoriteSpots: string[];
      tasteTags: string[];
      sameArea: boolean;
    }> = [];

    for (const profDoc of activeSnap.docs) {
      const otherUid = profDoc.id;
      if (otherUid === uid) continue;
      if (myBlocked.has(otherUid) || alreadySeen.has(otherUid)) continue;

      const p = profDoc.data() || {};
      if (!p.ageConfirmed18Plus) continue;

      // Respect the other person's block list too
      const otherBlocked: string[] = Array.isArray(p.blockedUids) ? p.blockedUids : [];
      if (otherBlocked.includes(uid)) continue;

      // Double-check the other user isn't paired!
      const otherUserSnap = await adminDb.collection('users').doc(otherUid).get();
      const otherUser = otherUserSnap.data() || {};
      if (otherUser.partnerUid) {
        // Auto-disable stale dating profile for paired user
        await profDoc.ref
          .set({ enabled: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
          .catch(() => {});
        continue;
      }

      const otherCity = normalizeStr(p.coarseCity);
      const otherState = normalizeStr(p.coarseState);
      const sameCity = Boolean(myCity && otherCity && myCity === otherCity);
      const sameState = Boolean(myState && otherState && myState === otherState);

      const otherTagsRaw: string[] = Array.isArray(p.tasteTags) ? p.tasteTags : [];
      const otherSpotsRaw: string[] = Array.isArray(p.favoriteSpots) ? p.favoriteSpots : [];
      const sharedTags = otherTagsRaw.filter((t) => myTags.has(normalizeStr(t)));
      const sharedSpots = otherSpotsRaw.filter((s) => mySpots.has(normalizeStr(s)));

      // Compute transparent compatibility score
      let score = 58;
      const reasons: string[] = [];

      if (sameCity) {
        score += 18;
        reasons.push(`Same area: ${[p.coarseCity, p.coarseState].filter(Boolean).join(', ')}`);
      } else if (sameState) {
        score += 8;
        reasons.push(`Nearby region: ${p.coarseState}`);
      }

      if (sharedSpots.length > 0) {
        score += Math.min(14, sharedSpots.length * 7);
        reasons.push(`Both love ${sharedSpots.slice(0, 2).join(' & ')}`);
      }

      if (sharedTags.length > 0) {
        score += Math.min(18, sharedTags.length * 6);
        reasons.push(`Shared vibes: ${sharedTags.slice(0, 3).join(', ')}`);
      }

      if (reasons.length === 0 && otherTagsRaw.length > 0) {
        reasons.push(`Into ${otherTagsRaw.slice(0, 3).join(', ')}`);
      }

      score = Math.min(99, score);

      const displayName =
        String(p.displayName || otherUser.name || 'Schmoopie Member')
          .trim()
          .split(/\s+/)[0] || 'Member';
      const showcasePhotos: string[] = Array.isArray(p.showcasePhotos)
        ? p.showcasePhotos.filter((u: unknown): u is string => typeof u === 'string' && Boolean(u)).slice(0, 6)
        : [];
      if (showcasePhotos.length === 0 && p.includeProfilePhoto && otherUser.profilePictureUrl) {
        showcasePhotos.push(otherUser.profilePictureUrl);
      }

      candidates.push({
        uid: otherUid,
        displayName,
        bio: String(p.bio || '').slice(0, 320),
        coarseArea: [p.coarseCity, p.coarseState].filter(Boolean).join(', '),
        compatibilityScore: score,
        sharedReasons: reasons,
        showcasePhotos,
        favoriteSpots: otherSpotsRaw.slice(0, 6),
        tasteTags: otherTagsRaw.slice(0, 8),
        sameArea: sameCity,
      });
    }

    candidates.sort((a, b) => b.compatibilityScore - a.compatibilityScore);

    return NextResponse.json({
      enabled: true,
      paired: false,
      candidates: candidates.slice(0, limitParam),
    });
  } catch (error: any) {
    console.error('[api/dating/matches] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load matches.' },
      { status: 500 }
    );
  }
}
