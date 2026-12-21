import { NextResponse } from 'next/server';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { purgeExpiredCoupleVaults } from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

function toUtcDayKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

async function safeCount(collectionName: string): Promise<number> {
  try {
    const snap = await getAdminDb().collection(collectionName).count().get();
    return snap.data().count || 0;
  } catch {
    try {
      const snap = await getAdminDb().collection(collectionName).get();
      return snap.size;
    } catch {
      return 0;
    }
  }
}

export async function GET(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const fourteenDaysAgoMs = nowMs - 14 * dayMs;

    // 1. Active user metrics (DAU / WAU / MAU + paired vs solo)
    const [authList, usersSnap] = await Promise.all([
      adminAuth.listUsers(1000),
      adminDb.collection('users').get(),
    ]);

    let dau = 0;
    let wau = 0;
    let mau = 0;
    for (const u of authList.users) {
      const lastMs = u.metadata.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) : 0;
      if (!lastMs || Number.isNaN(lastMs)) continue;
      const diff = nowMs - lastMs;
      if (diff <= dayMs) dau += 1;
      if (diff <= 7 * dayMs) wau += 1;
      if (diff <= 30 * dayMs) mau += 1;
    }

    let pairedUsers = 0;
    let soloUsers = 0;
    for (const d of usersSnap.docs) {
      if (d.data()?.partnerUid) pairedUsers += 1;
      else soloUsers += 1;
    }

    // 2. Traffic & location telemetry from last 14 days
    const eventsSnap = await adminDb
      .collection('analytics_events')
      .where('createdAtMs', '>=', fourteenDaysAgoMs)
      .get();

    const dayBuckets = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * dayMs);
      dayBuckets.set(toUtcDayKey(d), 0);
    }

    const pageCounts = new Map<string, number>();
    const locationCounts = new Map<string, number>();
    const deviceBreakdown = { desktop: 0, mobile: 0, android_app: 0 };

    for (const docSnap of eventsSnap.docs) {
      const ev = docSnap.data() as Record<string, any>;
      const dk = typeof ev.dayKey === 'string' ? ev.dayKey : null;
      if (dk && dayBuckets.has(dk)) {
        dayBuckets.set(dk, (dayBuckets.get(dk) || 0) + 1);
      }

      const path = String(ev.path || '/');
      pageCounts.set(path, (pageCounts.get(path) || 0) + 1);

      const dev = ev.deviceType as 'desktop' | 'mobile' | 'android_app';
      if (dev === 'android_app') deviceBreakdown.android_app += 1;
      else if (dev === 'mobile') deviceBreakdown.mobile += 1;
      else deviceBreakdown.desktop += 1;

      const locLabel = [ev.city, ev.region, ev.country].filter(Boolean).join(', ');
      if (locLabel) {
        locationCounts.set(locLabel, (locationCounts.get(locLabel) || 0) + 1);
      }
    }

    // Also aggregate user check-in & restaurant cities so location insights are rich even on localhost
    const [checkinsSnap, restaurantsSnap] = await Promise.all([
      adminDb.collection('checkins').limit(300).get(),
      adminDb.collection('restaurants').limit(300).get(),
    ]);
    const activityCityCounts = new Map<string, number>();
    for (const d of checkinsSnap.docs) {
      const data = d.data();
      const label = [data.city, data.state].filter(Boolean).join(', ');
      if (label) activityCityCounts.set(label, (activityCityCounts.get(label) || 0) + 1);
    }
    for (const d of restaurantsSnap.docs) {
      const data = d.data();
      const label = [data.locationCity, data.locationState].filter(Boolean).join(', ');
      if (label) activityCityCounts.set(label, (activityCityCounts.get(label) || 0) + 1);
    }

    // 3. Content totals, Date Mode, Safety Reports & Locked Vaults
    const [
      postsCount,
      albumsCount,
      checkinsCount,
      restaurantsCount,
      winesCount,
      cocktailsCount,
      moviesCount,
      gamesCount,
      eventsCount,
      messagesCount,
      activeDatingSnap,
      datingMatchesCount,
      reportsSnap,
      vaultsSnap,
    ] = await Promise.all([
      safeCount('posts'),
      safeCount('albums'),
      safeCount('checkins'),
      safeCount('restaurants'),
      safeCount('wines'),
      safeCount('cocktails'),
      safeCount('movies'),
      safeCount('couple_games'),
      safeCount('couple_events'),
      safeCount('messages'),
      adminDb.collection('dating_profiles').where('enabled', '==', true).get(),
      safeCount('dating_matches'),
      adminDb.collection('dating_reports').where('status', '==', 'open').get(),
      adminDb.collection('archived_couples').get(),
    ]);

    let expiredVaults = 0;
    for (const v of vaultsSnap.docs) {
      const purgeAfterAt = Number(v.data()?.purgeAfterAt || 0);
      if (purgeAfterAt && purgeAfterAt <= nowMs) expiredVaults += 1;
    }

    const openReports = reportsSnap.docs
      .map((d) => {
        const data = d.data() as Record<string, any>;
        return {
          id: d.id,
          reporterUid: String(data.reporterUid || ''),
          targetUid: String(data.targetUid || ''),
          reason: String(data.reason || 'Safety report'),
          details: data.details ? String(data.details) : null,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : null,
        };
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 20);

    const dailyTraffic = Array.from(dayBuckets.entries()).map(([date, views]) => ({
      date: date.slice(5), // MM-DD
      fullDate: date,
      views,
    }));

    const topPages = Array.from(pageCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([path, views]) => ({ path, views }));

    const topTrafficLocations = Array.from(locationCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([location, count]) => ({ location, count }));

    const topVenueCities = Array.from(activityCityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([city, count]) => ({ city, count }));

    return NextResponse.json({
      activeUsers: {
        totalUsers: authList.users.length,
        dau,
        wau,
        mau,
        pairedUsers,
        soloUsers,
      },
      traffic14d: {
        totalViews: eventsSnap.size,
        dailyTraffic,
        topPages,
        topTrafficLocations,
        topVenueCities,
        deviceBreakdown,
      },
      contentTotals: {
        posts: postsCount,
        albums: albumsCount,
        checkins: checkinsCount,
        restaurants: restaurantsCount,
        wines: winesCount,
        cocktails: cocktailsCount,
        movies: moviesCount,
        games: gamesCount,
        events: eventsCount,
        messages: messagesCount,
      },
      datingStats: {
        activeProfiles: activeDatingSnap.size,
        activeMatches: datingMatchesCount,
        openReportsCount: reportsSnap.size,
        openReports,
      },
      vaultStats: {
        totalLockedVaults: vaultsSnap.size,
        expiredVaults,
      },
      gaMeasurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || null,
    });
  } catch (error: any) {
    console.error('[api/admin/analytics GET] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load admin analytics.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const body = await request.json().catch(() => null);
    const action = String(body?.action || '');

    if (action === 'purge_expired_vaults') {
      const res = await purgeExpiredCoupleVaults();
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'resolve_report' && typeof body?.reportId === 'string') {
      await getAdminDb()
        .collection('dating_reports')
        .doc(body.reportId)
        .set({ status: 'resolved', resolvedAt: Date.now() }, { merge: true });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[api/admin/analytics POST] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Action failed.' },
      { status: 500 }
    );
  }
}
