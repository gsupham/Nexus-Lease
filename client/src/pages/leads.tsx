import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { MessageSquare, Phone, Globe, Facebook, Building, Users, TrendingUp, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { SOURCE_LABELS, STATE_LABELS, STATE_COLORS, DISPOSITION_LABELS, DISPOSITION_COLORS, DISPOSITIONS } from "@/lib/constants";
import type { LeadConversation } from "@shared/schema";

interface LeadStats {
  bySource: Record<string, number>;
  byState: Record<string, number>;
  total: number;
}

const SOURCE_ICONS: Record<string, React.ReactNode> = {
  SMS: <MessageSquare className="h-4 w-4" />,
  PHONE: <Phone className="h-4 w-4" />,
  APARTMENTS_COM: <Globe className="h-4 w-4" />,
  FACEBOOK: <Facebook className="h-4 w-4" />,
  ZILLOW: <Building className="h-4 w-4" />,
  WALK_IN: <Users className="h-4 w-4" />,
  OTHER: <MessageSquare className="h-4 w-4" />,
};

export default function LeadsPage() {
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [stateFilter, setStateFilter] = useState<string>("all");
  const [dispositionFilter, setDispositionFilter] = useState<string>("all");

  const { data: stats, isLoading: statsLoading } = useQuery<LeadStats>({
    queryKey: ["leads-stats"],
    queryFn: async () => {
      const res = await fetch("/api/leads/stats");
      if (!res.ok) throw new Error("Failed to fetch stats");
      return res.json();
    },
  });

  const { data: leads, isLoading: leadsLoading } = useQuery<LeadConversation[]>({
    queryKey: ["leads", sourceFilter, stateFilter, dispositionFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (sourceFilter !== "all") params.set("source", sourceFilter);
      if (stateFilter !== "all") params.set("state", stateFilter);
      if (dispositionFilter !== "all") params.set("disposition", dispositionFilter);
      const res = await fetch(`/api/leads?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch leads");
      return res.json();
    },
  });

  const activeLeads = stats ? (stats.byState["INQUIRY"] || 0) + (stats.byState["QUALIFYING"] || 0) + (stats.byState["OFFERING"] || 0) + (stats.byState["SOFT_LOCKED"] || 0) + (stats.byState["CONFIRMING"] || 0) : 0;
  const confirmedLeads = stats?.byState["SYNCED"] || 0;

  if (statsLoading || leadsLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2 flex items-center gap-2">
          <MessageSquare className="h-8 w-8 text-primary" />
          Leads Dashboard
        </h1>
        <p className="text-muted-foreground">Track and manage inbound leads from all sources.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <Card className="border-primary/20" data-testid="stat-total">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Users className="h-4 w-4" />
              Total Leads
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-primary" data-testid="value-total-leads">{stats?.total || 0}</div>
          </CardContent>
        </Card>

        <Card className="border-blue-500/20" data-testid="stat-active">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Active
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-blue-400" data-testid="value-active-leads">{activeLeads}</div>
          </CardContent>
        </Card>

        <Card className="border-green-500/20" data-testid="stat-confirmed">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Confirmed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-green-400" data-testid="value-confirmed-leads">{confirmedLeads}</div>
          </CardContent>
        </Card>

        <Card className="border-yellow-500/20" data-testid="stat-sources">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Globe className="h-4 w-4" />
              Sources
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-yellow-400" data-testid="value-sources-count">{Object.keys(stats?.bySource || {}).length}</div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Source:</span>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger className="w-[160px]" data-testid="filter-source">
              <SelectValue placeholder="All Sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Sources</SelectItem>
              {Object.entries(SOURCE_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  <span className="flex items-center gap-2">
                    {SOURCE_ICONS[key]}
                    {label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Status:</span>
          <Select value={stateFilter} onValueChange={setStateFilter}>
            <SelectTrigger className="w-[160px]" data-testid="filter-state">
              <SelectValue placeholder="All States" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All States</SelectItem>
              {Object.entries(STATE_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Outcome:</span>
          <Select value={dispositionFilter} onValueChange={setDispositionFilter}>
            <SelectTrigger className="w-[160px]" data-testid="filter-disposition">
              <SelectValue placeholder="All Outcomes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Outcomes</SelectItem>
              {DISPOSITIONS.map((key) => (
                <SelectItem key={key} value={key}>{DISPOSITION_LABELS[key]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Leads ({leads?.length || 0})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Name</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Contact</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Source</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Status</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Outcome</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Last Message</th>
                  <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">Updated</th>
                </tr>
              </thead>
              <tbody>
                {leads?.map((lead) => (
                  <Link key={lead.id} href={`/leads/${lead.id}`}>
                    <tr 
                      className="border-b border-border/50 hover:bg-muted/30 transition-colors cursor-pointer"
                      data-testid={`row-lead-${lead.id}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-primary hover:underline" data-testid={`text-name-${lead.id}`}>{lead.prospectName || "Unknown"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm">
                          {lead.prospectPhone && <div className="text-muted-foreground" data-testid={`text-phone-${lead.id}`}>{lead.prospectPhone}</div>}
                          {lead.prospectEmail && <div className="text-muted-foreground text-xs truncate max-w-[200px]" data-testid={`text-email-${lead.id}`}>{lead.prospectEmail}</div>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2" data-testid={`text-source-${lead.id}`}>
                          {SOURCE_ICONS[lead.source]}
                          <span className="text-sm">{SOURCE_LABELS[lead.source] || lead.source}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="outline" className={STATE_COLORS[lead.currentState] || ""} data-testid={`badge-status-${lead.id}`}>
                          {STATE_LABELS[lead.currentState] || lead.currentState}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        {lead.disposition ? (
                          <Badge variant="outline" className={DISPOSITION_COLORS[lead.disposition] || ""} data-testid={`badge-disposition-${lead.id}`}>
                            {DISPOSITION_LABELS[lead.disposition] || lead.disposition}
                          </Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground" data-testid={`text-disposition-${lead.id}`}>Open</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm text-muted-foreground truncate max-w-[250px]" data-testid={`text-message-${lead.id}`}>
                          {lead.lastMessage || "-"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm text-muted-foreground" data-testid={`text-updated-${lead.id}`}>
                          {formatDistanceToNow(new Date(lead.updatedAt), { addSuffix: true })}
                        </div>
                      </td>
                    </tr>
                  </Link>
                ))}
                {(!leads || leads.length === 0) && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      No leads found. Try adjusting your filters or wait for inbound leads.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
