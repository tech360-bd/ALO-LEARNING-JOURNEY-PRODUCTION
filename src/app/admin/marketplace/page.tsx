/**
 * Super Admin — Marketplace & Business Marketplace catalog page.
 *
 * Route: /admin/marketplace
 *
 * Client component that fetches the public catalog API
 * (/api/v1/marketplace/catalog) and renders:
 *  - free-first search bar
 *  - category filter (12 categories)
 *  - free-only toggle (genuinely free, excludes trial + paid)
 *  - free-status filter
 *  - provider cards with honest metadata (free status, OAuth/API/webhook
 *    support, verification posture, official links)
 *  - a "Seed catalog" action (calls PUT /api/v1/admin/marketplace/providers)
 *
 * Auth: the page itself is rendered for any logged-in super admin; the
 * seed action requires super_admin (enforced server-side). Read-only
 * browsing uses the public catalog endpoint.
 */
'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';

interface Provider {
  slug: string;
  name: string;
  summary?: string;
  website: string;
  docsUrl?: string;
  apiUrl?: string;
  category: string;
  categories?: string[];
  subcategories?: string[];
  b2b?: boolean;
  b2c?: boolean;
  freeStatus: string;
  freeFeatures?: string;
  freeApi?: boolean | null;
  oauthSupported?: boolean;
  webhookSupported?: boolean;
  apiKeySupported?: boolean;
  integrationMethod?: string;
  pricingSource?: string;
  lastVerifiedAt?: string;
  verificationStatus?: string;
  isLocalTool?: boolean;
  genuinelyFree?: boolean;
  freeFirstScore?: number;
}

const CATEGORIES: { code: string; label: string }[] = [
  { code: 'seo', label: 'SEO / AEO / GEO' },
  { code: 'lead_gen', label: 'Lead Gen' },
  { code: 'video', label: 'Video' },
  { code: 'social', label: 'Social' },
  { code: 'content', label: 'Content' },
  { code: 'email', label: 'Email' },
  { code: 'crm', label: 'CRM' },
  { code: 'ads', label: 'Ads' },
  { code: 'ecommerce', label: 'E-commerce' },
  { code: 'automation', label: 'Automation / BI' },
  { code: 'support', label: 'Support' },
  { code: 'business', label: 'Business Tools' },
];

const FREE_STATUS_COLORS: Record<string, string> = {
  free: 'bg-green-100 text-green-800',
  open_source: 'bg-green-100 text-green-800',
  free_plan: 'bg-blue-100 text-blue-800',
  free_api: 'bg-blue-100 text-blue-800',
  freemium: 'bg-blue-100 text-blue-800',
  free_trial: 'bg-amber-100 text-amber-800',
  paid: 'bg-gray-200 text-gray-700',
  unverified: 'bg-gray-100 text-gray-500',
};

export default function MarketplaceAdminPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [summary, setSummary] = useState<{ total: number; genuinelyFree: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [freeStatus, setFreeStatus] = useState('');
  const [seedMsg, setSeedMsg] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      if (freeOnly) params.set('freeOnly', 'true');
      if (freeStatus) params.set('freeStatus', freeStatus);
      params.set('limit', '500');
      const res = await fetch(`/api/v1/marketplace/catalog?${params.toString()}`);
      if (!res.ok) throw new Error(`catalog HTTP ${res.status}`);
      const json = await res.json();
      setProviders(json.data || []);
      setSummary(json.summary || null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [q, category, freeOnly, freeStatus]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const seedCatalog = async () => {
    setSeeding(true);
    setSeedMsg(null);
    try {
      const res = await fetch('/api/v1/admin/marketplace/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'seed' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || `HTTP ${res.status}`);
      setSeedMsg(`Seeded: ${json.data.created} created, ${json.data.updated} updated, ${json.data.total} total`);
      fetchCatalog();
    } catch (e) {
      setSeedMsg(`Seed failed: ${(e as Error).message}`);
    } finally {
      setSeeding(false);
    }
  };

  const counts = useMemo(() => {
    const byFs: Record<string, number> = {};
    for (const p of providers) byFs[p.freeStatus] = (byFs[p.freeStatus] || 0) + 1;
    return byFs;
  }, [providers]);

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Marketplace & Business Marketplace</h1>
            <p className="text-sm text-gray-600">
              Free-first directory of {summary?.total ?? '…'} verified providers across 12 categories. Super Admin control center.
            </p>
          </div>
          <Button onClick={seedCatalog} disabled={seeding} variant="default">
            {seeding ? 'Seeding…' : 'Seed 220 providers'}
          </Button>
        </header>

        {seedMsg && (
          <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">{seedMsg}</div>
        )}
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            Catalog load error: {error}. The in-memory seed is shown when the DB is unreachable.
          </div>
        )}

        {/* Summary tiles */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Total providers" value={summary?.total ?? '—'} />
          <Tile label="Genuinely free" value={summary?.genuinelyFree ?? '—'} accent="green" />
          <Tile label="Open source" value={counts.open_source ?? 0} accent="green" />
          <Tile label="Paid only" value={counts.paid ?? 0} />
        </section>

        {/* Filters */}
        <section className="space-y-3 rounded-lg border bg-white p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <Input
              placeholder="Search providers, subcategories…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="md:max-w-md"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border bg-white px-3 py-2 text-sm"
            >
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
            <select
              value={freeStatus}
              onChange={(e) => setFreeStatus(e.target.value)}
              className="rounded-md border bg-white px-3 py-2 text-sm"
            >
              <option value="">All free-status</option>
              <option value="free">Completely free</option>
              <option value="open_source">Open source</option>
              <option value="free_plan">Free plan</option>
              <option value="free_api">Free API</option>
              <option value="freemium">Freemium</option>
              <option value="free_trial">Free trial only</option>
              <option value="paid">Paid only</option>
              <option value="unverified">Unverified</option>
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />
              Free-first only (excludes trial + paid)
            </label>
          </div>
        </section>

        {/* Provider grid */}
        {loading ? (
          <div className="py-12 text-center text-gray-500">Loading catalog…</div>
        ) : providers.length === 0 ? (
          <div className="py-12 text-center text-gray-500">No providers match the current filters.</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {providers.map((p) => (
              <ProviderCard key={p.slug} p={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Tile({ label, value, accent }: { label: string; value: React.ReactNode; accent?: 'green' }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${accent === 'green' ? 'text-green-700' : 'text-gray-900'}`}>
        {value}
      </div>
    </div>
  );
}

function ProviderCard({ p }: { p: Provider }) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-gray-900">{p.name}</h3>
          <div className="text-xs text-gray-500">{p.slug}</div>
        </div>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${FREE_STATUS_COLORS[p.freeStatus] || 'bg-gray-100'}`}>
          {p.freeStatus.replace(/_/g, ' ')}
        </span>
      </div>

      {p.summary && <p className="line-clamp-2 text-sm text-gray-600">{p.summary}</p>}

      <div className="flex flex-wrap gap-1">
        {p.isLocalTool && <Badge variant="outline" className="text-xs">local</Badge>}
        {p.oauthSupported && <Badge variant="outline" className="text-xs">OAuth</Badge>}
        {p.apiKeySupported && <Badge variant="outline" className="text-xs">API key</Badge>}
        {p.webhookSupported && <Badge variant="outline" className="text-xs">webhook</Badge>}
        {p.b2b && <Badge variant="outline" className="text-xs">B2B</Badge>}
        {p.b2c && <Badge variant="outline" className="text-xs">B2C</Badge>}
        {p.verificationStatus && (
          <Badge variant="outline" className="text-xs">
            {p.verificationStatus === 'verified' ? '✓ verified' : p.verificationStatus === 'partially_verified' ? '~ partial' : '? unverified'}
          </Badge>
        )}
      </div>

      {p.freeFeatures && (
        <p className="text-xs text-gray-600">
          <span className="font-medium">Free: </span>{p.freeFeatures}
        </p>
      )}

      <div className="mt-auto flex gap-2 text-xs">
        <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
          Website ↗
        </a>
        {p.docsUrl && (
          <a href={p.docsUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
            Docs ↗
          </a>
        )}
        {p.apiUrl && (
          <a href={p.apiUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
            API ↗
          </a>
        )}
      </div>
    </article>
  );
}
