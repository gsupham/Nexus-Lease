import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { ArrowLeft, User, Mail, Phone, Calendar, Clock, Home, Pencil, Save, X, Trash2, Plus, MessageSquare, ExternalLink } from "lucide-react";
import { formatInTimezone, formatTimeInTimezone } from "@/lib/timezone";

const COUNTRY_CODES = [
  { code: "+1", label: "US/CA (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+61", label: "AU (+61)" },
  { code: "+33", label: "FR (+33)" },
  { code: "+49", label: "DE (+49)" },
  { code: "+52", label: "MX (+52)" },
  { code: "+91", label: "IN (+91)" },
];

function parsePhone(phone: string | null): { countryCode: string; number: string } {
  if (!phone) return { countryCode: "+1", number: "" };
  for (const cc of COUNTRY_CODES) {
    if (phone.startsWith(cc.code)) {
      return { countryCode: cc.code, number: phone.slice(cc.code.length) };
    }
  }
  if (phone.startsWith("+")) {
    const match = phone.match(/^(\+\d{1,3})(.*)$/);
    if (match) return { countryCode: match[1], number: match[2] };
  }
  return { countryCode: "+1", number: phone };
}

interface Agent {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: string;
  calendarUri: string | null;
  workSchedule: Record<string, { start: string; end: string; enabled: boolean }> | null;
  createdAt: string;
}

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
}

interface Appointment {
  id: string;
  propertyId: string;
  propertyName: string;
  startTimeUtc: string;
  endTimeUtc: string;
  status: string;
  prospectId: string | null;
  prospectName: string | null;
  prospectPhone: string | null;
  prospectEmail: string | null;
  agentId: string | null;
  agentName: string | null;
  conversationState: string | null;
}

interface WorkDay {
  start: string;
  end: string;
  enabled: boolean;
}

type WorkSchedule = Record<string, WorkDay>;

interface Assignment {
  id: string;
  agentId: string;
  propertyId: string;
  propertyName: string;
  propertyAddress: string;
}

const DAY_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_LABELS: Record<string, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

const DEFAULT_SCHEDULE: WorkSchedule = Object.fromEntries(
  DAY_ORDER.map(d => [d, { start: "09:00", end: "17:00", enabled: d !== "sunday" }])
);

const formatTime12 = (t: string) => {
  const [h, m] = t.split(":");
  const hr = parseInt(h);
  return `${hr % 12 || 12}:${m} ${hr >= 12 ? "PM" : "AM"}`;
};

function parseSchedule(raw: Agent["workSchedule"]): WorkSchedule | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as WorkSchedule;
  try {
    return JSON.parse(raw as unknown as string);
  } catch {
    return null;
  }
}

export default function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();

  const [editMode, setEditMode] = useState(false);
  const [profileForm, setProfileForm] = useState({ firstName: "", lastName: "", email: "", countryCode: "+1", phoneNumber: "", role: "AGENT" });

  const [scheduleEdit, setScheduleEdit] = useState(false);
  const [scheduleForm, setScheduleForm] = useState<WorkSchedule>(DEFAULT_SCHEDULE);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addPropertyOpen, setAddPropertyOpen] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);

  const { data: agent, isLoading } = useQuery<Agent>({
    queryKey: ["agent", id],
    queryFn: async () => {
      const res = await fetch(`/api/agents/${id}`);
      if (!res.ok) throw new Error("Failed to fetch agent");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: properties } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  const { data: assignments } = useQuery<Assignment[]>({
    queryKey: ["agent-properties", id],
    queryFn: async () => {
      const res = await fetch(`/api/agents/${id}/properties`);
      if (!res.ok) throw new Error("Failed to fetch assignments");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: appointments } = useQuery<Appointment[]>({
    queryKey: ["appointments", "agent", id],
    queryFn: async () => {
      const res = await fetch(`/api/appointments?agentId=${id}&status=BOOKED`);
      if (!res.ok) throw new Error("Failed to fetch appointments");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 10000,
  });

  const updateProfile = useMutation({
    mutationFn: async (data: typeof profileForm) => {
      const phone = data.phoneNumber.trim() ? `${data.countryCode}${data.phoneNumber.replace(/\D/g, "")}` : null;
      const res = await fetch(`/api/agents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone,
          role: data.role,
        }),
      });
      if (!res.ok) throw new Error("Failed to update agent");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent", id] });
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      setEditMode(false);
    },
  });

  const updateSchedule = useMutation({
    mutationFn: async (schedule: WorkSchedule) => {
      const res = await fetch(`/api/agents/${id}/schedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workSchedule: schedule }),
      });
      if (!res.ok) throw new Error("Failed to update schedule");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent", id] });
      setScheduleEdit(false);
    },
  });

  const deleteAgent = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/agents/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete agent");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      navigate("/agents");
    },
  });

  const assignProperty = useMutation({
    mutationFn: async (propertyId: string) => {
      const res = await fetch(`/api/agents/${id}/properties`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId }),
      });
      if (!res.ok) throw new Error("Failed to assign property");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent-properties", id] });
      setAddPropertyOpen(false);
      setSelectedPropertyId("");
    },
  });

  const unassignProperty = useMutation({
    mutationFn: async (propertyId: string) => {
      const res = await fetch(`/api/agents/${id}/properties/${propertyId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to unassign property");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent-properties", id] });
    },
  });

  const startEdit = () => {
    if (!agent) return;
    const parsed = parsePhone(agent.phone);
    setProfileForm({
      firstName: agent.firstName,
      lastName: agent.lastName,
      email: agent.email,
      countryCode: parsed.countryCode,
      phoneNumber: parsed.number,
      role: agent.role || "AGENT",
    });
    setEditMode(true);
  };

  const startScheduleEdit = () => {
    const schedule = parseSchedule(agent?.workSchedule ?? null) || DEFAULT_SCHEDULE;
    setScheduleForm(schedule);
    setScheduleEdit(true);
  };

  const getPropertyTimezone = (propertyId: string) => {
    return properties?.find(p => p.id === propertyId)?.timezone || "America/Chicago";
  };

  const upcomingAppointments = appointments
    ?.filter(a => new Date(a.startTimeUtc) >= new Date())
    .sort((a, b) => new Date(a.startTimeUtc).getTime() - new Date(b.startTimeUtc).getTime())
    .slice(0, 10) || [];

  const assignedPropertyIds = new Set(assignments?.map(a => a.propertyId) || []);
  const unassignedProperties = properties?.filter(p => !assignedPropertyIds.has(p.id)) || [];

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Agent not found.</p>
      </div>
    );
  }

  const workSchedule = parseSchedule(agent.workSchedule ?? null);

  const roleBadge = (role: string) => {
    const m: Record<string, string> = {
      ADMIN: "bg-red-500/10 text-red-400 border-red-500/30",
      MANAGER: "bg-blue-500/10 text-blue-400 border-blue-500/30",
      AGENT: "bg-green-500/10 text-green-400 border-green-500/30",
    };
    return m[role] || m.AGENT;
  };

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/agents">
          <Button variant="ghost" size="sm" className="gap-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4" />
            Back to Agents
          </Button>
        </Link>
        <Button variant="destructive" size="sm" className="gap-2" onClick={() => setDeleteOpen(true)} data-testid="button-delete-agent">
          <Trash2 className="h-4 w-4" />
          Delete Agent
        </Button>
      </div>

      <div className="mb-8">
        <div className="flex items-center gap-4 mb-2">
          <div className="h-16 w-16 rounded-full bg-primary/20 flex items-center justify-center">
            <User className="h-8 w-8 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold" data-testid="text-agent-name">{agent.firstName} {agent.lastName}</h1>
            <Badge variant="outline" className={roleBadge(agent.role || "AGENT")}>
              {agent.role || "Agent"}
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-lg">Contact Information</CardTitle>
              {!editMode && (
                <Button variant="ghost" size="sm" onClick={startEdit} data-testid="button-edit-profile">
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {editMode ? (
                <form
                  className="space-y-3"
                  onSubmit={e => {
                    e.preventDefault();
                    updateProfile.mutate(profileForm);
                  }}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>First Name</Label>
                      <Input value={profileForm.firstName} onChange={e => setProfileForm(f => ({ ...f, firstName: e.target.value }))} data-testid="input-edit-first-name" />
                    </div>
                    <div>
                      <Label>Last Name</Label>
                      <Input value={profileForm.lastName} onChange={e => setProfileForm(f => ({ ...f, lastName: e.target.value }))} data-testid="input-edit-last-name" />
                    </div>
                  </div>
                  <div>
                    <Label>Email</Label>
                    <Input type="email" value={profileForm.email} onChange={e => setProfileForm(f => ({ ...f, email: e.target.value }))} data-testid="input-edit-email" />
                  </div>
                  <div>
                    <Label>Phone</Label>
                    <div className="flex gap-2">
                      <Select value={profileForm.countryCode} onValueChange={v => setProfileForm(f => ({ ...f, countryCode: v }))}>
                        <SelectTrigger className="w-[130px]" data-testid="select-edit-country-code">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {COUNTRY_CODES.map(cc => (
                            <SelectItem key={cc.code} value={cc.code}>{cc.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={profileForm.phoneNumber}
                        onChange={e => setProfileForm(f => ({ ...f, phoneNumber: e.target.value }))}
                        placeholder="5551234567"
                        className="flex-1"
                        data-testid="input-edit-phone"
                      />
                    </div>
                  </div>
                  <div>
                    <Label>Role</Label>
                    <Select value={profileForm.role} onValueChange={v => setProfileForm(f => ({ ...f, role: v }))}>
                      <SelectTrigger data-testid="select-edit-role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AGENT">Agent</SelectItem>
                        <SelectItem value="MANAGER">Manager</SelectItem>
                        <SelectItem value="ADMIN">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button type="submit" size="sm" className="gap-1" disabled={updateProfile.isPending} data-testid="button-save-profile">
                      <Save className="h-3 w-3" />
                      {updateProfile.isPending ? "Saving..." : "Save"}
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setEditMode(false)}>
                      <X className="h-3 w-3" />
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm" data-testid="text-agent-email">{agent.email}</span>
                  </div>
                  {agent.phone && (
                    <div className="flex items-center gap-3">
                      <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-sm" data-testid="text-agent-phone">{agent.phone}</span>
                    </div>
                  )}
                  {agent.calendarUri && (
                    <div className="flex items-center gap-3">
                      <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                      <Badge variant="outline" className="bg-green-500/10 text-green-400 border-green-500/30">
                        Calendar Synced
                      </Badge>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-lg">Assigned Properties ({assignments?.length || 0})</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setAddPropertyOpen(true)} data-testid="button-add-property" disabled={unassignedProperties.length === 0}>
                <Plus className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              {(!assignments || assignments.length === 0) ? (
                <p className="text-sm text-muted-foreground">No properties assigned</p>
              ) : (
                <div className="space-y-2">
                  {assignments.map(a => (
                    <div key={a.propertyId} className="flex items-center justify-between p-2 rounded hover:bg-muted/50 transition-colors" data-testid={`assignment-${a.propertyId}`}>
                      <Link href={`/properties/${a.propertyId}`}>
                        <div className="cursor-pointer">
                          <p className="text-sm font-medium text-primary hover:underline">{a.propertyName}</p>
                          <p className="text-xs text-muted-foreground">{a.propertyAddress}</p>
                        </div>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => unassignProperty.mutate(a.propertyId)}
                        disabled={unassignProperty.isPending}
                        data-testid={`button-remove-property-${a.propertyId}`}
                      >
                        <X className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Work Schedule
              </CardTitle>
              {!scheduleEdit && (
                <Button variant="ghost" size="sm" onClick={startScheduleEdit} data-testid="button-edit-schedule">
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {scheduleEdit ? (
                <div className="space-y-3">
                  {DAY_ORDER.map(day => {
                    const d = scheduleForm[day] || { start: "09:00", end: "17:00", enabled: false };
                    return (
                      <div key={day} className={`flex items-center gap-4 p-3 rounded-lg border ${d.enabled ? "border-primary/30 bg-primary/5" : "border-border bg-muted/20"}`}>
                        <Switch
                          checked={d.enabled}
                          onCheckedChange={checked => setScheduleForm(s => ({ ...s, [day]: { ...s[day], enabled: checked } }))}
                          data-testid={`switch-${day}`}
                        />
                        <span className="font-medium w-12">{DAY_LABELS[day]}</span>
                        {d.enabled ? (
                          <div className="flex items-center gap-2 flex-1">
                            <Input
                              type="time"
                              className="w-32"
                              value={d.start}
                              onChange={e => setScheduleForm(s => ({ ...s, [day]: { ...s[day], start: e.target.value } }))}
                              data-testid={`input-start-${day}`}
                            />
                            <span className="text-muted-foreground">to</span>
                            <Input
                              type="time"
                              className="w-32"
                              value={d.end}
                              onChange={e => setScheduleForm(s => ({ ...s, [day]: { ...s[day], end: e.target.value } }))}
                              data-testid={`input-end-${day}`}
                            />
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">Day off</span>
                        )}
                      </div>
                    );
                  })}
                  <div className="flex gap-2 pt-2">
                    <Button size="sm" className="gap-1" onClick={() => updateSchedule.mutate(scheduleForm)} disabled={updateSchedule.isPending} data-testid="button-save-schedule">
                      <Save className="h-3 w-3" />
                      {updateSchedule.isPending ? "Saving..." : "Save Schedule"}
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1" onClick={() => setScheduleEdit(false)}>
                      <X className="h-3 w-3" />
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : !workSchedule ? (
                <div className="text-center py-6">
                  <Clock className="h-10 w-10 mx-auto mb-2 text-muted-foreground opacity-50" />
                  <p className="text-sm text-muted-foreground mb-3">No work schedule configured</p>
                  <Button variant="outline" size="sm" onClick={startScheduleEdit} data-testid="button-setup-schedule">Set Up Schedule</Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {DAY_ORDER.map(day => {
                    const d = workSchedule[day];
                    if (!d) return null;
                    return (
                      <div
                        key={day}
                        className={`flex items-center justify-between p-3 rounded-lg border ${d.enabled ? "border-primary/30 bg-primary/5" : "border-border bg-muted/20"}`}
                        data-testid={`schedule-${day}`}
                      >
                        <span className={`font-medium ${d.enabled ? "text-foreground" : "text-muted-foreground"}`}>
                          {DAY_LABELS[day]}
                        </span>
                        {d.enabled ? (
                          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30" data-testid={`time-${day}`}>
                            {formatTime12(d.start)} - {formatTime12(d.end)}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-muted text-muted-foreground">Off</Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Upcoming Appointments
              </CardTitle>
            </CardHeader>
            <CardContent>
              {upcomingAppointments.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No upcoming appointments</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingAppointments.map(appt => (
                    <div
                      key={appt.id}
                      className="flex items-center justify-between p-3 rounded-lg border hover:border-primary/40 transition-all cursor-pointer"
                      data-testid={`appointment-${appt.id}`}
                      onClick={() => {
                        setSelectedAppointmentId(appt.id);
                        setAppointmentDialogOpen(true);
                      }}
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-center min-w-[50px]">
                          <p className="text-xs text-muted-foreground">{formatInTimezone(appt.startTimeUtc, getPropertyTimezone(appt.propertyId), { weekday: 'short' })}</p>
                          <p className="text-lg font-bold">{formatInTimezone(appt.startTimeUtc, getPropertyTimezone(appt.propertyId), { day: 'numeric' })}</p>
                          <p className="text-xs text-muted-foreground">{formatInTimezone(appt.startTimeUtc, getPropertyTimezone(appt.propertyId), { month: 'short' })}</p>
                        </div>
                        <div className="border-l pl-4">
                          <div className="flex items-center gap-2">
                            <Home className="h-3 w-3 text-muted-foreground" />
                            <span className="font-medium">{appt.propertyName}</span>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {formatTimeInTimezone(appt.startTimeUtc, getPropertyTimezone(appt.propertyId))} - {formatTimeInTimezone(appt.endTimeUtc, getPropertyTimezone(appt.propertyId))}
                          </p>
                          {appt.prospectName && (
                            <div className="flex items-center gap-2 mt-1">
                              <User className="h-3 w-3 text-muted-foreground" />
                              <span className="text-sm">{appt.prospectName}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <Badge variant={appt.status === "BOOKED" ? "default" : "secondary"}>
                        {appt.status === "BOOKED" ? "Confirmed" : "Negotiating"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Agent</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete <strong>{agent.firstName} {agent.lastName}</strong>? This action cannot be undone.
            Any active bookings with this agent will not be automatically reassigned.
          </p>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" onClick={() => deleteAgent.mutate()} disabled={deleteAgent.isPending} data-testid="button-confirm-delete">
              {deleteAgent.isPending ? "Deleting..." : "Delete Agent"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addPropertyOpen} onOpenChange={setAddPropertyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign to Property</DialogTitle>
          </DialogHeader>
          {unassignedProperties.length === 0 ? (
            <p className="text-sm text-muted-foreground">This agent is already assigned to all properties.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <Label>Select Property</Label>
                <Select value={selectedPropertyId} onValueChange={setSelectedPropertyId}>
                  <SelectTrigger data-testid="select-property-assign">
                    <SelectValue placeholder="Choose a property..." />
                  </SelectTrigger>
                  <SelectContent>
                    {unassignedProperties.map(p => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button
                  onClick={() => selectedPropertyId && assignProperty.mutate(selectedPropertyId)}
                  disabled={!selectedPropertyId || assignProperty.isPending}
                  data-testid="button-confirm-assign"
                >
                  {assignProperty.isPending ? "Assigning..." : "Assign"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={appointmentDialogOpen} onOpenChange={setAppointmentDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Appointment Details
            </DialogTitle>
          </DialogHeader>
          {(() => {
            const appt = appointments?.find(a => a.id === selectedAppointmentId);
            if (!appt) return (
              <div className="py-8 text-center text-muted-foreground">
                <p>No appointment details available.</p>
              </div>
            );
            const tz = getPropertyTimezone(appt.propertyId);
            return (
              <div className="space-y-4 pt-2">
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground mb-1">Date & Time</p>
                  <p className="font-semibold">
                    {formatInTimezone(appt.startTimeUtc, tz, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                  </p>
                  <p className="text-sm">
                    {formatTimeInTimezone(appt.startTimeUtc, tz)} - {formatTimeInTimezone(appt.endTimeUtc, tz)}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground mb-1">Property</p>
                  <p className="font-semibold">{appt.propertyName}</p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant="default">Confirmed</Badge>
                  {appt.conversationState && (
                    <Badge variant="outline">{appt.conversationState}</Badge>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Prospect</p>
                    {appt.prospectName ? (
                      <div className="space-y-1">
                        <p className="font-medium">{appt.prospectName}</p>
                        {appt.prospectPhone && (
                          <p className="text-sm flex items-center gap-2">
                            <Phone className="h-3 w-3 text-muted-foreground" />
                            <a href={`tel:${appt.prospectPhone}`} className="text-primary hover:underline">
                              {appt.prospectPhone}
                            </a>
                          </p>
                        )}
                        {appt.prospectEmail && (
                          <p className="text-sm flex items-center gap-2">
                            <Mail className="h-3 w-3 text-muted-foreground" />
                            <a href={`mailto:${appt.prospectEmail}`} className="text-primary hover:underline">
                              {appt.prospectEmail}
                            </a>
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-muted-foreground italic">No prospect info available</p>
                    )}
                  </div>
                </div>

                {appt.prospectId && (
                  <div className="pt-2 border-t">
                    <Link href={`/leads/${appt.prospectId}`}>
                      <Button variant="outline" className="w-full" data-testid="button-view-conversation">
                        <MessageSquare className="mr-2 h-4 w-4" />
                        View Conversation
                        <ExternalLink className="ml-2 h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                )}

                <div className="pt-2 border-t">
                  <Link href={`/properties/${appt.propertyId}`}>
                    <Button variant="outline" className="w-full" data-testid="button-goto-property">
                      <Home className="mr-2 h-4 w-4" />
                      View Property
                      <ExternalLink className="ml-2 h-3 w-3" />
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
