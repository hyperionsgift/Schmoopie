import { NextResponse } from 'next/server';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminApp, getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'schmoopie-shared-moments';
const BILLING_ACCOUNT_ID = '019C4A-653EDA-7210C6';
const REGION = 'us-central1';

export interface FixedOverheadItem {
  id: string;
  label: string;
  monthlyUsd: number;
  enabled: boolean;
  note?: string;
}

const DEFAULT_FIXED_OVERHEAD: FixedOverheadItem[] = [
  {
    id: 'domain-schmoopie',
    label: 'schmoopie.app Domain (annualized)',
    monthlyUsd: 1.5,
    enabled: true,
    note: 'Namecheap renewal (~$18/yr)',
  },
  {
    id: 'apple-developer',
    label: 'Apple Developer Program ($99/yr)',
    monthlyUsd: 8.25,
    enabled: false,
    note: 'Toggle on once Apple org enrollment completes',
  },
  {
    id: 'arx-workspace',
    label: 'Google Workspace (ARX Group)',
    monthlyUsd: 7.2,
    enabled: false,
    note: 'Shared across ARX Group LLC projects',
  },
];

async function getGcpAccessToken(): Promise<string | null> {
  try {
    const app = getAdminApp();
    const tokenObj = await app.options.credential?.getAccessToken();
    if (tokenObj?.access_token) {
      return tokenObj.access_token;
    }
  } catch {
    // fall through to GCE metadata server
  }

  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(2500) }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.access_token) return data.access_token;
    }
  } catch {
    // not running on GCE/Cloud Run
  }

  return null;
}

async function fetchMonitoringSum(
  token: string,
  metricType: string,
  startIso: string,
  endIso: string,
  extraFilter?: string
): Promise<{ total: number; byLabel: Record<string, number>; error?: string }> {
  const flt = extraFilter
    ? `metric.type="${metricType}" AND ${extraFilter}`
    : `metric.type="${metricType}"`;

  const params = new URLSearchParams({
    filter: flt,
    'interval.startTime': startIso,
    'interval.endTime': endIso,
    'aggregation.alignmentPeriod': '86400s',
    'aggregation.perSeriesAligner': 'ALIGN_SUM',
  });

  try {
    const res = await fetch(
      `https://monitoring.googleapis.com/v3/projects/${PROJECT_ID}/timeSeries?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        total: 0,
        byLabel: {},
        error: data?.error?.message || `HTTP ${res.status}`,
      };
    }

    let total = 0;
    const byLabel: Record<string, number> = {};
    for (const ts of data.timeSeries || []) {
      const label =
        ts?.resource?.labels?.service ||
        ts?.resource?.labels?.bucket_name ||
        ts?.metric?.labels?.method ||
        'total';
      for (const pt of ts.points || []) {
        const raw = pt?.value?.int64Value ?? pt?.value?.doubleValue ?? 0;
        const val = Number(raw) || 0;
        total += val;
        byLabel[label] = (byLabel[label] || 0) + val;
      }
    }
    return { total, byLabel };
  } catch (err: any) {
    return { total: 0, byLabel: {}, error: err?.message || 'Timeout' };
  }
}

async function fetchStorageTotalBytes(
  token: string,
  endIso: string
): Promise<{ appBucketMb: number; sourcesBucketMb: number; error?: string }> {
  const startIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    filter: 'metric.type="storage.googleapis.com/storage/total_bytes"',
    'interval.startTime': startIso,
    'interval.endTime': endIso,
    'aggregation.alignmentPeriod': '86400s',
    'aggregation.perSeriesAligner': 'ALIGN_MEAN',
  });

  try {
    const res = await fetch(
      `https://monitoring.googleapis.com/v3/projects/${PROJECT_ID}/timeSeries?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        appBucketMb: 0,
        sourcesBucketMb: 0,
        error: data?.error?.message || `HTTP ${res.status}`,
      };
    }

    let appBytes = 0;
    let sourceBytes = 0;
    for (const ts of data.timeSeries || []) {
      const bucket = String(ts?.resource?.labels?.bucket_name || '');
      const latestPt = (ts.points || [])[0];
      const bytes = Number(latestPt?.value?.doubleValue ?? latestPt?.value?.int64Value ?? 0) || 0;
      if (bucket.includes('firebasestorage')) {
        appBytes = Math.max(appBytes, bytes);
      } else if (bucket.includes('firebaseapphosting-sources')) {
        sourceBytes = Math.max(sourceBytes, bytes);
      }
    }
    return {
      appBucketMb: Number((appBytes / (1024 * 1024)).toFixed(2)),
      sourcesBucketMb: Number((sourceBytes / (1024 * 1024)).toFixed(2)),
    };
  } catch (err: any) {
    return { appBucketMb: 0, sourcesBucketMb: 0, error: err?.message || 'Timeout' };
  }
}

async function fetchArtifactRegistryMb(
  token: string
): Promise<{ sizeMb: number; error?: string }> {
  try {
    const res = await fetch(
      `https://artifactregistry.googleapis.com/v1/projects/${PROJECT_ID}/locations/${REGION}/repositories/firebaseapphosting-images`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { sizeMb: 0, error: data?.error?.message || `HTTP ${res.status}` };
    }
    const bytes = Number(data?.sizeBytes || 0);
    return { sizeMb: Number((bytes / (1024 * 1024)).toFixed(2)) };
  } catch (err: any) {
    return { sizeMb: 0, error: err?.message || 'Timeout' };
  }
}

async function fetchCloudBuildMtd(
  token: string,
  startOfMonthMs: number
): Promise<{ count: number; minutes: number; error?: string }> {
  try {
    const res = await fetch(
      `https://cloudbuild.googleapis.com/v1/projects/${PROJECT_ID}/locations/${REGION}/builds?pageSize=100`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { count: 0, minutes: 0, error: data?.error?.message || `HTTP ${res.status}` };
    }

    let count = 0;
    let totalSec = 0;
    for (const b of data.builds || []) {
      const createdMs = b?.createTime ? Date.parse(b.createTime) : 0;
      if (!createdMs || createdMs < startOfMonthMs) continue;
      count += 1;
      const startMs = b?.startTime ? Date.parse(b.startTime) : 0;
      const finishMs = b?.finishTime ? Date.parse(b.finishTime) : 0;
      if (startMs && finishMs && finishMs > startMs) {
        totalSec += (finishMs - startMs) / 1000;
      }
    }
    return { count, minutes: Number((totalSec / 60).toFixed(1)) };
  } catch (err: any) {
    return { count: 0, minutes: 0, error: err?.message || 'Timeout' };
  }
}

async function tryFetchBigQueryBilling(
  token: string,
  now: Date
): Promise<{
  connected: boolean;
  datasetId?: string;
  tableId?: string;
  invoiceMonth?: string;
  totalUsd?: number;
  grossUsd?: number;
  creditsUsd?: number;
  byService?: Array<{ service: string; netUsd: number }>;
  setupUrl: string;
}> {
  const setupUrl = `https://console.cloud.google.com/billing/${BILLING_ACCOUNT_ID}/export?project=${PROJECT_ID}`;
  try {
    const dsRes = await fetch(
      `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/datasets`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
    );
    if (!dsRes.ok) return { connected: false, setupUrl };
    const dsData = await dsRes.json().catch(() => ({}));
    const datasets: string[] = (dsData.datasets || [])
      .map((d: any) => d?.datasetReference?.datasetId)
      .filter(Boolean);

    let billingDataset: string | null = null;
    let billingTable: string | null = null;

    for (const dsId of datasets) {
      const tblRes = await fetch(
        `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/datasets/${encodeURIComponent(
          dsId
        )}/tables`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
      );
      if (!tblRes.ok) continue;
      const tblData = await tblRes.json().catch(() => ({}));
      const found = (tblData.tables || []).find((t: any) =>
        String(t?.tableReference?.tableId || '').startsWith('gcp_billing_export_')
      );
      if (found) {
        billingDataset = dsId;
        billingTable = found.tableReference.tableId;
        break;
      }
    }

    if (!billingDataset || !billingTable) {
      return { connected: false, setupUrl };
    }

    const invoiceMonth = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const sql = `
      SELECT
        service.description AS service_name,
        ROUND(SUM(cost), 4) AS gross_cost,
        ROUND(SUM(IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c), 0)), 4) AS credits,
        ROUND(SUM(cost) + SUM(IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) c), 0)), 4) AS net_cost
      FROM \`${PROJECT_ID}.${billingDataset}.${billingTable}\`
      WHERE invoice.month = '${invoiceMonth}'
      GROUP BY service_name
      ORDER BY net_cost DESC
      LIMIT 25
    `;

    const qRes = await fetch(
      `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT_ID}/queries`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: sql, useLegacySql: false, timeoutMs: 8000 }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!qRes.ok) {
      return { connected: true, datasetId: billingDataset, tableId: billingTable, setupUrl };
    }

    const qData = await qRes.json().catch(() => ({}));
    let grossUsd = 0;
    let creditsUsd = 0;
    let totalUsd = 0;
    const byService: Array<{ service: string; netUsd: number }> = [];

    for (const row of qData.rows || []) {
      const cells = row.f || [];
      const service = String(cells[0]?.v || 'Other');
      const gross = Number(cells[1]?.v || 0);
      const credits = Number(cells[2]?.v || 0);
      const net = Number(cells[3]?.v || 0);
      grossUsd += gross;
      creditsUsd += credits;
      totalUsd += net;
      byService.push({ service, netUsd: Number(net.toFixed(4)) });
    }

    return {
      connected: true,
      datasetId: billingDataset,
      tableId: billingTable,
      invoiceMonth,
      grossUsd: Number(grossUsd.toFixed(2)),
      creditsUsd: Number(creditsUsd.toFixed(2)),
      totalUsd: Number(totalUsd.toFixed(2)),
      byService,
      setupUrl,
    };
  } catch {
    return { connected: false, setupUrl };
  }
}

export async function GET(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const daysElapsed = Math.max(
      1,
      (now.getTime() - startOfMonth.getTime()) / (24 * 60 * 60 * 1000)
    );

    const startIso = startOfMonth.toISOString();
    const endIso = now.toISOString();

    const adminDb = getAdminDb();
    const adminAuth = getAdminAuth();

    // Load saved fixed overhead items & active user count
    const [settingsSnap, authList, token] = await Promise.all([
      adminDb.collection('admin_settings').doc('costs').get().catch(() => null),
      adminAuth.listUsers(1000).catch(() => ({ users: [] as any[] })),
      getGcpAccessToken(),
    ]);

    const savedFixed = settingsSnap?.exists && Array.isArray(settingsSnap.data()?.fixedOverhead)
      ? (settingsSnap.data()?.fixedOverhead as FixedOverheadItem[])
      : DEFAULT_FIXED_OVERHEAD;

    const totalUsers = authList.users.length;
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const mau = authList.users.filter((u) => {
      const ms = u.metadata?.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) : 0;
      return ms >= thirtyDaysAgoMs;
    }).length;

    if (!token) {
      return NextResponse.json({
        generatedAt: endIso,
        billingAccountId: BILLING_ACCOUNT_ID,
        projectId: PROJECT_ID,
        period: {
          startIso,
          endIso,
          daysElapsed: Number(daysElapsed.toFixed(1)),
          daysInMonth,
        },
        telemetryAvailable: false,
        telemetryNote:
          'Live GCP telemetry requires Cloud Run ADC or a local service account key with Monitoring Viewer access.',
        summary: {
          estimatedCloudMtdUsd: 0,
          projectedCloudMonthUsd: 0,
          fixedOverheadMonthlyUsd: Number(
            savedFixed
              .filter((f) => f.enabled)
              .reduce((acc, f) => acc + Number(f.monthlyUsd || 0), 0)
              .toFixed(2)
          ),
          totalProjectedMonthUsd: Number(
            savedFixed
              .filter((f) => f.enabled)
              .reduce((acc, f) => acc + Number(f.monthlyUsd || 0), 0)
              .toFixed(2)
          ),
          totalUsers,
          mau,
          costPerActiveUserUsd: 0,
        },
        services: [],
        fixedOverhead: savedFixed,
        bigQueryBilling: {
          connected: false,
          setupUrl: `https://console.cloud.google.com/billing/${BILLING_ACCOUNT_ID}/export?project=${PROJECT_ID}`,
        },
      });
    }

    const [
      runRequests,
      runInstanceSec,
      fsReads,
      fsWrites,
      fsDeletes,
      apiByService,
      storageSizes,
      artifactReg,
      cloudBuild,
      bigQueryBilling,
    ] = await Promise.all([
      fetchMonitoringSum(token, 'run.googleapis.com/request_count', startIso, endIso),
      fetchMonitoringSum(
        token,
        'run.googleapis.com/container/billable_instance_time',
        startIso,
        endIso
      ),
      fetchMonitoringSum(token, 'firestore.googleapis.com/document/read_count', startIso, endIso),
      fetchMonitoringSum(token, 'firestore.googleapis.com/document/write_count', startIso, endIso),
      fetchMonitoringSum(token, 'firestore.googleapis.com/document/delete_count', startIso, endIso),
      fetchMonitoringSum(token, 'serviceruntime.googleapis.com/api/request_count', startIso, endIso),
      fetchStorageTotalBytes(token, endIso),
      fetchArtifactRegistryMb(token),
      fetchCloudBuildMtd(token, startOfMonth.getTime()),
      tryFetchBigQueryBilling(token, now),
    ]);

    // Calculate GCP free-tier headroom & estimated MTD USD after free-tier allowances
    const runReqs = Math.round(runRequests.total);
    const runSec = Math.round(runInstanceSec.total);
    const runCost =
      Math.max(0, runReqs - 2_000_000) * (0.4 / 1_000_000) +
      Math.max(0, runSec - 180_000) * 0.000024 +
      Math.max(0, runSec - 360_000) * 0.0000025;

    const buildMins = cloudBuild.minutes;
    const buildCost = Math.max(0, buildMins - 2_500) * 0.003;

    const arMb = artifactReg.sizeMb;
    const arCost = Math.max(0, (arMb - 500) / 1024) * 0.1;

    const reads = Math.round(fsReads.total);
    const writes = Math.round(fsWrites.total);
    const deletes = Math.round(fsDeletes.total);
    const freeReadsMonth = Math.round(50_000 * daysElapsed);
    const freeWritesMonth = Math.round(20_000 * daysElapsed);
    const freeDeletesMonth = Math.round(20_000 * daysElapsed);
    const firestoreCost =
      Math.max(0, reads - freeReadsMonth) * (0.06 / 100_000) +
      Math.max(0, writes - freeWritesMonth) * (0.18 / 100_000) +
      Math.max(0, deletes - freeDeletesMonth) * (0.02 / 100_000);

    const appStorageMb = storageSizes.appBucketMb;
    const sourceStorageMb = storageSizes.sourcesBucketMb;
    const storageCost =
      Math.max(0, (appStorageMb - 5120) / 1024) * 0.026 +
      (sourceStorageMb / 1024) * 0.02;

    const geminiCalls = Math.round(apiByService.byLabel['generativelanguage.googleapis.com'] || 0);
    // Gemini 2.5 Flash vision/text scan averages ~$0.0006/request
    const geminiCost = geminiCalls * 0.0006;

    const placesCalls = Math.round(apiByService.byLabel['places.googleapis.com'] || 0);
    // Places API Essentials: 10,000 free calls/month, ~$5/1,000 after
    const placesCost = Math.max(0, placesCalls - 10_000) * (5 / 1000);

    const secretAccesses = Math.round(apiByService.byLabel['secretmanager.googleapis.com'] || 0);
    const secretCost = Math.max(0, secretAccesses - 10_000) * (0.03 / 10_000);

    const authCalls = Math.round(apiByService.byLabel['identitytoolkit.googleapis.com'] || 0);
    const fcmCalls = Math.round(apiByService.byLabel['fcm.googleapis.com'] || 0);

    const services = [
      {
        id: 'cloud-run',
        name: 'App Hosting / Cloud Run',
        usageLabel: `${runReqs.toLocaleString()} reqs · ${runSec.toLocaleString()} vCPU-sec`,
        freeTierLabel: '2M reqs · 180k vCPU-sec / mo',
        freeTierPct: Math.min(100, Math.round(Math.max(runReqs / 2_000_000, runSec / 180_000) * 100)),
        estimatedMtdUsd: Number(runCost.toFixed(4)),
        note: 'Scales to 0 when idle (minScale: 0)',
      },
      {
        id: 'cloud-build',
        name: 'Cloud Build (Deploys)',
        usageLabel: `${cloudBuild.count} deploys · ${buildMins} min`,
        freeTierLabel: '2,500 build-min / mo',
        freeTierPct: Math.min(100, Math.round((buildMins / 2_500) * 100)),
        estimatedMtdUsd: Number(buildCost.toFixed(4)),
        note: cloudBuild.error || 'App Hosting regional builds (us-central1)',
      },
      {
        id: 'artifact-registry',
        name: 'Artifact Registry (Server Images)',
        usageLabel: `${arMb.toFixed(1)} MB`,
        freeTierLabel: '500 MB / mo ($0.10/GB after)',
        freeTierPct: Math.min(100, Math.round((arMb / 500) * 100)),
        estimatedMtdUsd: Number(arCost.toFixed(4)),
        note: artifactReg.error || 'Auto-pruned by App Hosting (user photos are never here)',
      },
      {
        id: 'firestore',
        name: 'Cloud Firestore',
        usageLabel: `${reads.toLocaleString()} reads · ${writes.toLocaleString()} writes · ${deletes.toLocaleString()} deletes`,
        freeTierLabel: '50k reads · 20k writes / day',
        freeTierPct: Math.min(
          100,
          Math.round(
            Math.max(reads / Math.max(1, freeReadsMonth), writes / Math.max(1, freeWritesMonth)) *
              100
          )
        ),
        estimatedMtdUsd: Number(firestoreCost.toFixed(4)),
        note: 'All app data, profiles, feeds, messages & games',
      },
      {
        id: 'storage',
        name: 'Firebase Storage (User Media)',
        usageLabel: `${appStorageMb.toFixed(1)} MB app · ${sourceStorageMb.toFixed(1)} MB build zips`,
        freeTierLabel: '5,120 MB (5 GB) free storage',
        freeTierPct: Math.min(100, Math.round((appStorageMb / 5120) * 100)),
        estimatedMtdUsd: Number(storageCost.toFixed(4)),
        note: storageSizes.error || 'Profile photos, albums, wine/food photos',
      },
      {
        id: 'gemini',
        name: 'Google Gemini AI (Scanners)',
        usageLabel: `${geminiCalls.toLocaleString()} API calls`,
        freeTierLabel: 'Pay-as-you-go (~$0.0006/scan)',
        freeTierPct: Math.min(100, Math.round((geminiCalls / 1000) * 100)),
        estimatedMtdUsd: Number(geminiCost.toFixed(4)),
        note: 'Wine labels, cocktail menus, restaurant & Rummy scanners',
      },
      {
        id: 'places',
        name: 'Google Places API',
        usageLabel: `${placesCalls.toLocaleString()} venue lookups`,
        freeTierLabel: '10,000 free calls / mo',
        freeTierPct: Math.min(100, Math.round((placesCalls / 10_000) * 100)),
        estimatedMtdUsd: Number(placesCost.toFixed(4)),
        note: 'Venue check-ins, restaurant lookup & calendar locations',
      },
      {
        id: 'secrets',
        name: 'Secret Manager',
        usageLabel: `3 secrets · ${secretAccesses.toLocaleString()} accesses`,
        freeTierLabel: '6 versions · 10k accesses / mo',
        freeTierPct: Math.min(100, Math.round((secretAccesses / 10_000) * 100)),
        estimatedMtdUsd: Number(secretCost.toFixed(4)),
        note: 'API key storage for App Hosting runtime',
      },
      {
        id: 'auth-fcm',
        name: 'Firebase Auth & Push (FCM)',
        usageLabel: `${authCalls.toLocaleString()} auth calls · ${fcmCalls.toLocaleString()} push calls`,
        freeTierLabel: '50k MAU · FCM unlimited free',
        freeTierPct: Math.min(100, Math.round((mau / 50_000) * 100)),
        estimatedMtdUsd: 0,
        note: 'Email/Google free up to 50k MAU; US SMS OTP free up to 10/day',
      },
    ];

    const estimatedCloudMtdUsd = bigQueryBilling.connected && typeof bigQueryBilling.totalUsd === 'number'
      ? bigQueryBilling.totalUsd
      : Number(services.reduce((acc, s) => acc + s.estimatedMtdUsd, 0).toFixed(2));

    const projectedCloudMonthUsd = Number(
      ((estimatedCloudMtdUsd / daysElapsed) * daysInMonth).toFixed(2)
    );

    const fixedOverheadMonthlyUsd = Number(
      savedFixed
        .filter((f) => f.enabled)
        .reduce((acc, f) => acc + Number(f.monthlyUsd || 0), 0)
        .toFixed(2)
    );

    const totalProjectedMonthUsd = Number(
      (projectedCloudMonthUsd + fixedOverheadMonthlyUsd).toFixed(2)
    );

    const costPerActiveUserUsd =
      mau > 0 ? Number((totalProjectedMonthUsd / mau).toFixed(2)) : totalProjectedMonthUsd;

    return NextResponse.json({
      generatedAt: endIso,
      billingAccountId: BILLING_ACCOUNT_ID,
      projectId: PROJECT_ID,
      period: {
        startIso,
        endIso,
        daysElapsed: Number(daysElapsed.toFixed(1)),
        daysInMonth,
      },
      telemetryAvailable: true,
      summary: {
        estimatedCloudMtdUsd,
        projectedCloudMonthUsd,
        fixedOverheadMonthlyUsd,
        totalProjectedMonthUsd,
        totalUsers,
        mau,
        costPerActiveUserUsd,
        isExactInvoice: Boolean(
          bigQueryBilling.connected && typeof bigQueryBilling.totalUsd === 'number'
        ),
      },
      services,
      fixedOverhead: savedFixed,
      bigQueryBilling,
    });
  } catch (error: any) {
    console.error('[admin/costs] GET error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not load cloud cost metrics.' },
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
    const items = Array.isArray(body?.fixedOverhead) ? body.fixedOverhead : null;
    if (!items) {
      return NextResponse.json({ error: 'fixedOverhead array is required.' }, { status: 400 });
    }

    const sanitized: FixedOverheadItem[] = items
      .slice(0, 20)
      .map((item: any, idx: number) => ({
        id:
          typeof item?.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 60)
            : `item-${idx}`,
        label: String(item?.label || 'Fixed Cost').trim().slice(0, 80),
        monthlyUsd: Math.max(0, Number(Number(item?.monthlyUsd || 0).toFixed(2))),
        enabled: Boolean(item?.enabled),
        note: typeof item?.note === 'string' ? item.note.trim().slice(0, 120) : '',
      }))
      .filter((item: FixedOverheadItem) => item.label.length > 0);

    await getAdminDb()
      .collection('admin_settings')
      .doc('costs')
      .set(
        {
          fixedOverhead: sanitized,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

    return NextResponse.json({ ok: true, fixedOverhead: sanitized });
  } catch (error: any) {
    console.error('[admin/costs] POST error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not save fixed overhead settings.' },
      { status: 500 }
    );
  }
}
