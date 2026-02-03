import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, User, Mail, Phone, Building, Calendar, Clock, Home, ChevronRight } from "lucide-react";
import { format } from "date-fns";

interface Agent {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  propertyIdLink: string | null;
  calendarUri: string | null;
  workSchedule: string | null;
  createdAt: string;
}

interface Property {
  id: string;
  name: string;
  address: string;
}

interface Unit {
  id: string;
  unitNumber: string;
  propertyId: string;
  status: string;
  assignedAgentId: string | null;
}

interface Appointment {
  id: string;
  unitId: string;
  unitNumber: string;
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
  softLockExpiresAt: string | null;
}

interface WorkDay {
  start: string;
  end: string;
  enabled: boolean;
}

interface WorkSchedule {
  monday: WorkDay;
  tuesday: WorkDay;
  wednesday: WorkDay;
  thursday: WorkDay;
  friday: WorkDay;
  saturday: WorkDay;
  sunday: WorkDay;
}

const DAY_LABELS: Record<keyof WorkSchedule, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

const DAY_ORDER: (keyof WorkSchedule)[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export default function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data: agent, isLoading: agentLoading } = useQuery<Agent>({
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

  const { data: units } = useQuery<Unit[]>({
    queryKey: ["units"],
    queryFn: async () => {
      const res = await fetch("/api/units");
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
  });

  const { data: appointments } = useQuery<Appointment[]>({
    queryKey: ["appointments", "agent", id],
    queryFn: async () => {
      const res = await fetch(`/api/appointments?agentId=${id}&status=SOFT_LOCK,BOOKED`);
      if (!res.ok) throw new Error("Failed to fetch appointments");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 10000,
  });

  const upcomingAppointments = appointments
    ?.filter(a => new Date(a.startTimeUtc) >= new Date())
    .sort((a, b) => new Date(a.startTimeUtc).getTime() - new Date(b.startTimeUtc).getTime())
    .slice(0, 10) || [];

  if (agentLoading) {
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

  const property = properties?.find(p => p.id === agent.propertyIdLink);
  const assignedUnits = units?.filter(u => u.assignedAgentId === agent.id) || [];
  
  let workSchedule: WorkSchedule | null = null;
  try {
    if (agent.workSchedule) {
      workSchedule = JSON.parse(agent.workSchedule);
    }
  } catch (e) {
    console.error("Failed to parse work schedule");
  }

  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(":");
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 || 12;
    return `${hour12}:${minutes} ${ampm}`;
  };

  return (
    <div className="p-8">
      <div className="mb-6">
        <Link href="/agents">
          <Button variant="ghost" size="sm" className="gap-2" data-testid="button-back">
            <ArrowLeft className="h-4 w-4" />
            Back to Agents
          </Button>
        </Link>
      </div>

      <div className="mb-8">
        <div className="flex items-center gap-4 mb-2">
          <div className="h-16 w-16 rounded-full bg-primary/20 flex items-center justify-center">
            <User className="h-8 w-8 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold" data-testid="text-agent-name">{agent.name}</h1>
            <p className="text-muted-foreground">Leasing Agent</p>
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
                <span className="text-sm" data-testid="text-agent-email">{agent.email}</span>
              </div>
              {agent.phone && (
                <div className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-sm" data-testid="text-agent-phone">{agent.phone}</span>
                </div>
              )}
              {property && (
                <div className="flex items-center gap-3">
                  <Building className="h-4 w-4 text-muted-foreground shrink-0" />
                  <Link href={`/properties/${property.id}`}>
                    <span className="text-sm text-primary hover:underline cursor-pointer" data-testid="text-agent-property">
                      {property.name}
                    </span>
                  </Link>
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Assigned Units ({assignedUnits.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {assignedUnits.length === 0 ? (
                <p className="text-sm text-muted-foreground">No units assigned</p>
              ) : (
                <div className="space-y-2">
                  {assignedUnits.map(unit => (
                    <Link key={unit.id} href={`/units/${unit.id}`}>
                      <div 
                        className="flex items-center justify-between p-2 rounded hover:bg-muted/50 transition-colors cursor-pointer"
                        data-testid={`link-unit-${unit.id}`}
                      >
                        <span className="text-sm font-medium">Unit {unit.unitNumber}</span>
                        <Badge 
                          variant="outline" 
                          className={unit.status === "Vacant" 
                            ? "bg-green-500/10 text-green-400 border-green-500/30" 
                            : unit.status === "Notice"
                            ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/30"
                            : "bg-gray-500/10 text-gray-400 border-gray-500/30"
                          }
                        >
                          {unit.status}
                        </Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Work Schedule
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!workSchedule ? (
                <p className="text-sm text-muted-foreground">No work schedule configured</p>
              ) : (
                <div className="space-y-3">
                  {DAY_ORDER.map(day => {
                    const schedule = workSchedule[day];
                    return (
                      <div 
                        key={day} 
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          schedule.enabled 
                            ? "border-primary/30 bg-primary/5" 
                            : "border-border bg-muted/20"
                        }`}
                        data-testid={`schedule-${day}`}
                      >
                        <span className={`font-medium ${schedule.enabled ? "text-foreground" : "text-muted-foreground"}`}>
                          {DAY_LABELS[day]}
                        </span>
                        {schedule.enabled ? (
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30" data-testid={`time-${day}`}>
                              {formatTime(schedule.start)} - {formatTime(schedule.end)}
                            </Badge>
                          </div>
                        ) : (
                          <Badge variant="outline" className="bg-muted text-muted-foreground">
                            Off
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="mt-6">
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
                    <Link key={appt.id} href={`/units/${appt.unitId}`}>
                      <div 
                        className="flex items-center justify-between p-3 rounded-lg border hover:border-primary/40 transition-all cursor-pointer"
                        data-testid={`appointment-${appt.id}`}
                      >
                        <div className="flex items-center gap-4">
                          <div className="text-center min-w-[50px]">
                            <p className="text-xs text-muted-foreground">{format(new Date(appt.startTimeUtc), "EEE")}</p>
                            <p className="text-lg font-bold">{format(new Date(appt.startTimeUtc), "d")}</p>
                            <p className="text-xs text-muted-foreground">{format(new Date(appt.startTimeUtc), "MMM")}</p>
                          </div>
                          <div className="border-l pl-4">
                            <div className="flex items-center gap-2">
                              <Home className="h-3 w-3 text-muted-foreground" />
                              <span className="font-medium">Unit {appt.unitNumber}</span>
                              <span className="text-sm text-muted-foreground">at {appt.propertyName}</span>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {format(new Date(appt.startTimeUtc), "h:mm a")} - {format(new Date(appt.endTimeUtc), "h:mm a")}
                            </p>
                            {appt.prospectName && (
                              <div className="flex items-center gap-2 mt-1">
                                <User className="h-3 w-3 text-muted-foreground" />
                                <span className="text-sm">{appt.prospectName}</span>
                                {appt.prospectPhone && (
                                  <span className="text-xs text-muted-foreground">({appt.prospectPhone})</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={appt.status === "BOOKED" ? "default" : "secondary"}>
                            {appt.status === "BOOKED" ? "Confirmed" : "Negotiating"}
                          </Badge>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </div>
                    </Link>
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
