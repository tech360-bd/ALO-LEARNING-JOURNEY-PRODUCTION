'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Filter,
  Plug,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ExternalLink,
  Settings2,
  Zap,
  Eye,
  EyeOff,
  TestTube2,
  Globe,
  Bot,
  Database,
  Shield,
  Mail,
  CreditCard,
  BarChart3,
  MessageSquare,
  Radio,
  type LucideIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppStore } from '@/stores/app-store';
import { toast } from 'sonner';

// ==================== TYPES ====================

interface Credential {
  key: string;
  label: string;
  isSecret: boolean;
}

interface ToolConnection {
  id: string;
  status: string;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  totalCalls: number;
  errorCount: number;
}

interface Tool {
  id: string;
  toolNumber: number;
  name: string;
  url: string;
  authType: string;
  requiredCredentials: Credential[];
  connectionType: string;
  category: string;
  subcategory: string | null;
  capabilities: string;
  automationLevel: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  connection: ToolConnection | null;
}

interface ToolsResponse {
  tools: Tool[];
  total: number;
  connected: number;
  disconnected: number;
  categoryBreakdown: Record<string, { total: number; connected: number }>;
  automationBreakdown: Record<string, number>;
}

// ==================== CATEGORY CONFIG ====================

const CATEGORY_CONFIG: Record<string, { label: string; icon: LucideIcon; color: string; gradient: string }> = {
  google: { label: 'Google', icon: Globe, color: '#4285F4', gradient: 'from-blue-500 to-blue-600' },
  meta: { label: 'Meta', icon: MessageSquare, color: '#1877F2', gradient: 'from-blue-600 to-blue-700' },
  tiktok: { label: 'TikTok', icon: Radio, color: '#000000', gradient: 'from-gray-700 to-gray-900' },
  linkedin: { label: 'LinkedIn', icon: Globe, color: '#0A66C2', gradient: 'from-sky-600 to-sky-700' },
  reddit: { label: 'Reddit', icon: MessageSquare, color: '#FF4500', gradient: 'from-orange-500 to-red-600' },
  telegram: { label: 'Telegram', icon: MessageSquare, color: '#0088CC', gradient: 'from-sky-500 to-sky-600' },
  discord: { label: 'Discord', icon: MessageSquare, color: '#5865F2', gradient: 'from-violet-500 to-violet-600' },
  twitter: { label: 'X / Twitter', icon: Globe, color: '#000000', gradient: 'from-gray-800 to-gray-900' },
  pinterest: { label: 'Pinterest', icon: Radio, color: '#E60023', gradient: 'from-red-600 to-red-700' },
  content: { label: 'Content Platforms', icon: Globe, color: '#6366F1', gradient: 'from-indigo-500 to-indigo-600' },
  bd_platform: { label: 'BD Platforms', icon: Globe, color: '#EC4899', gradient: 'from-pink-500 to-pink-600' },
  scholarship: { label: 'Scholarships', icon: Zap, color: '#F59E0B', gradient: 'from-amber-500 to-amber-600' },
  university: { label: 'University Networks', icon: Globe, color: '#8B5CF6', gradient: 'from-violet-500 to-violet-600' },
  google_workspace: { label: 'Google Workspace', icon: Globe, color: '#34A853', gradient: 'from-green-500 to-emerald-600' },
  microsoft: { label: 'Microsoft', icon: Globe, color: '#0078D4', gradient: 'from-blue-600 to-blue-700' },
  communication: { label: 'Communication', icon: MessageSquare, color: '#006BFF', gradient: 'from-blue-500 to-blue-600' },
  crm: { label: 'CRM', icon: Database, color: '#FF7A59', gradient: 'from-orange-500 to-orange-600' },
  email: { label: 'Email / SMS', icon: Mail, color: '#1A82E2', gradient: 'from-sky-500 to-sky-600' },
  ai_provider: { label: 'AI Providers', icon: Bot, color: '#10A37F', gradient: 'from-emerald-500 to-teal-600' },
  payment: { label: 'Payments', icon: CreditCard, color: '#635BFF', gradient: 'from-violet-500 to-violet-600' },
  tracking: { label: 'Tracking', icon: Eye, color: '#F97316', gradient: 'from-orange-500 to-orange-600' },
  security: { label: 'Security', icon: Shield, color: '#F48120', gradient: 'from-orange-500 to-amber-600' },
  notification: { label: 'Notifications', icon: Radio, color: '#EE4B2B', gradient: 'from-red-500 to-red-600' },
  infrastructure: { label: 'Infrastructure', icon: Database, color: '#336791', gradient: 'from-slate-500 to-slate-600' },
  devops: { label: 'DevOps', icon: Settings2, color: '#FF4A00', gradient: 'from-orange-500 to-red-600' },
  alo_internal: { label: 'ALO Internal', icon: Zap, color: '#F97316', gradient: 'from-orange-400 to-orange-600' },
};

const AUTH_LABELS: Record<string, string> = {
  oauth2: 'OAuth 2.0',
  api_key: 'API Key',
  bot_token: 'Bot Token',
  partner: 'Partner',
  none: 'No Auth',
  internal: 'Internal',
};

const AUTO_LABELS: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  AUTO: { label: 'Auto', variant: 'default' },
  LIMITED: { label: 'Limited', variant: 'secondary' },
  MANUAL: { label: 'Manual', variant: 'outline' },
  CHECK: { label: 'Check', variant: 'secondary' },
  PARTNER: { label: 'Partner', variant: 'outline' },
  'AUTO/LIMITED': { label: 'Auto/Ltd', variant: 'default' },
  'MANUAL/AUTO CONTENT': { label: 'Semi-Auto', variant: 'secondary' },
};

// ==================== STAT CARD ====================

function StatCard({ label, value, accent }: { label: string; value: number | string; accent?: string }) {
  return (
    <Card className="bg-card/50 border-border/50">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground mb-1">{label}</p>
        <p className={`text-2xl font-bold ${accent || ''}`}>{value}</p>
      </CardContent>
    </Card>
  );
}

// ==================== CATEGORY ROW ====================

function CategoryRow({
  category,
  total,
  connected,
  isSelected,
  onClick,
}: {
  category: string;
  total: number;
  connected: number;
  isSelected: boolean;
  onClick: () => void;
}) {
  const cfg = CATEGORY_CONFIG[category] || { label: category, icon: Plug, color: '#666', gradient: 'from-gray-500 to-gray-600' };
  const Icon = cfg.icon;
  const pct = total > 0 ? Math.round((connected / total) * 100) : 0;

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-200 group
        ${isSelected ? 'bg-primary/10 border border-primary/30' : 'hover:bg-accent/50 border border-transparent'}`}
    >
      <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${cfg.gradient} flex items-center justify-center shrink-0`}>
        <Icon className="w-4 h-4 text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium truncate">{cfg.label}</p>
          <span className="text-xs text-muted-foreground ml-2 shrink-0">
            {connected}/{total}
          </span>
        </div>
        <div className="mt-1 h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-primary to-chart-2 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </button>
  );
}

// ==================== TOOL CARD ====================

type ToolCardProps = {
  tool: Tool;
  onConnect: (t: Tool) => void;
  onTest: (t: Tool) => void;
  onDisconnect: (t: Tool) => void;
  testing: boolean;
};

function ToolCard({ tool, onConnect, onTest, onDisconnect, testing }: ToolCardProps) {
  // `active` is only ever set by a successful provider probe. Anything the user
  // merely typed stays `credentials_submitted` and is shown as such.
  const isConnected = tool.connection?.status === 'active';
  const isSubmitted = tool.connection?.status === 'credentials_submitted';
  const hasError = tool.connection?.status === 'error';
  const catCfg = CATEGORY_CONFIG[tool.category] || { label: tool.category, color: '#666' };
  const autoCfg = AUTO_LABELS[tool.automationLevel] || { label: tool.automationLevel, variant: 'outline' as const };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
    >
      <Card className={`group hover:shadow-md transition-all duration-200 ${isConnected ? 'border-primary/30 bg-primary/[0.03]' : 'border-border/50 bg-card/50'}`}>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            {/* Icon */}
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white font-bold text-sm"
              style={{ backgroundColor: tool.color || catCfg.color || '#666' }}
            >
              {tool.name.charAt(0)}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold truncate">{tool.name}</h3>
                <span className="text-[10px] text-muted-foreground font-mono">#{String(tool.toolNumber).padStart(3, '0')}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{tool.capabilities}</p>
              <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                <Badge variant={autoCfg.variant} className="text-[9px] px-1.5 py-0 h-4">
                  {autoCfg.label}
                </Badge>
                <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4">
                  {AUTH_LABELS[tool.authType] || tool.authType}
                </Badge>
                {isConnected && (
                  <Badge variant="default" className="text-[9px] px-1.5 py-0 h-4 bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                    <CheckCircle2 className="w-2.5 h-2.5 mr-0.5" /> Connected
                  </Badge>
                )}
                {isSubmitted && (
                  <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 border-amber-500/40 text-amber-600">
                    <Shield className="w-2.5 h-2.5 mr-0.5" /> Credentials saved · unverified
                  </Badge>
                )}
                {hasError && (
                  <Badge variant="destructive" className="text-[9px] px-1.5 py-0 h-4">
                    <XCircle className="w-2.5 h-2.5 mr-0.5" /> Test failed
                  </Badge>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 shrink-0">
              {isConnected ? (
                <div className="flex flex-col items-end gap-1">
                  {tool.connection!.totalCalls > 0 && (
                    <span className="text-[10px] text-muted-foreground">{tool.connection!.totalCalls.toLocaleString()} calls</span>
                  )}
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                      <a href={tool.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title="Re-test the provider connection"
                      disabled={testing}
                      onClick={() => onTest(tool)}
                    >
                      {testing ? (
                        <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <TestTube2 className="w-3.5 h-3.5" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive"
                      title="Remove the stored connection"
                      onClick={() => onDisconnect(tool)}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => (isSubmitted ? onTest(tool) : onConnect(tool))}
                  disabled={testing}
                >
                  <Plug className="w-3 h-3 mr-1" />
                  {isSubmitted ? 'Test' : 'Connect'}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ==================== CONNECT DIALOG ====================

function ConnectDialog({
  tool,
  open,
  onClose,
  onConnect,
}: {
  tool: Tool | null;
  open: boolean;
  onClose: () => void;
  onConnect: (toolId: string, credentials: Record<string, string>) => void;
}) {
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const handleConnect = async () => {
    if (!tool) return;
    setLoading(true);
    try {
      onConnect(tool.id, creds);
    } finally {
      setLoading(false);
    }
  };

  const toggleSecret = (key: string) => {
    setShowSecrets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!tool) return null;
  const catCfg = CATEGORY_CONFIG[tool.category] || { label: tool.category, color: '#666' };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold"
              style={{ backgroundColor: tool.color || catCfg.color || '#666' }}
            >
              {tool.name.charAt(0)}
            </div>
            <div>
              <p>{tool.name}</p>
              <p className="text-xs text-muted-foreground font-normal">#{String(tool.toolNumber).padStart(3, '0')} &middot; {catCfg.label}</p>
            </div>
          </DialogTitle>
          <DialogDescription>{tool.description || tool.capabilities}</DialogDescription>
        </DialogHeader>

        <Separator />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Credentials</p>
            <Badge variant="outline" className="text-[10px]">
              {AUTH_LABELS[tool.authType] || tool.authType}
            </Badge>
          </div>

          {tool.requiredCredentials.map((cred) => (
            <div key={cred.key} className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                {cred.label}
                {cred.isSecret && <span className="text-destructive ml-1">*</span>}
              </Label>
              <div className="relative">
                <Input
                  type={cred.isSecret && !showSecrets[cred.key] ? 'password' : 'text'}
                  placeholder={`Enter ${cred.label.toLowerCase()}`}
                  value={creds[cred.key] || ''}
                  onChange={(e) => setCreds((prev) => ({ ...prev, [cred.key]: e.target.value }))}
                  className="pr-10 font-mono text-xs"
                />
                {cred.isSecret && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                    onClick={() => toggleSecret(cred.key)}
                  >
                    {showSecrets[cred.key] ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <Button variant="ghost" asChild>
            <a href={tool.url} target="_blank" rel="noopener noreferrer" className="text-xs">
              <ExternalLink className="w-3.5 h-3.5 mr-1" />
              Get credentials
            </a>
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleConnect} disabled={loading}>
              {loading ? (
                <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Plug className="w-3.5 h-3.5 mr-1" />
                  Connect
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ==================== MAIN VIEW ====================

export function IntegrationsView() {
  const { user } = useAppStore();
  const [data, setData] = useState<ToolsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [connectTool, setConnectTool] = useState<Tool | null>(null);
  const [showCategories, setShowCategories] = useState(true);

  const fetchTools = useCallback(async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (selectedCategory) params.set('category', selectedCategory);
      const res = await fetch(`/api/tools?${params}`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error('Could not load integrations', {
          description: json?.error || `HTTP ${res.status}`,
        });
        return;
      }
      if (json.tools) setData(json);
    } catch (error) {
      toast.error('Could not load integrations', {
        description: error instanceof Error ? error.message : 'Network error',
      });
    } finally {
      setLoading(false);
    }
  }, [user?.token, search, selectedCategory]);

  React.useEffect(() => {
    fetchTools();
  }, [fetchTools]);

  const filteredTools = useMemo(() => {
    if (!data?.tools) return [];
    let tools = data.tools;
    if (search) {
      const q = search.toLowerCase();
      tools = tools.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.capabilities.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          String(t.toolNumber).includes(q)
      );
    }
    if (selectedCategory) {
      tools = tools.filter((t) => t.category === selectedCategory);
    }
    return tools;
  }, [data?.tools, search, selectedCategory]);

  const [testingToolId, setTestingToolId] = useState<string | null>(null);

  const handleConnect = async (toolId: string, credentials: Record<string, string>) => {
    if (!user?.token) {
      toast.error('Your session expired. Please log in again.');
      return;
    }
    try {
      const res = await fetch('/api/tools', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ toolId, credentials }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error('Credentials were not saved', { description: json?.error || `HTTP ${res.status}` });
        return;
      }
      setConnectTool(null);
      toast.success('Credentials stored', {
        description: 'Unverified until a provider test succeeds.',
      });
      void fetchTools();
    } catch (error) {
      toast.error('Credentials were not saved', {
        description: error instanceof Error ? error.message : 'Network error',
      });
    }
  };

  const handleTest = async (tool: Tool) => {
    if (!user?.token) {
      toast.error('Your session expired. Please log in again.');
      return;
    }
    setTestingToolId(tool.id);
    try {
      const res = await fetch(`/api/tools/${tool.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'test' }),
      });
      const json = await res.json().catch(() => ({}));
      if (json?.verified) {
        toast.success(`${tool.name} verified by the provider`);
      } else {
        toast.error(`${tool.name} is still unverified`, {
          description: json?.detail || json?.error || `HTTP ${res.status}`,
        });
      }
      void fetchTools();
    } catch (error) {
      toast.error('Connection test failed', {
        description: error instanceof Error ? error.message : 'Network error',
      });
    } finally {
      setTestingToolId(null);
    }
  };

  const handleDisconnect = async (tool: Tool) => {
    if (!user?.token) {
      toast.error('Your session expired. Please log in again.');
      return;
    }
    try {
      const res = await fetch(`/api/tools/${tool.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error('Disconnect failed', { description: json?.error || `HTTP ${res.status}` });
        return;
      }
      toast.success(`${tool.name} disconnected`);
      void fetchTools();
    } catch (error) {
      toast.error('Disconnect failed', {
        description: error instanceof Error ? error.message : 'Network error',
      });
    }
  };

  const sortedCategories = useMemo(() => {
    if (!data?.categoryBreakdown) return [];
    return Object.entries(data.categoryBreakdown).sort((a, b) => b[1].total - a[1].total);
  }, [data?.categoryBreakdown]);

  return (
    <div className="space-y-4">
      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Total Integrations" value={data?.total ?? '-'} />
        <StatCard label="Connected" value={data?.connected ?? '-'} accent="text-emerald-500" />
        <StatCard label="Disconnected" value={data?.disconnected ?? '-'} />
        <StatCard label="Categories" value={sortedCategories.length || '-'} />
      </div>

      {/* Search + Filter Bar */}
      <Card className="bg-card/50 border-border/50">
        <CardContent className="p-3">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search integrations by name, category, or capability..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <Button
              variant={selectedCategory ? 'default' : 'outline'}
              size="sm"
              className="shrink-0 h-9"
              onClick={() => setSelectedCategory(null)}
            >
              <Filter className="w-3.5 h-3.5 mr-1" />
              {selectedCategory ? 'Clear' : 'Filter'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="md:hidden h-9"
              onClick={() => setShowCategories(!showCategories)}
            >
              {showCategories ? 'Hide' : 'Show'} Categories
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-4">
        {/* Category Sidebar */}
        <div className={`w-56 shrink-0 space-y-1 ${showCategories ? 'block' : 'hidden md:block'}`}>
          <div className="sticky top-16">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60 px-3 mb-2">
              Categories ({sortedCategories.length})
            </p>
            <ScrollArea className="max-h-[calc(100vh-280px)]">
              <div className="space-y-0.5">
                <button
                  onClick={() => setSelectedCategory(null)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm transition-all
                    ${!selectedCategory ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'}`}
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-chart-2 flex items-center justify-center">
                    <Plug className="w-4 h-4 text-white" />
                  </div>
                  All Tools
                  <span className="ml-auto text-xs">{data?.total ?? 0}</span>
                </button>
                {sortedCategories.map(([cat, info]) => (
                  <CategoryRow
                    key={cat}
                    category={cat}
                    total={info.total}
                    connected={info.connected}
                    isSelected={selectedCategory === cat}
                    onClick={() => setSelectedCategory(selectedCategory === cat ? null : cat)}
                  />
                ))}
              </div>
            </ScrollArea>
          </div>
        </div>

        {/* Tool Grid */}
        <div className="flex-1 min-w-0">
          {loading && !data ? (
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <Card key={i} className="border-border/50">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <Skeleton className="w-10 h-10 rounded-xl" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-60" />
                      </div>
                      <Skeleton className="h-7 w-20" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm text-muted-foreground">
                  Showing <span className="font-semibold text-foreground">{filteredTools.length}</span> of {data?.total} tools
                </p>
                {selectedCategory && (
                  <Badge variant="secondary" className="text-xs">
                    {CATEGORY_CONFIG[selectedCategory]?.label || selectedCategory}
                    <XCircle className="w-3 h-3 ml-1 cursor-pointer" onClick={() => setSelectedCategory(null)} />
                  </Badge>
                )}
              </div>
              <div className="space-y-2 max-h-[calc(100vh-320px)] overflow-y-auto pr-1">
                <AnimatePresence mode="popLayout">
                  {filteredTools.map((tool) => (
                    <ToolCard
                      key={tool.id}
                      tool={tool}
                      onConnect={setConnectTool}
                      onTest={handleTest}
                      onDisconnect={handleDisconnect}
                      testing={testingToolId === tool.id}
                    />
                  ))}
                </AnimatePresence>
                {filteredTools.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Search className="w-10 h-10 text-muted-foreground/30 mb-3" />
                    <p className="text-sm text-muted-foreground">No tools match your search</p>
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setSearch(''); setSelectedCategory(null); }}>
                      Clear filters
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Connect Dialog */}
      <ConnectDialog
        tool={connectTool}
        open={!!connectTool}
        onClose={() => setConnectTool(null)}
        onConnect={handleConnect}
      />
    </div>
  );
}