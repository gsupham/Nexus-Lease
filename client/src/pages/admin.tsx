import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useEffect } from "react";
import { Activity, Database, CheckCircle, AlertTriangle, XCircle, Clock, TrendingUp, Users, Lock, Calendar, Palette, ExternalLink, Bot, Search, Info, CalendarCheck, BookOpen, Settings, Globe, Save, Building2, Mail, Phone, RotateCcw, MessageSquare, ChevronDown, ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

interface HealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  uptime: number;
  checks: {
    database: { status: string; latencyMs?: number; error?: string };
    pmsQueue: { status: string; size: number; oldestItemAge?: number };
  };
}

interface SystemMetrics {
  softLocks: {
    activeLocks: number;
    expiredLocksLast24h: number;
    totalLocksLast24h: number;
    conversionRate: number;
  };
  bookings: {
    totalLeads: number;
    leadsByState: Record<string, number>;
    conversionFunnel: {
      inquiry: number;
      offering: number;
      softLocked: number;
      confirming: number;
      synced: number;
    };
    overallConversionRate: number;
  };
  actions: {
    totalActionsLast24h: number;
    actionsByType: Record<string, number>;
    deniedActionsLast24h: number;
    topActors: { actorId: string; actorType: string; count: number }[];
  };
  slots: {
    available: number;
    booked: number;
    pmsBlocked: number;
    softLocked: number;
  };
}

interface ActionLog {
  id: string;
  action: string;
  actorType: string;
  actorId: string;
  conversationId: string | null;
  targetType: string | null;
  targetId: string | null;
  previousState: string | null;
  newState: string | null;
  permitted: string;
  reason: string | null;
  metadata: unknown;
  createdAt: string;
}

interface AIToolConfig {
  taskName: string;
  displayName: string;
  description: string;
  category: string;
  enabled: boolean;
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  search: <Search className="h-4 w-4" />,
  info: <Info className="h-4 w-4" />,
  scheduling: <CalendarCheck className="h-4 w-4" />,
  management: <BookOpen className="h-4 w-4" />,
};

interface TenantSettingsData {
  tenantName: string;
  fromEmail: string;
  replyToEmail: string;
  websiteUrl: string;
  timezone: string;
  softLockDurationMinutes: number;
  tourReminderHours: number;
  tourLeadTimeHours: number;
  leasingOfficePhone: string;
  leasingOfficeEmail: string;
  aiGreetingMessage: string;
  aiSystemPrompt: string;
  aiToolDescriptions: Record<string, string>;
  aiToolDisabledMessages: Record<string, string>;
}

interface AIDefaults {
  defaultSystemPrompt: string;
  defaultToolDescriptions: Record<string, string>;
  defaultDisabledMessages: Record<string, string>;
  toolToTaskMap: Record<string, string>;
}

const TIMEZONE_OPTIONS = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Anchorage",
  "Pacific/Honolulu",
];

interface QueueStatus {
  size: number;
  items: {
    id: string;
    prospectId: string;
    unitId: string;
    attempts: number;
    maxAttempts: number;
    createdAt: string;
    lastAttemptAt: string | null;
  }[];
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case "healthy":
      return <CheckCircle className="h-5 w-5 text-green-500" />;
    case "degraded":
      return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
    case "unhealthy":
      return <XCircle className="h-5 w-5 text-red-500" />;
    default:
      return <Clock className="h-5 w-5 text-gray-400" />;
  }
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

const TEMPLATE_OPTIONS = [
  { value: "modern", label: "Modern", description: "Bold gradients, card-based layout, vibrant colors" },
  { value: "classic", label: "Classic", description: "Elegant serif typography, sophisticated stone tones" },
  { value: "minimal", label: "Minimal", description: "Clean lines, sparse layout, typographic focus" },
];

export default function AdminPage() {
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [settingsForm, setSettingsForm] = useState<TenantSettingsData | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();

  const { data: settingsData } = useQuery<TenantSettingsData>({
    queryKey: ["admin-settings"],
    queryFn: async () => {
      const res = await fetch("/api/admin/settings");
      if (!res.ok) throw new Error("Failed to fetch settings");
      const data = await res.json();
      const d = data.data || data;
      return {
        ...d,
        aiSystemPrompt: d.aiSystemPrompt || "",
        aiToolDescriptions: d.aiToolDescriptions || {},
        aiToolDisabledMessages: d.aiToolDisabledMessages || {},
      };
    },
  });

  const { data: aiDefaults } = useQuery<AIDefaults>({
    queryKey: ["ai-defaults"],
    queryFn: async () => {
      const res = await fetch("/api/admin/ai-defaults");
      if (!res.ok) throw new Error("Failed to fetch AI defaults");
      const data = await res.json();
      return data.data || data;
    },
  });

  useEffect(() => {
    if (settingsData && !settingsForm) {
      setSettingsForm(settingsData);
    }
  }, [settingsData, settingsForm]);

  const updateField = (field: keyof TenantSettingsData, value: string | number | Record<string, string>) => {
    if (!settingsForm) return;
    setSettingsForm({ ...settingsForm, [field]: value });
    setSettingsDirty(true);
  };

  const updateToolDescription = (toolName: string, value: string) => {
    if (!settingsForm) return;
    const updated = { ...settingsForm.aiToolDescriptions, [toolName]: value };
    if (!value) delete updated[toolName];
    setSettingsForm({ ...settingsForm, aiToolDescriptions: updated });
    setSettingsDirty(true);
  };

  const updateToolDisabledMessage = (taskName: string, value: string) => {
    if (!settingsForm) return;
    const updated = { ...settingsForm.aiToolDisabledMessages, [taskName]: value };
    if (!value) delete updated[taskName];
    setSettingsForm({ ...settingsForm, aiToolDisabledMessages: updated });
    setSettingsDirty(true);
  };

  const settingsMutation = useMutation({
    mutationFn: async (settings: TenantSettingsData) => {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error("Failed to update settings");
      return res.json();
    },
    onSuccess: (data) => {
      const updated = data.data || data;
      setSettingsForm(updated);
      setSettingsDirty(false);
      queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      toast.success("Settings saved");
    },
    onError: () => {
      toast.error("Failed to save settings");
    },
  });

  const { data: templateData } = useQuery<{ template: string }>({
    queryKey: ["tenant-template"],
    queryFn: async () => {
      const res = await fetch("/api/tenant/template");
      if (!res.ok) return { template: "modern" };
      const data = await res.json();
      return data.data || data;
    },
  });

  const templateMutation = useMutation({
    mutationFn: async (template: string) => {
      const res = await fetch("/api/tenant/template", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template }),
      });
      if (!res.ok) throw new Error("Failed to update template");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-template"] });
      queryClient.invalidateQueries({ queryKey: ["public-site-config"] });
      toast.success("Public site template updated");
    },
    onError: () => {
      toast.error("Failed to update template");
    },
  });

  const { data: health, isLoading: healthLoading } = useQuery<HealthStatus>({
    queryKey: ["health"],
    queryFn: async () => {
      const res = await fetch("/api/health");
      return res.json();
    },
    refetchInterval: 10000,
  });

  const { data: metrics, isLoading: metricsLoading } = useQuery<SystemMetrics>({
    queryKey: ["metrics"],
    queryFn: async () => {
      const res = await fetch("/api/metrics");
      if (!res.ok) throw new Error("Failed to fetch metrics");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: queue } = useQuery<QueueStatus>({
    queryKey: ["adminQueue"],
    queryFn: async () => {
      const res = await fetch("/api/admin/queue");
      if (!res.ok) throw new Error("Failed to fetch queue");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const { data: aiTools } = useQuery<AIToolConfig[]>({
    queryKey: ["ai-tools"],
    queryFn: async () => {
      const res = await fetch("/api/admin/ai-tools");
      if (!res.ok) throw new Error("Failed to fetch AI tools");
      const data = await res.json();
      return data.data || data;
    },
  });

  const aiToolMutation = useMutation({
    mutationFn: async ({ taskName, enabled }: { taskName: string; enabled: boolean }) => {
      const res = await fetch(`/api/admin/ai-tools/${taskName}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error("Failed to update AI tool");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-tools"] });
      toast.success("AI capability updated");
    },
    onError: () => {
      toast.error("Failed to update AI capability");
    },
  });

  const { data: logs } = useQuery<ActionLog[]>({
    queryKey: ["adminLogs", actionFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (actionFilter !== "all") params.append("action", actionFilter);
      const res = await fetch(`/api/admin/logs?${params}`);
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    refetchInterval: 10000,
  });

  const actionTypes = logs
    ? Array.from(new Set(logs.map(l => l.action))).sort()
    : [];

  return (
    <div className="space-y-6" data-testid="admin-page">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">System Monitoring</h1>
        {health && (
          <Badge
            variant={health.status === "healthy" ? "default" : health.status === "degraded" ? "secondary" : "destructive"}
            className="text-sm"
            data-testid="status-badge"
          >
            <StatusIcon status={health.status} />
            <span className="ml-1 capitalize">{health.status}</span>
          </Badge>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card data-testid="card-uptime">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Uptime</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-uptime">
              {healthLoading ? "..." : health ? formatUptime(health.uptime) : "N/A"}
            </div>
            <p className="text-xs text-muted-foreground">
              Server running time
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-database">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Database</CardTitle>
            <Database className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <StatusIcon status={health?.checks.database.status || "unknown"} />
              <span className="text-2xl font-bold" data-testid="text-db-latency">
                {health?.checks.database.latencyMs || 0}ms
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Query latency
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-queue">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">PMS Queue</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <StatusIcon status={health?.checks.pmsQueue.status || "unknown"} />
              <span className="text-2xl font-bold" data-testid="text-queue-size">
                {queue?.size || 0}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Pending sync items
            </p>
          </CardContent>
        </Card>

        <Card data-testid="card-actions">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Actions (24h)</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="text-actions-count">
              {metricsLoading ? "..." : metrics?.actions.totalActionsLast24h || 0}
            </div>
            <p className="text-xs text-muted-foreground">
              {metrics?.actions.deniedActionsLast24h || 0} denied
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="general" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="general" className="flex items-center gap-2" data-testid="tab-general">
            <Building2 className="h-4 w-4" />
            General
          </TabsTrigger>
          <TabsTrigger value="admin" className="flex items-center gap-2" data-testid="tab-admin">
            <Settings className="h-4 w-4" />
            Admin
          </TabsTrigger>
          <TabsTrigger value="ai-agent" className="flex items-center gap-2" data-testid="tab-ai-agent">
            <Bot className="h-4 w-4" />
            AI Agent
          </TabsTrigger>
          <TabsTrigger value="public-website" className="flex items-center gap-2" data-testid="tab-public-website">
            <Globe className="h-4 w-4" />
            Public Website
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          {settingsForm ? (
            <>
              <Card data-testid="card-settings-identity">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="h-5 w-5" />
                    Organization
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="tenantName">Company Name</label>
                      <input
                        id="tenantName"
                        type="text"
                        value={settingsForm.tenantName}
                        onChange={e => updateField("tenantName", e.target.value)}
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-tenant-name"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="websiteUrl">Website URL</label>
                      <input
                        id="websiteUrl"
                        type="url"
                        value={settingsForm.websiteUrl}
                        onChange={e => updateField("websiteUrl", e.target.value)}
                        placeholder="https://yourproperty.com"
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-website-url"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="timezone">Timezone</label>
                      <select
                        id="timezone"
                        value={settingsForm.timezone}
                        onChange={e => updateField("timezone", e.target.value)}
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="select-timezone"
                      >
                        {TIMEZONE_OPTIONS.map(tz => (
                          <option key={tz} value={tz}>{tz.replace("_", " ").replace("America/", "")}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-settings-email">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Mail className="h-5 w-5" />
                    Email Configuration
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="fromEmail">From Email Address</label>
                      <input
                        id="fromEmail"
                        type="email"
                        value={settingsForm.fromEmail}
                        onChange={e => updateField("fromEmail", e.target.value)}
                        placeholder="leasing@yourcompany.com"
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-from-email"
                      />
                      <p className="text-xs text-muted-foreground mt-1">Used as the sender address for booking confirmations and notifications</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="replyToEmail">Reply-To Email</label>
                      <input
                        id="replyToEmail"
                        type="email"
                        value={settingsForm.replyToEmail}
                        onChange={e => updateField("replyToEmail", e.target.value)}
                        placeholder="leasing@yourcompany.com"
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-reply-to-email"
                      />
                      <p className="text-xs text-muted-foreground mt-1">Where prospect replies are directed</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-settings-scheduling">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Scheduling & Tours
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="softLockDurationMinutes">Soft Lock Duration (minutes)</label>
                      <input
                        id="softLockDurationMinutes"
                        type="number"
                        min={1}
                        max={60}
                        value={settingsForm.softLockDurationMinutes}
                        onChange={e => updateField("softLockDurationMinutes", parseInt(e.target.value) || 10)}
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-soft-lock-duration"
                      />
                      <p className="text-xs text-muted-foreground mt-1">How long a time slot is held during booking</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="tourReminderHours">Tour Reminder (hours before)</label>
                      <input
                        id="tourReminderHours"
                        type="number"
                        min={0}
                        max={72}
                        value={settingsForm.tourReminderHours}
                        onChange={e => updateField("tourReminderHours", parseInt(e.target.value) || 24)}
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-tour-reminder-hours"
                      />
                      <p className="text-xs text-muted-foreground mt-1">When to send tour reminders (0 = disabled)</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="tourLeadTimeHours">Booking Lead Time (hours)</label>
                      <input
                        id="tourLeadTimeHours"
                        type="number"
                        min={0}
                        max={48}
                        value={settingsForm.tourLeadTimeHours}
                        onChange={e => updateField("tourLeadTimeHours", parseInt(e.target.value) || 2)}
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-tour-lead-time"
                      />
                      <p className="text-xs text-muted-foreground mt-1">Minimum notice required before booking</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-settings-contact">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Phone className="h-5 w-5" />
                    Leasing Office Contact
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-4">Displayed to prospects when the AI can't assist and needs to refer them to your team</p>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="leasingOfficePhone">Phone Number</label>
                      <input
                        id="leasingOfficePhone"
                        type="tel"
                        value={settingsForm.leasingOfficePhone}
                        onChange={e => updateField("leasingOfficePhone", e.target.value)}
                        placeholder="(555) 123-4567"
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-leasing-phone"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground" htmlFor="leasingOfficeEmail">Email Address</label>
                      <input
                        id="leasingOfficeEmail"
                        type="email"
                        value={settingsForm.leasingOfficeEmail}
                        onChange={e => updateField("leasingOfficeEmail", e.target.value)}
                        placeholder="leasing@yourcompany.com"
                        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        data-testid="input-leasing-email"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button
                  onClick={() => settingsForm && settingsMutation.mutate(settingsForm)}
                  disabled={!settingsDirty || settingsMutation.isPending}
                  data-testid="button-save-settings"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {settingsMutation.isPending ? "Saving..." : "Save Settings"}
                </Button>
              </div>
            </>
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                Loading settings...
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="admin" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Card data-testid="card-softlocks">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-5 w-5" />
                  Soft Lock Metrics
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Active Locks</p>
                    <p className="text-2xl font-bold" data-testid="text-active-locks">
                      {metrics?.softLocks.activeLocks || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total (24h)</p>
                    <p className="text-2xl font-bold" data-testid="text-total-locks">
                      {metrics?.softLocks.totalLocksLast24h || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Expired (24h)</p>
                    <p className="text-2xl font-bold text-orange-500" data-testid="text-expired-locks">
                      {metrics?.softLocks.expiredLocksLast24h || 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Conversion Rate</p>
                    <p className="text-2xl font-bold text-green-500" data-testid="text-lock-conversion">
                      {metrics?.softLocks.conversionRate || 0}%
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-funnel">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Booking Funnel
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[
                    { label: "Inquiry", value: metrics?.bookings.conversionFunnel.inquiry || 0, color: "bg-blue-500" },
                    { label: "Offering", value: metrics?.bookings.conversionFunnel.offering || 0, color: "bg-indigo-500" },
                    { label: "Soft Locked", value: metrics?.bookings.conversionFunnel.softLocked || 0, color: "bg-purple-500" },
                    { label: "Confirming", value: metrics?.bookings.conversionFunnel.confirming || 0, color: "bg-orange-500" },
                    { label: "Synced", value: metrics?.bookings.conversionFunnel.synced || 0, color: "bg-green-500" },
                  ].map(stage => (
                    <div key={stage.label} className="flex items-center gap-3">
                      <div className={`w-3 h-3 rounded-full ${stage.color}`} />
                      <span className="text-sm flex-1">{stage.label}</span>
                      <span className="font-bold" data-testid={`text-funnel-${stage.label.toLowerCase().replace(" ", "-")}`}>
                        {stage.value}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 border-t">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Overall Conversion</span>
                      <span className="font-bold text-green-500" data-testid="text-overall-conversion">
                        {metrics?.bookings.overallConversionRate || 0}%
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card data-testid="card-slots">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Availability Slots
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-4 text-center">
                <div>
                  <p className="text-3xl font-bold text-green-500" data-testid="text-slots-available">
                    {metrics?.slots.available || 0}
                  </p>
                  <p className="text-sm text-muted-foreground">Available</p>
                </div>
                <div>
                  <p className="text-3xl font-bold text-purple-500" data-testid="text-slots-softlocked">
                    {metrics?.slots.softLocked || 0}
                  </p>
                  <p className="text-sm text-muted-foreground">Soft Locked</p>
                </div>
                <div>
                  <p className="text-3xl font-bold text-blue-500" data-testid="text-slots-booked">
                    {metrics?.slots.booked || 0}
                  </p>
                  <p className="text-sm text-muted-foreground">Booked</p>
                </div>
                <div>
                  <p className="text-3xl font-bold text-gray-500" data-testid="text-slots-blocked">
                    {metrics?.slots.pmsBlocked || 0}
                  </p>
                  <p className="text-sm text-muted-foreground">PMS Blocked</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card data-testid="card-logs">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Recent Action Logs</CardTitle>
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger className="w-48" data-testid="select-action-filter">
                  <SelectValue placeholder="Filter by action" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Actions</SelectItem>
                  {actionTypes.map(action => (
                    <SelectItem key={action} value={action}>{action}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {logs?.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">No action logs found</p>
                )}
                {logs?.slice(0, 50).map(log => (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                    data-testid={`log-item-${log.id}`}
                  >
                    <Badge variant={log.permitted === "true" ? "default" : "destructive"} className="mt-0.5">
                      {log.permitted === "true" ? "OK" : "DENIED"}
                    </Badge>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{log.action}</span>
                        {log.previousState && log.newState && (
                          <span className="text-xs text-muted-foreground">
                            {log.previousState} → {log.newState}
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {log.actorType}:{log.actorId.slice(0, 8)}...
                        {log.targetType && ` → ${log.targetType}:${log.targetId?.slice(0, 8)}...`}
                      </div>
                      {log.reason && (
                        <p className="text-xs text-muted-foreground mt-1">{log.reason}</p>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDistanceToNow(new Date(log.createdAt), { addSuffix: true })}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {queue && queue.items.length > 0 && (
            <Card data-testid="card-queue-items">
              <CardHeader>
                <CardTitle>Write-Back Queue Items</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {queue.items.map(item => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-3 rounded-lg border"
                      data-testid={`queue-item-${item.id}`}
                    >
                      <div>
                        <p className="font-medium">Booking {item.id.slice(0, 8)}...</p>
                        <p className="text-sm text-muted-foreground">
                          Prospect: {item.prospectId.slice(0, 12)}... | Unit: {item.unitId.slice(0, 8)}...
                        </p>
                      </div>
                      <div className="text-right">
                        <Badge variant={item.attempts >= item.maxAttempts ? "destructive" : "secondary"}>
                          {item.attempts}/{item.maxAttempts} attempts
                        </Badge>
                        <p className="text-xs text-muted-foreground mt-1">
                          {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="ai-agent" className="space-y-6">
          {settingsForm ? (
            <>
              <Card data-testid="card-ai-system-prompt">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Bot className="h-5 w-5" />
                    System Prompt
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-3">
                    This is the instruction manual your AI reads before every conversation. It defines who the AI is, how it should behave, what rules to follow, and the booking flow. Edit this to change the AI's personality, add property-specific knowledge, or adjust conversation rules.
                  </p>
                  <textarea
                    value={settingsForm.aiSystemPrompt}
                    onChange={e => updateField("aiSystemPrompt", e.target.value)}
                    placeholder={aiDefaults?.defaultSystemPrompt || "Loading default prompt..."}
                    rows={16}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono resize-y"
                    data-testid="input-ai-system-prompt"
                  />
                  <div className="flex items-center justify-between mt-2">
                    <p className="text-xs text-muted-foreground">
                      Leave empty to use the built-in default prompt. Your edits completely replace the default.
                    </p>
                    {settingsForm.aiSystemPrompt && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateField("aiSystemPrompt", "")}
                        className="text-xs"
                        data-testid="button-reset-system-prompt"
                      >
                        <RotateCcw className="h-3 w-3 mr-1" />
                        Reset to Default
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card data-testid="card-ai-greeting">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MessageSquare className="h-5 w-5" />
                    Chat Greeting
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-3">
                    The first message prospects see when they open the chat widget.
                  </p>
                  <textarea
                    value={settingsForm.aiGreetingMessage}
                    onChange={e => updateField("aiGreetingMessage", e.target.value)}
                    placeholder="Hi! I'm your AI leasing assistant. I can help you find apartments and schedule tours. What are you looking for?"
                    rows={3}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
                    data-testid="input-ai-greeting-message"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Leave empty for the default greeting.</p>
                </CardContent>
              </Card>

              <Card data-testid="card-ai-capabilities">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Settings className="h-5 w-5" />
                    AI Tool Configuration
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground mb-4">
                    Each tool is an action the AI can take during a conversation. You can turn tools on/off, edit the description that tells the AI when to use each tool, and customize what the AI says when a tool is turned off.
                  </p>
                  <div className="space-y-3">
                    {aiTools?.map(tool => {
                      const toolName = Object.entries(aiDefaults?.toolToTaskMap || {}).find(([, v]) => v === tool.taskName)?.[0] || "";
                      const isExpanded = expandedTools.has(tool.taskName);
                      const toggleExpand = () => {
                        const next = new Set(expandedTools);
                        if (isExpanded) next.delete(tool.taskName);
                        else next.add(tool.taskName);
                        setExpandedTools(next);
                      };
                      return (
                        <div
                          key={tool.taskName}
                          className="rounded-lg border bg-card overflow-hidden"
                          data-testid={`ai-tool-row-${tool.taskName}`}
                        >
                          <div className="flex items-center justify-between p-3">
                            <button
                              onClick={toggleExpand}
                              className="flex items-center gap-3 flex-1 text-left"
                              data-testid={`expand-ai-tool-${tool.taskName}`}
                            >
                              {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                              <div className="text-muted-foreground">
                                {CATEGORY_ICONS[tool.category] || <Bot className="h-4 w-4" />}
                              </div>
                              <div>
                                <div className="font-medium text-sm">{tool.displayName}</div>
                                <div className="text-xs text-muted-foreground">{tool.description}</div>
                              </div>
                            </button>
                            <button
                              onClick={() => aiToolMutation.mutate({ taskName: tool.taskName, enabled: !tool.enabled })}
                              disabled={aiToolMutation.isPending}
                              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${
                                tool.enabled ? "bg-primary" : "bg-gray-300"
                              }`}
                              data-testid={`toggle-ai-tool-${tool.taskName}`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                  tool.enabled ? "translate-x-6" : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-0 space-y-3 border-t bg-muted/30">
                              <div className="pt-3">
                                <label className="text-xs font-medium text-muted-foreground">Tool Description (tells the AI when to use this tool)</label>
                                <textarea
                                  value={settingsForm.aiToolDescriptions[toolName] || ""}
                                  onChange={e => updateToolDescription(toolName, e.target.value)}
                                  placeholder={aiDefaults?.defaultToolDescriptions[toolName] || ""}
                                  rows={3}
                                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y"
                                  data-testid={`input-tool-desc-${tool.taskName}`}
                                />
                                <p className="text-xs text-muted-foreground mt-1">Leave empty to use the built-in default. This text is sent to the AI so it knows when to trigger this action.</p>
                              </div>
                              <div>
                                <label className="text-xs font-medium text-muted-foreground">Disabled Message (what the AI says when this tool is turned off)</label>
                                <textarea
                                  value={settingsForm.aiToolDisabledMessages[tool.taskName] || ""}
                                  onChange={e => updateToolDisabledMessage(tool.taskName, e.target.value)}
                                  placeholder={aiDefaults?.defaultDisabledMessages[tool.taskName] || ""}
                                  rows={2}
                                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-xs resize-y"
                                  data-testid={`input-tool-disabled-${tool.taskName}`}
                                />
                                <p className="text-xs text-muted-foreground mt-1">Leave empty to use the built-in default.</p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!aiTools && (
                      <p className="text-center text-muted-foreground py-4 text-sm">Loading AI capabilities...</p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button
                  onClick={() => settingsForm && settingsMutation.mutate(settingsForm)}
                  disabled={!settingsDirty || settingsMutation.isPending}
                  data-testid="button-save-ai-settings"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {settingsMutation.isPending ? "Saving..." : "Save AI Settings"}
                </Button>
              </div>
            </>
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                Loading AI configuration...
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="public-website" className="space-y-6">
          <Card data-testid="card-template-picker">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Public Site Template</CardTitle>
              <Palette className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="grid grid-cols-3 gap-3 flex-1">
                  {TEMPLATE_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => templateMutation.mutate(opt.value)}
                      disabled={templateMutation.isPending}
                      className={`p-3 rounded-lg border-2 text-left transition-all ${
                        templateData?.template === opt.value
                          ? "border-primary bg-primary/5"
                          : "border-muted hover:border-primary/50"
                      }`}
                      data-testid={`button-template-${opt.value}`}
                    >
                      <div className="font-medium text-sm">{opt.label}</div>
                      <div className="text-xs text-muted-foreground mt-1">{opt.description}</div>
                    </button>
                  ))}
                </div>
                <div className="flex items-center">
                  <a href="/p" target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" size="sm" data-testid="button-preview-public-site">
                      <ExternalLink className="h-4 w-4 mr-1" />
                      Preview
                    </Button>
                  </a>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
