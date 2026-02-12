import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, User, Mail, Phone, MessageSquare, Building, Calendar, Clock, CheckCircle } from "lucide-react";
import { formatInTimezone, formatDateTimeInTimezone } from "@/lib/timezone";
import { toast } from "sonner";
import { SOURCE_COLORS, STATE_COLORS, DISPOSITION_LABELS, DISPOSITION_COLORS, DISPOSITIONS } from "@/lib/constants";

interface Lead {
  id: string;
  prospectId: string;
  prospectName: string | null;
  prospectPhone: string | null;
  prospectEmail: string | null;
  source: string;
  lastMessage: string | null;
  currentState: string;
  disposition: string | null;
  lastSlotOfferedId: string | null;
  pmsSyncStatus: string;
  activeUnitId: string | null;
  assignedAgentId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Message {
  id: string;
  conversationId: string;
  direction: "INBOUND" | "OUTBOUND";
  senderType: "PROSPECT" | "AI" | "AGENT";
  content: string;
  createdAt: string;
}

interface Unit {
  id: string;
  unitNumber: string;
  propertyId: string;
  status: string;
  floorPlan: string | null;
  currentRent: number | null;
}

interface Agent {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface Property {
  id: string;
  name: string;
  timezone: string;
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const updateDispositionMutation = useMutation({
    mutationFn: async (disposition: string) => {
      const res = await fetch(`/api/leads/${id}/disposition`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disposition }),
      });
      if (!res.ok) throw new Error("Failed to update disposition");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lead", id] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      toast.success("Outcome updated successfully");
    },
    onError: () => {
      toast.error("Failed to update outcome");
    },
  });

  const { data: lead, isLoading: leadLoading } = useQuery<Lead>({
    queryKey: ["lead", id],
    queryFn: async () => {
      const res = await fetch(`/api/leads/${id}`);
      if (!res.ok) throw new Error("Failed to fetch lead");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: messages } = useQuery<Message[]>({
    queryKey: ["lead-messages", id],
    queryFn: async () => {
      const res = await fetch(`/api/leads/${id}/messages`);
      if (!res.ok) throw new Error("Failed to fetch messages");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: units } = useQuery<Unit[]>({
    queryKey: ["units"],
    queryFn: async () => {
      const res = await fetch("/api/units");
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
  });

  const { data: agents } = useQuery<Agent[]>({
    queryKey: ["agents"],
    queryFn: async () => {
      const res = await fetch("/api/agents");
      if (!res.ok) throw new Error("Failed to fetch agents");
      return res.json();
    },
  });

  const { data: properties } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  if (leadLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Lead not found.</p>
      </div>
    );
  }

  const unit = units?.find(u => u.id === lead.activeUnitId);
  const agent = agents?.find(a => a.id === lead.assignedAgentId);
  const property = unit ? properties?.find(p => p.id === unit.propertyId) : null;

  return (
    <div className="p-8">
      <div className="mb-6">
        <Link href="/leads">
          <Button variant="ghost" size="sm" className="gap-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4" />
            Back to Leads
          </Button>
        </Link>
      </div>

      <div className="mb-8">
        <div className="flex items-center gap-4 mb-2">
          <div className="h-16 w-16 rounded-full bg-primary/20 flex items-center justify-center">
            <User className="h-8 w-8 text-primary" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold" data-testid="text-lead-name">{lead.prospectName}</h1>
              <Badge variant="outline" className={SOURCE_COLORS[lead.source] || SOURCE_COLORS.OTHER}>
                {lead.source.replace("_", " ")}
              </Badge>
              <Badge variant="outline" className={STATE_COLORS[lead.currentState] || STATE_COLORS.INQUIRY}>
                {lead.currentState.replace(/_/g, " ")}
              </Badge>
            </div>
            <p className="text-muted-foreground text-sm mt-1">
              Created {formatDateTimeInTimezone(lead.createdAt, property?.timezone || "America/Chicago")}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Contact Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-sm" data-testid="text-lead-email">{lead.prospectEmail}</span>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-sm" data-testid="text-lead-phone">{lead.prospectPhone}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Interested Unit</CardTitle>
            </CardHeader>
            <CardContent>
              {unit ? (
                <div className="space-y-3">
                  <Link href={`/units/${unit.id}`}>
                    <div className="flex items-center gap-2 text-primary hover:underline cursor-pointer" data-testid="link-unit">
                      <Building className="h-4 w-4" />
                      <span>Unit {unit.unitNumber}</span>
                    </div>
                  </Link>
                  <div className="text-sm text-muted-foreground">
                    <p>{unit.floorPlan} • ${unit.currentRent}/mo</p>
                    {property && <p className="mt-1">{property.name}</p>}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No unit selected yet</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Assigned Agent</CardTitle>
            </CardHeader>
            <CardContent>
              {agent ? (
                <Link href={`/agents/${agent.id}`}>
                  <div className="flex items-center gap-3 hover:bg-muted/50 p-2 rounded transition-colors cursor-pointer" data-testid="link-agent">
                    <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                      <User className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-medium text-primary">{agent.firstName} {agent.lastName}</p>
                      <p className="text-sm text-muted-foreground">{agent.email}</p>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="text-sm text-muted-foreground">
                  <p>Unassigned - AI Coordinator handling</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <CheckCircle className="h-5 w-5" />
                Request Outcome
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {lead.disposition ? (
                <div className="space-y-3">
                  <Badge variant="outline" className={DISPOSITION_COLORS[lead.disposition] || ""} data-testid="badge-current-disposition">
                    {DISPOSITION_LABELS[lead.disposition] || lead.disposition}
                  </Badge>
                  <p className="text-sm text-muted-foreground">This request has been closed.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Set an outcome to close this request:</p>
                  <Select 
                    onValueChange={(value) => updateDispositionMutation.mutate(value)}
                    disabled={updateDispositionMutation.isPending}
                  >
                    <SelectTrigger className="w-full" data-testid="select-disposition">
                      <SelectValue placeholder="Select outcome..." />
                    </SelectTrigger>
                    <SelectContent>
                      {DISPOSITIONS.map((key) => (
                        <SelectItem key={key} value={key} data-testid={`option-disposition-${key}`}>
                          {DISPOSITION_LABELS[key]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </CardContent>
          </Card>

          {lead.pmsSyncStatus === "SYNCED" && (
            <Card className="border-green-500/30">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-green-400">
                  <Calendar className="h-5 w-5" />
                  <span className="font-medium">PMS Synced</span>
                </div>
              </CardContent>
            </Card>
          )}
          {lead.pmsSyncStatus === "PENDING" && (
            <Card className="border-yellow-500/30">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-yellow-400">
                  <Clock className="h-5 w-5" />
                  <span className="font-medium">PMS Sync Pending</span>
                </div>
              </CardContent>
            </Card>
          )}
          {lead.pmsSyncStatus === "FAILED" && (
            <Card className="border-red-500/30">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-red-400">
                  <Clock className="h-5 w-5" />
                  <span className="font-medium">PMS Sync Failed</span>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Conversation History ({messages?.length || 0} messages)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!messages || messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No messages yet</p>
              ) : (
                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                  {messages.map(message => (
                    <div
                      key={message.id}
                      className={`flex ${message.direction === "OUTBOUND" ? "justify-end" : "justify-start"}`}
                      data-testid={`message-${message.id}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-lg p-3 ${
                          message.direction === "OUTBOUND"
                            ? message.senderType === "AI"
                              ? "bg-primary/20 text-foreground"
                              : "bg-blue-500/20 text-foreground"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="outline" className="text-xs px-1.5 py-0">
                            {message.senderType}
                          </Badge>
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatInTimezone(message.createdAt, property?.timezone || "America/Chicago", { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-sm">{message.content}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
