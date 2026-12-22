'use client';

import { useEffect, useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  CheckCircle2,
  Cloud,
  Database,
  DollarSign,
  ExternalLink,
  Loader2,
  Plus,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AdminCostServiceItem {
  id: string;
  name: string;
  usageLabel: string;
  freeTierLabel: string;
  freeTierPct: number;
  estimatedMtdUsd: number;
  note?: string;
}

export interface FixedOverheadItem {
  id: string;
  label: string;
  monthlyUsd: number;
  enabled: boolean;
  note?: string;
}

export interface AdminCostsPayload {
  generatedAt: string;
  billingAccountId: string;
  projectId: string;
  period: {
    startIso: string;
    endIso: string;
    daysElapsed: number;
    daysInMonth: number;
  };
  telemetryAvailable: boolean;
  telemetryNote?: string;
  summary: {
    estimatedCloudMtdUsd: number;
    projectedCloudMonthUsd: number;
    fixedOverheadMonthlyUsd: number;
    totalProjectedMonthUsd: number;
    totalUsers: number;
    mau: number;
    costPerActiveUserUsd: number;
    isExactInvoice?: boolean;
  };
  services: AdminCostServiceItem[];
  fixedOverhead: FixedOverheadItem[];
  bigQueryBilling: {
    connected: boolean;
    datasetId?: string;
    tableId?: string;
    invoiceMonth?: string;
    totalUsd?: number;
    grossUsd?: number;
    creditsUsd?: number;
    byService?: Array<{ service: string; netUsd: number }>;
    setupUrl: string;
  };
}

interface AdminCostsTabProps {
  data: AdminCostsPayload | null;
  isLoading: boolean;
  isSavingOverhead: boolean;
  onSaveFixedOverhead: (items: FixedOverheadItem[]) => Promise<void>;
}

function fmtUsd(amount: number) {
  if (amount > 0 && amount < 0.01) return '< $0.01';
  return `$${amount.toFixed(2)}`;
}

export function AdminCostsTab({
  data,
  isLoading,
  isSavingOverhead,
  onSaveFixedOverhead,
}: AdminCostsTabProps) {
  const [overheadDraft, setOverheadDraft] = useState<FixedOverheadItem[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data?.fixedOverhead) {
      setOverheadDraft(data.fixedOverhead);
      setDirty(false);
    }
  }, [data?.fixedOverhead]);

  if (isLoading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">
          Querying live Google Cloud usage &amp; free-tier headroom...
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="schmoopie-glass rounded-3xl">
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          Could not load cost telemetry yet. Click Refresh above to retry.
        </CardContent>
      </Card>
    );
  }

  const activeDraftFixedTotal = overheadDraft
    .filter((i) => i.enabled)
    .reduce((acc, i) => acc + (Number(i.monthlyUsd) || 0), 0);

  const handleToggleItem = (id: string, checked: boolean) => {
    setOverheadDraft((prev) =>
      prev.map((item) => (item.id === id ? { ...item, enabled: checked } : item))
    );
    setDirty(true);
  };

  const handleAmountChange = (id: string, val: string) => {
    const parsed = parseFloat(val);
    setOverheadDraft((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, monthlyUsd: Number.isNaN(parsed) ? 0 : Math.max(0, parsed) } : item
      )
    );
    setDirty(true);
  };

  const handleDeleteItem = (id: string) => {
    setOverheadDraft((prev) => prev.filter((item) => item.id !== id));
    setDirty(true);
  };

  const handleAddItem = () => {
    const label = newLabel.trim();
    const monthlyUsd = parseFloat(newAmount);
    if (!label || Number.isNaN(monthlyUsd) || monthlyUsd < 0) return;
    setOverheadDraft((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label,
        monthlyUsd: Number(monthlyUsd.toFixed(2)),
        enabled: true,
        note: 'Custom monthly item',
      },
    ]);
    setNewLabel('');
    setNewAmount('');
    setDirty(true);
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {data.summary.isExactInvoice ? 'GCP Billed (MTD)' : 'Est. Cloud Cost (MTD)'}
              </p>
              <Cloud className="h-4 w-4 text-primary" />
            </div>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1 text-emerald-500">
              {fmtUsd(data.summary.estimatedCloudMtdUsd)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Day {Math.round(data.period.daysElapsed)} of {data.period.daysInMonth} this month
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Projected Cloud / Mo</p>
              <TrendingUp className="h-4 w-4 text-primary" />
            </div>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {fmtUsd(data.summary.projectedCloudMonthUsd)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Variable GCP + Firebase burn
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Fixed Overhead / Mo</p>
              <DollarSign className="h-4 w-4 text-amber-500" />
            </div>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1">
              {fmtUsd(activeDraftFixedTotal)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Domains &amp; annual dev fees
            </p>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl border-primary/25">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">Total Burn / Mo</p>
              <Badge variant="secondary" className="rounded-full text-[10px] px-2">
                {data.summary.mau} MAU
              </Badge>
            </div>
            <p className="font-headline text-2xl font-bold tabular-nums mt-1 text-primary">
              {fmtUsd(data.summary.projectedCloudMonthUsd + activeDraftFixedTotal)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              ~{fmtUsd(
                data.summary.mau > 0
                  ? (data.summary.projectedCloudMonthUsd + activeDraftFixedTotal) / data.summary.mau
                  : data.summary.projectedCloudMonthUsd + activeDraftFixedTotal
              )}{' '}
              per active user
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live GCP Services & Free-Tier Headroom */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="font-headline text-xl flex items-center gap-2">
              <Cloud className="h-5 w-5 text-primary" />
              Live Cloud Usage &amp; Free-Tier Headroom
            </CardTitle>
            <CardDescription>
              Real-time month-to-date metrics for <code>{data.projectId}</code> (billing account{' '}
              <code>{data.billingAccountId}</code>).
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="rounded-full shrink-0">
            <a
              href={`https://console.cloud.google.com/billing/${data.billingAccountId}/reports?project=${data.projectId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open GCP Billing
              <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
            </a>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {!data.telemetryAvailable && data.telemetryNote && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              {data.telemetryNote}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {data.services.map((svc) => {
              const barColor =
                svc.freeTierPct >= 90
                  ? 'bg-destructive'
                  : svc.freeTierPct >= 70
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
              return (
                <div
                  key={svc.id}
                  className="rounded-2xl border border-border/70 bg-background/40 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{svc.name}</p>
                      <p className="text-xs text-foreground/85 mt-0.5">{svc.usageLabel}</p>
                    </div>
                    <Badge
                      variant={svc.estimatedMtdUsd > 0 ? 'secondary' : 'outline'}
                      className={cn(
                        'rounded-full text-xs tabular-nums shrink-0',
                        svc.estimatedMtdUsd === 0 && 'text-emerald-500 border-emerald-500/30'
                      )}
                    >
                      {fmtUsd(svc.estimatedMtdUsd)}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn('h-full rounded-full transition-all', barColor)}
                        style={{ width: `${Math.max(2, svc.freeTierPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground gap-2">
                      <span>Free tier: {svc.freeTierLabel}</span>
                      <span className="tabular-nums font-medium">{svc.freeTierPct}%</span>
                    </div>
                  </div>

                  {svc.note && (
                    <p className="text-[11px] text-muted-foreground/85">{svc.note}</p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Editable Fixed Overhead */}
        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader>
            <CardTitle className="font-headline text-lg flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-primary" />
              Fixed Monthly Overhead
            </CardTitle>
            <CardDescription>
              Toggle or customize non-GCP recurring costs (domains, Apple Developer, Workspace) to track total app burn.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {overheadDraft.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2.5 rounded-2xl border border-border/70 bg-background/40 p-3"
              >
                <Switch
                  checked={item.enabled}
                  onCheckedChange={(checked) => handleToggleItem(item.id, checked)}
                />
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-medium truncate', !item.enabled && 'opacity-60')}>
                    {item.label}
                  </p>
                  {item.note && (
                    <p className="text-[11px] text-muted-foreground truncate">{item.note}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-muted-foreground">$</span>
                  <Input
                    type="number"
                    step="0.25"
                    min="0"
                    value={item.monthlyUsd}
                    onChange={(e) => handleAmountChange(item.id, e.target.value)}
                    className="h-8 w-20 text-right tabular-nums text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeleteItem(item.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}

            <div className="flex items-center gap-2 pt-2 border-t border-border/60">
              <Input
                placeholder="Add item (e.g. SendGrid, Domain)"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="h-9 text-xs"
              />
              <Input
                type="number"
                step="0.25"
                min="0"
                placeholder="$/mo"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="h-9 w-24 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 rounded-xl shrink-0"
                onClick={handleAddItem}
                disabled={!newLabel.trim() || !newAmount}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            {dirty && (
              <Button
                type="button"
                size="sm"
                className="schmoopie-cta w-full rounded-full"
                onClick={() => onSaveFixedOverhead(overheadDraft)}
                disabled={isSavingOverhead}
              >
                {isSavingOverhead ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Save className="h-4 w-4 mr-1.5" />
                )}
                Save Overhead Settings
              </Button>
            )}
          </CardContent>
        </Card>

        {/* BigQuery Exact Invoice Status */}
        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader>
            <CardTitle className="font-headline text-lg flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              Exact GCP Invoice Sync (BigQuery)
            </CardTitle>
            <CardDescription>
              Google Cloud&apos;s official penny-accurate billing feed (free under 10 GB / 1 TB queries per month).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.bigQueryBilling.connected ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Badge className="rounded-full bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Connected ({data.bigQueryBilling.datasetId})
                  </Badge>
                  {data.bigQueryBilling.invoiceMonth && (
                    <span className="text-xs text-muted-foreground">
                      Invoice {data.bigQueryBilling.invoiceMonth}
                    </span>
                  )}
                </div>

                {data.bigQueryBilling.byService && data.bigQueryBilling.byService.length > 0 ? (
                  <div className="space-y-1.5">
                    {data.bigQueryBilling.byService.map((row) => (
                      <div
                        key={row.service}
                        className="flex items-center justify-between text-xs rounded-xl border border-border/60 bg-background/40 px-3 py-2"
                      >
                        <span className="truncate">{row.service}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {fmtUsd(row.netUsd)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Export table detected—waiting for Google Cloud&apos;s first billing rows for this month.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <Badge variant="outline" className="rounded-full text-xs">
                  Using Live Cloud Monitoring Estimator
                </Badge>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Right now costs are estimated live from Google Cloud Monitoring metrics against GCP&apos;s published free tiers. If you ever want exact penny-for-penny invoice totals &amp; credits automatically synced here, enable <strong>Standard Usage Cost</strong> export into any BigQuery dataset in <code>{data.projectId}</code>—this panel will detect it automatically.
                </p>
                <Button asChild variant="outline" size="sm" className="rounded-full">
                  <a
                    href={data.bigQueryBilling.setupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Enable BigQuery Billing Export
                    <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
                  </a>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
