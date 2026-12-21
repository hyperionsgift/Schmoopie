'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Activity,
  Archive,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Flame,
  Globe,
  Loader2,
  MapPin,
  Monitor,
  ShieldAlert,
  Smartphone,
  Sparkles,
} from 'lucide-react';

export interface AdminAnalyticsPayload {
  activeUsers: {
    totalUsers: number;
    dau: number;
    wau: number;
    mau: number;
    pairedUsers: number;
    soloUsers: number;
  };
  traffic14d: {
    totalViews: number;
    dailyTraffic: Array<{ date: string; fullDate: string; views: number }>;
    topPages: Array<{ path: string; views: number }>;
    topTrafficLocations: Array<{ location: string; count: number }>;
    topVenueCities: Array<{ city: string; count: number }>;
    deviceBreakdown: { desktop: number; mobile: number; android_app: number };
  };
  contentTotals: {
    posts: number;
    albums: number;
    checkins: number;
    restaurants: number;
    wines: number;
    cocktails: number;
    movies: number;
    games: number;
    events: number;
    messages: number;
  };
  datingStats: {
    activeProfiles: number;
    activeMatches: number;
    openReportsCount: number;
    openReports: Array<{
      id: string;
      reporterUid: string;
      targetUid: string;
      reason: string;
      details: string | null;
      createdAt: string | null;
    }>;
  };
  vaultStats: {
    totalLockedVaults: number;
    expiredVaults: number;
  };
  gaMeasurementId: string | null;
}

interface AdminAnalyticsTabProps {
  data: AdminAnalyticsPayload | null;
  isLoading: boolean;
  isPurgingVaults: boolean;
  onPurgeExpiredVaults: () => void;
  onResolveReport: (reportId: string) => void;
}

export function AdminAnalyticsTab({
  data,
  isLoading,
  isPurgingVaults,
  onPurgeExpiredVaults,
  onResolveReport,
}: AdminAnalyticsTabProps) {
  if (isLoading && !data) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="schmoopie-glass rounded-3xl">
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          Analytics data unavailable right now. Click Refresh above to try again.
        </CardContent>
      </Card>
    );
  }

  const totalDevices =
    data.traffic14d.deviceBreakdown.desktop +
    data.traffic14d.deviceBreakdown.mobile +
    data.traffic14d.deviceBreakdown.android_app;

  const pct = (n: number) => (totalDevices > 0 ? Math.round((n / totalDevices) * 100) : 0);

  return (
    <div className="space-y-6">
      {/* KPI Row: DAU / WAU / MAU / 14d Views */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              Active (24h / DAU)
            </p>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {data.activeUsers.dau}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {data.activeUsers.wau} WAU · {data.activeUsers.mau} MAU
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-primary" />
              Pageviews (14d)
            </p>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {data.traffic14d.totalViews}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Consent-granted visits
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
              Find My Schmoopie
            </p>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {data.datingStats.activeProfiles}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {data.datingStats.activeMatches} mutual match
              {data.datingStats.activeMatches === 1 ? '' : 'es'} · {data.activeUsers.soloUsers} solo
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Archive className="h-3.5 w-3.5 text-amber-400" />
              Locked Unpair Vaults
            </p>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {data.vaultStats.totalLockedVaults}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {data.vaultStats.expiredVaults} ready for 90-day purge
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 14-Day Traffic Trend Chart */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="font-headline text-lg flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              14-Day Traffic Trend
            </CardTitle>
            <CardDescription className="text-xs">
              Privacy-safe first-party pageviews (no IP addresses or PII stored)
              {data.gaMeasurementId ? ` · Paired with GA4 (${data.gaMeasurementId})` : ''}
            </CardDescription>
          </div>
          {data.gaMeasurementId && (
            <Button asChild size="sm" variant="outline" className="rounded-full text-xs">
              <a
                href="https://analytics.google.com/analytics/web/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open GA4 Console
                <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
              </a>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.traffic14d.dailyTraffic}
                margin={{ top: 10, right: 12, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="schmoopieTrafficFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    borderColor: 'hsl(var(--border))',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="views"
                  name="Pageviews"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2.5}
                  fill="url(#schmoopieTrafficFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Locations & Top Pages Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader className="pb-3">
            <CardTitle className="font-headline text-base flex items-center gap-2">
              <Globe className="h-4 w-4 text-primary" />
              Traffic Regions &amp; Activity Cities
            </CardTitle>
            <CardDescription className="text-xs">
              Cloud Run geo-headers from live traffic + top cities logged in check-ins &amp; restaurants.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Live Traffic Locations (14d)
              </p>
              {data.traffic14d.topTrafficLocations.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No geo-header visits recorded yet (Cloud Run populates city/region headers on live traffic).
                </p>
              ) : (
                <div className="space-y-1.5">
                  {data.traffic14d.topTrafficLocations.map((row) => (
                    <div
                      key={row.location}
                      className="flex items-center justify-between text-xs rounded-xl bg-background/40 border border-border/50 px-3 py-2"
                    >
                      <span className="truncate font-medium">{row.location}</span>
                      <Badge variant="secondary" className="rounded-full tabular-nums">
                        {row.count}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-border/60">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3 w-3 text-primary" />
                Top Check-In &amp; Dining Cities
              </p>
              {data.traffic14d.topVenueCities.length === 0 ? (
                <p className="text-xs text-muted-foreground">No city check-ins logged yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.traffic14d.topVenueCities.map((c) => (
                    <Badge key={c.city} variant="outline" className="rounded-full text-xs">
                      {c.city} ({c.count})
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader className="pb-3">
            <CardTitle className="font-headline text-base flex items-center gap-2">
              <Monitor className="h-4 w-4 text-primary" />
              Top Pages &amp; Devices
            </CardTitle>
            <CardDescription className="text-xs">
              Where users spend time across Web and the Android app.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl border border-border/60 bg-background/40 p-2.5">
                <Monitor className="h-4 w-4 mx-auto text-primary mb-1" />
                <p className="text-sm font-bold tabular-nums">
                  {pct(data.traffic14d.deviceBreakdown.desktop)}%
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Desktop ({data.traffic14d.deviceBreakdown.desktop})
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-background/40 p-2.5">
                <Smartphone className="h-4 w-4 mx-auto text-emerald-400 mb-1" />
                <p className="text-sm font-bold tabular-nums">
                  {pct(data.traffic14d.deviceBreakdown.mobile)}%
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Mobile Web ({data.traffic14d.deviceBreakdown.mobile})
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-background/40 p-2.5">
                <Smartphone className="h-4 w-4 mx-auto text-amber-400 mb-1" />
                <p className="text-sm font-bold tabular-nums">
                  {pct(data.traffic14d.deviceBreakdown.android_app)}%
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Android APK ({data.traffic14d.deviceBreakdown.android_app})
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Most Visited Routes (14d)
              </p>
              {data.traffic14d.topPages.length === 0 ? (
                <p className="text-xs text-muted-foreground">No traffic recorded yet.</p>
              ) : (
                data.traffic14d.topPages.map((p) => (
                  <div
                    key={p.path}
                    className="flex items-center justify-between text-xs rounded-xl bg-background/40 border border-border/50 px-3 py-1.5"
                  >
                    <span className="font-mono text-[11px] truncate">{p.path}</span>
                    <Badge variant="secondary" className="rounded-full tabular-nums">
                      {p.views}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Content Totals + Vault Maintenance + Safety Reports */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader className="pb-3">
            <CardTitle className="font-headline text-base">Platform Content Totals</CardTitle>
            <CardDescription className="text-xs">
              Live document counts across Schmoopie collections.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {(
                [
                  ['Posts', data.contentTotals.posts],
                  ['Check-Ins', data.contentTotals.checkins],
                  ['Albums', data.contentTotals.albums],
                  ['Restaurants', data.contentTotals.restaurants],
                  ['Wines', data.contentTotals.wines],
                  ['Cocktails', data.contentTotals.cocktails],
                  ['Movies', data.contentTotals.movies],
                  ['Games', data.contentTotals.games],
                  ['Calendar', data.contentTotals.events],
                  ['Messages', data.contentTotals.messages],
                ] as const
              ).map(([label, count]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-border/60 bg-background/40 py-2.5 px-2"
                >
                  <p className="text-base font-bold tabular-nums">{count}</p>
                  <p className="text-[10px] text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5">
              <div>
                <p className="text-xs font-semibold">90-Day Unpair Vault Maintenance</p>
                <p className="text-[11px] text-muted-foreground">
                  {data.vaultStats.totalLockedVaults} locked vault(s) ·{' '}
                  {data.vaultStats.expiredVaults} past 90-day expiry
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="rounded-full text-xs"
                onClick={onPurgeExpiredVaults}
                disabled={isPurgingVaults}
              >
                {isPurgingVaults ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <Flame className="h-3.5 w-3.5 mr-1.5 text-amber-500" />
                )}
                Purge Expired Vaults
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader className="pb-3">
            <CardTitle className="font-headline text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-destructive" />
              Find My Schmoopie Safety Reports ({data.datingStats.openReportsCount})
            </CardTitle>
            <CardDescription className="text-xs">
              Blocked &amp; reported members from Date Mode appear here for review.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.datingStats.openReports.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                <p className="text-xs font-semibold">All clear — no open safety reports!</p>
              </div>
            ) : (
              data.datingStats.openReports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-destructive/25 bg-destructive/5 p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="destructive" className="rounded-full text-[10px]">
                      {rep.reason}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 rounded-full text-[11px]"
                      onClick={() => onResolveReport(rep.id)}
                    >
                      Mark Resolved
                    </Button>
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Target UID: {rep.targetUid} · Reporter: {rep.reporterUid}
                  </p>
                  {rep.details && <p className="text-xs text-foreground/90">{rep.details}</p>}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
