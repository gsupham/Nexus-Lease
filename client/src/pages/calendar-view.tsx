import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar, Database, Zap, Building, Clock, Home, User, Phone, Mail, MessageSquare, Plus, ExternalLink, Lock, Unlock, Eye, EyeOff } from "lucide-react";
import { format, addDays, startOfDay, addHours } from "date-fns";
import { toast } from "sonner";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
  vacantCount: number;
  totalCount: number;
}

interface Unit {
  id: string;
  propertyId: string;
  unitNumber: string;
  status: "Vacant" | "Occupied" | "Notice";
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

interface AvailabilityEntry {
  id: string;
  unitId: string;
  startTimeUtc: string;
  endTimeUtc: string;
  status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED";
  source: string;
  lockExpiresAt: string | null;
}

interface ActiveNegotiation {
  id: string;
  slotId: string;
  prospectId: string;
  unitId: string;
  startTimeUtc: string;
  expiresAtUtc: string;
  status: string;
}

const PROPERTY_COLORS = [
  { bg: "bg-blue-500", bgLight: "bg-blue-500/20", bgMed: "bg-blue-500/40", bgStrong: "bg-blue-500/60", text: "text-blue-700", dot: "bg-blue-500", border: "border-blue-300", hex: "#3b82f6" },
  { bg: "bg-emerald-500", bgLight: "bg-emerald-500/20", bgMed: "bg-emerald-500/40", bgStrong: "bg-emerald-500/60", text: "text-emerald-700", dot: "bg-emerald-500", border: "border-emerald-300", hex: "#10b981" },
  { bg: "bg-amber-500", bgLight: "bg-amber-500/20", bgMed: "bg-amber-500/40", bgStrong: "bg-amber-500/60", text: "text-amber-700", dot: "bg-amber-500", border: "border-amber-300", hex: "#f59e0b" },
  { bg: "bg-purple-500", bgLight: "bg-purple-500/20", bgMed: "bg-purple-500/40", bgStrong: "bg-purple-500/60", text: "text-purple-700", dot: "bg-purple-500", border: "border-purple-300", hex: "#8b5cf6" },
  { bg: "bg-rose-500", bgLight: "bg-rose-500/20", bgMed: "bg-rose-500/40", bgStrong: "bg-rose-500/60", text: "text-rose-700", dot: "bg-rose-500", border: "border-rose-300", hex: "#f43f5e" },
  { bg: "bg-cyan-500", bgLight: "bg-cyan-500/20", bgMed: "bg-cyan-500/40", bgStrong: "bg-cyan-500/60", text: "text-cyan-700", dot: "bg-cyan-500", border: "border-cyan-300", hex: "#06b6d4" },
  { bg: "bg-orange-500", bgLight: "bg-orange-500/20", bgMed: "bg-orange-500/40", bgStrong: "bg-orange-500/60", text: "text-orange-700", dot: "bg-orange-500", border: "border-orange-300", hex: "#f97316" },
  { bg: "bg-teal-500", bgLight: "bg-teal-500/20", bgMed: "bg-teal-500/40", bgStrong: "bg-teal-500/60", text: "text-teal-700", dot: "bg-teal-500", border: "border-teal-300", hex: "#14b8a6" },
  { bg: "bg-indigo-500", bgLight: "bg-indigo-500/20", bgMed: "bg-indigo-500/40", bgStrong: "bg-indigo-500/60", text: "text-indigo-700", dot: "bg-indigo-500", border: "border-indigo-300", hex: "#6366f1" },
  { bg: "bg-pink-500", bgLight: "bg-pink-500/20", bgMed: "bg-pink-500/40", bgStrong: "bg-pink-500/60", text: "text-pink-700", dot: "bg-pink-500", border: "border-pink-300", hex: "#ec4899" },
];

function useCountdown(targetTimestamp: string | null) {
  const [remaining, setRemaining] = useState({ minutes: 0, seconds: 0, expired: true });

  useEffect(() => {
    if (!targetTimestamp) {
      setRemaining({ minutes: 0, seconds: 0, expired: true });
      return;
    }

    const targetTime = new Date(targetTimestamp).getTime();

    const update = () => {
      const now = Date.now();
      const diff = targetTime - now;
      if (diff <= 0) {
        setRemaining({ minutes: 0, seconds: 0, expired: true });
      } else {
        setRemaining({
          minutes: Math.floor(diff / 60000),
          seconds: Math.floor((diff % 60000) / 1000),
          expired: false,
        });
      }
    };

    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [targetTimestamp]);

  return remaining;
}

function CountdownBadge({ expiresAt }: { expiresAt: string }) {
  const { minutes, seconds, expired } = useCountdown(expiresAt);
  if (expired) return null;
  return (
    <Badge variant="outline" className="font-mono text-xs">
      <Clock className="h-3 w-3 mr-1" />
      {minutes}:{seconds.toString().padStart(2, "0")}
    </Badge>
  );
}

export default function CalendarView() {
  const queryClient = useQueryClient();
  const [visibleProperties, setVisibleProperties] = useState<Set<string>>(new Set());
  const [propertyColorMap, setPropertyColorMap] = useState<Record<string, typeof PROPERTY_COLORS[0]>>({});
  const [selectedDate] = useState(new Date());
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedSoftLockId, setSelectedSoftLockId] = useState<string | null>(null);
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [bookingUnitId, setBookingUnitId] = useState<string | null>(null);
  const [bookingSlotStart, setBookingSlotStart] = useState<Date | null>(null);
  const [bookingSlotEnd, setBookingSlotEnd] = useState<Date | null>(null);
  const [prospectName, setProspectName] = useState("");
  const [prospectPhone, setProspectPhone] = useState("");
  const [prospectEmail, setProspectEmail] = useState("");

  const { data: properties, isLoading: propertiesLoading } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  const { data: allUnits } = useQuery<Unit[]>({
    queryKey: ["allUnits"],
    queryFn: async () => {
      const res = await fetch("/api/units");
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
  });

  const { data: calendarData, refetch: refetchCalendar } = useQuery<{
    availability: AvailabilityEntry[];
    negotiations: ActiveNegotiation[];
  }>({
    queryKey: ["tenantCalendar", selectedDate.toISOString()],
    queryFn: async () => {
      const startTime = startOfDay(selectedDate).toISOString();
      const endTime = addDays(startOfDay(selectedDate), 14).toISOString();
      const res = await fetch(`/api/calendar/tenant?startTime=${startTime}&endTime=${endTime}`);
      if (!res.ok) throw new Error("Failed to fetch tenant calendar");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const { data: appointments } = useQuery<Appointment[]>({
    queryKey: ["appointments", "all"],
    queryFn: async () => {
      const res = await fetch("/api/appointments?status=SOFT_LOCK,BOOKED");
      if (!res.ok) throw new Error("Failed to fetch appointments");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const selectedAppointment = appointments?.find(a => a.id === selectedSlotId) || null;

  useEffect(() => {
    if (properties && properties.length > 0) {
      const newColorMap: Record<string, typeof PROPERTY_COLORS[0]> = {};
      properties.forEach((prop, index) => {
        newColorMap[prop.id] = PROPERTY_COLORS[index % PROPERTY_COLORS.length];
      });
      setPropertyColorMap(newColorMap);

      setVisibleProperties(prev => {
        if (prev.size === 0) {
          return new Set(properties.map(p => p.id));
        }
        return prev;
      });
    }
  }, [properties]);

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/seed", { method: "POST" });
      if (!res.ok) throw new Error("Failed to seed data");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      queryClient.invalidateQueries({ queryKey: ["allUnits"] });
      queryClient.invalidateQueries({ queryKey: ["tenantCalendar"] });
      toast.success("Mock data seeded successfully");
    },
  });

  const breakLockMutation = useMutation({
    mutationFn: async (lockId: string) => {
      const res = await fetch(`/api/availability/soft-lock/${lockId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to break lock");
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["softLocks"] });
      queryClient.invalidateQueries({ queryKey: ["appointments", "all"] });
      toast.success("Soft lock broken successfully");
    },
  });

  const createManualBookingMutation = useMutation({
    mutationFn: async (data: { unitId: string; startTimeUtc: string; endTimeUtc: string; prospectName: string; prospectPhone: string; prospectEmail?: string }): Promise<{ success: boolean; prospectId: string; softLockId: string; expiresAt: string }> => {
      const res = await fetch("/api/availability/manual-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to reserve appointment");
      }
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["appointments", "all"] });
      queryClient.invalidateQueries({ queryKey: ["softLocks"] });
      setBookingDialogOpen(false);
      setProspectName("");
      setProspectPhone("");
      setProspectEmail("");
      toast.success("Appointment reserved - 10 minute hold active");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const confirmBookingMutation = useMutation({
    mutationFn: async (data: { softLockId: string; prospectId: string; prospectName?: string; prospectPhone?: string }) => {
      const res = await fetch("/api/availability/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to confirm booking");
      }
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["appointments", "all"] });
      queryClient.invalidateQueries({ queryKey: ["softLocks"] });
      setAppointmentDialogOpen(false);
      toast.success("Booking confirmed!");
    },
  });

  const toggleProperty = (propertyId: string) => {
    setVisibleProperties(prev => {
      const next = new Set(prev);
      if (next.has(propertyId)) {
        next.delete(propertyId);
      } else {
        next.add(propertyId);
      }
      return next;
    });
  };

  const toggleAllProperties = () => {
    if (!properties) return;
    if (visibleProperties.size === properties.length) {
      setVisibleProperties(new Set());
    } else {
      setVisibleProperties(new Set(properties.map(p => p.id)));
    }
  };

  if (propertiesLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading calendar...</p>
        </div>
      </div>
    );
  }

  if (!properties || properties.length === 0) {
    return (
      <div className="p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Master Calendar</h1>
          <p className="text-muted-foreground">Unified view of all property schedules</p>
        </div>

        <Card className="border-2 border-dashed border-border">
          <CardContent className="pt-12 pb-12 text-center">
            <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
            <h2 className="text-2xl font-semibold mb-2">No Properties Found</h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Initialize the system with mock data to view calendars.
            </p>
            <Button
              size="lg"
              onClick={() => seedMutation.mutate()}
              disabled={seedMutation.isPending}
              data-testid="button-seed-data"
            >
              <Zap className="mr-2 h-5 w-5" />
              {seedMutation.isPending ? "Seeding..." : "Seed Mock Data"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const days = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(selectedDate), i));
  const hours = Array.from({ length: 10 }, (_, i) => i + 8);

  const getUnitProperty = (unitId: string) => {
    const unit = allUnits?.find(u => u.id === unitId);
    return unit?.propertyId || null;
  };

  const getUnitNumber = (unitId: string) => {
    const unit = allUnits?.find(u => u.id === unitId);
    return unit?.unitNumber || "?";
  };

  const getPropertyName = (propertyId: string) => {
    const prop = properties?.find(p => p.id === propertyId);
    return prop?.name || "?";
  };

  const getSlotProperties = (day: Date, hour: number) => {
    const slotStart = addHours(startOfDay(day), hour);
    const slotEnd = addHours(slotStart, 1);

    const results: Array<{
      propertyId: string;
      propertyName: string;
      unitId: string;
      unitNumber: string;
      status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED";
      slotId: string | null;
      lockId: string | null;
      expiresAt: string | null;
      prospectId: string | null;
    }> = [];

    if (!allUnits || !calendarData) return results;

    const visibleUnitIds = new Set(
      allUnits.filter(u => visibleProperties.has(u.propertyId)).map(u => u.id)
    );

    for (const unit of allUnits) {
      if (!visibleUnitIds.has(unit.id)) continue;

      const negotiation = calendarData.negotiations?.find(n => {
        if (n.unitId !== unit.id) return false;
        const nStart = new Date(n.startTimeUtc);
        const nEnd = addHours(nStart, 1);
        return slotStart < nEnd && slotEnd > nStart && new Date(n.expiresAtUtc) > new Date();
      });

      if (negotiation) {
        results.push({
          propertyId: unit.propertyId,
          propertyName: getPropertyName(unit.propertyId),
          unitId: unit.id,
          unitNumber: unit.unitNumber,
          status: "SOFT_LOCK",
          slotId: negotiation.slotId,
          lockId: negotiation.id,
          expiresAt: negotiation.expiresAtUtc,
          prospectId: negotiation.prospectId,
        });
        continue;
      }

      const availability = calendarData.availability?.find(a => {
        if (a.unitId !== unit.id) return false;
        const aStart = new Date(a.startTimeUtc);
        const aEnd = new Date(a.endTimeUtc);
        return slotStart < aEnd && slotEnd > aStart;
      });

      if (availability) {
        if (availability.status === "SOFT_LOCK") {
          results.push({
            propertyId: unit.propertyId,
            propertyName: getPropertyName(unit.propertyId),
            unitId: unit.id,
            unitNumber: unit.unitNumber,
            status: "SOFT_LOCK",
            slotId: availability.id,
            lockId: availability.id,
            expiresAt: availability.lockExpiresAt,
            prospectId: null,
          });
        } else {
          results.push({
            propertyId: unit.propertyId,
            propertyName: getPropertyName(unit.propertyId),
            unitId: unit.id,
            unitNumber: unit.unitNumber,
            status: availability.status,
            slotId: availability.id,
            lockId: null,
            expiresAt: null,
            prospectId: null,
          });
        }
      }
    }

    return results;
  };

  const getStatusStyle = (status: string, propertyId: string) => {
    const color = propertyColorMap[propertyId];
    if (!color) return "bg-muted";
    switch (status) {
      case "AVAILABLE": return color.bgLight;
      case "SOFT_LOCK": return color.bgMed;
      case "BOOKED": return color.bgStrong;
      case "PMS_BLOCKED": return "bg-destructive/60";
      default: return "bg-muted";
    }
  };

  const activeNegotiations = calendarData?.negotiations?.filter(n => {
    const propId = getUnitProperty(n.unitId);
    return propId && visibleProperties.has(propId) && new Date(n.expiresAtUtc) > new Date();
  }) || [];

  const totalVacant = properties.reduce((sum, p) => sum + p.vacantCount, 0);

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2" data-testid="text-calendar-title">Master Calendar</h1>
        <p className="text-muted-foreground">Unified view of all property schedules</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Card className="border-primary/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Properties</p>
                <p className="text-3xl font-bold">{properties.length}</p>
              </div>
              <Building className="h-10 w-10 text-primary opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-chart-3/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Vacant Units</p>
                <p className="text-3xl font-bold text-chart-3">{totalVacant}</p>
              </div>
              <Home className="h-10 w-10 text-chart-3 opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-accent/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Active Negotiations</p>
                <p className="text-3xl font-bold text-accent">{activeNegotiations.length}</p>
              </div>
              <Clock className="h-10 w-10 text-accent opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-muted">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Week of</p>
                <p className="text-lg font-bold">{format(selectedDate, "MMM d, yyyy")}</p>
              </div>
              <Calendar className="h-10 w-10 text-muted-foreground opacity-50" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-6">
        <Card className="w-56 shrink-0">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Properties</CardTitle>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={toggleAllProperties}
                data-testid="button-toggle-all-properties"
              >
                {visibleProperties.size === properties.length ? (
                  <><EyeOff className="h-3 w-3 mr-1" /> Hide All</>
                ) : (
                  <><Eye className="h-3 w-3 mr-1" /> Show All</>
                )}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {properties.map(prop => {
              const color = propertyColorMap[prop.id];
              const isVisible = visibleProperties.has(prop.id);
              return (
                <label
                  key={prop.id}
                  className={`flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors hover:bg-muted/50 ${!isVisible ? "opacity-40" : ""}`}
                  data-testid={`toggle-property-${prop.id}`}
                >
                  <Checkbox
                    checked={isVisible}
                    onCheckedChange={() => toggleProperty(prop.id)}
                  />
                  <div className={`h-3 w-3 rounded-full shrink-0 ${color?.dot || "bg-muted"}`} />
                  <span className="text-sm font-medium truncate">{prop.name}</span>
                </label>
              );
            })}
          </CardContent>
        </Card>

        <div className="flex-1 min-w-0">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                All Properties Calendar
              </CardTitle>
              <div className="flex gap-4 mt-2 flex-wrap">
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-8 rounded opacity-20 bg-foreground"></div>
                  <span className="text-muted-foreground">Available</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-8 rounded opacity-40 bg-foreground" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.2) 2px, rgba(0,0,0,0.2) 4px)" }}></div>
                  <span className="text-muted-foreground">Soft Lock</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-8 rounded opacity-60 bg-foreground"></div>
                  <span className="text-muted-foreground">Booked</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-8 rounded bg-destructive/60"></div>
                  <span className="text-muted-foreground">PMS Blocked</span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <div className="min-w-[900px]">
                  <div className="grid grid-cols-[60px_repeat(14,1fr)] gap-1 mb-2">
                    <div></div>
                    {days.map((day, i) => (
                      <div key={i} className="text-center text-xs text-muted-foreground">
                        <div className="font-semibold">{format(day, "EEE")}</div>
                        <div>{format(day, "MMM d")}</div>
                      </div>
                    ))}
                  </div>

                  {hours.map((hour) => (
                    <div key={hour} className="grid grid-cols-[60px_repeat(14,1fr)] gap-1 mb-1">
                      <div className="text-xs text-muted-foreground text-right pr-2 pt-1">
                        {hour}:00
                      </div>
                      {days.map((day, dayIdx) => {
                        const slotEntries = getSlotProperties(day, hour);
                        const slotStart = addHours(startOfDay(day), hour);
                        const slotEnd = addHours(slotStart, 1);
                        const hasActivity = slotEntries.length > 0;

                        if (!hasActivity) {
                          return (
                            <div
                              key={dayIdx}
                              className="h-8 rounded bg-muted/30"
                              data-testid={`slot-${format(day, "yyyy-MM-dd")}-${hour}`}
                            />
                          );
                        }

                        if (slotEntries.length === 1) {
                          const entry = slotEntries[0];
                          return (
                            <div
                              key={dayIdx}
                              onClick={() => {
                                if (entry.status === "AVAILABLE") {
                                  setBookingUnitId(entry.unitId);
                                  setBookingSlotStart(slotStart);
                                  setBookingSlotEnd(slotEnd);
                                  setProspectName("");
                                  setProspectPhone("");
                                  setProspectEmail("");
                                  setBookingDialogOpen(true);
                                } else if ((entry.status === "BOOKED" || entry.status === "SOFT_LOCK") && entry.slotId) {
                                  setSelectedSlotId(entry.slotId);
                                  setSelectedSoftLockId(entry.lockId);
                                  setSelectedProspectId(entry.prospectId);
                                  setAppointmentDialogOpen(true);
                                }
                              }}
                              className={`h-8 rounded cursor-pointer transition-all flex items-center justify-center group ${getStatusStyle(entry.status, entry.propertyId)} hover:opacity-80`}
                              style={entry.status === "SOFT_LOCK" ? {
                                backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(0,0,0,0.15) 3px, rgba(0,0,0,0.15) 6px)"
                              } : {}}
                              title={`${entry.propertyName} - Unit ${entry.unitNumber} - ${entry.status}`}
                              data-testid={`slot-${format(day, "yyyy-MM-dd")}-${hour}`}
                            >
                              <span className="text-[9px] font-bold opacity-70">{entry.unitNumber}</span>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={dayIdx}
                            className="h-8 rounded flex gap-[1px] overflow-hidden"
                            data-testid={`slot-${format(day, "yyyy-MM-dd")}-${hour}`}
                          >
                            {slotEntries.map((entry) => (
                              <div
                                key={entry.unitId}
                                onClick={() => {
                                  if (entry.status === "AVAILABLE") {
                                    setBookingUnitId(entry.unitId);
                                    setBookingSlotStart(slotStart);
                                    setBookingSlotEnd(slotEnd);
                                    setProspectName("");
                                    setProspectPhone("");
                                    setProspectEmail("");
                                    setBookingDialogOpen(true);
                                  } else if ((entry.status === "BOOKED" || entry.status === "SOFT_LOCK") && entry.slotId) {
                                    setSelectedSlotId(entry.slotId);
                                    setSelectedSoftLockId(entry.lockId);
                                    setSelectedProspectId(entry.prospectId);
                                    setAppointmentDialogOpen(true);
                                  }
                                }}
                                className={`flex-1 cursor-pointer transition-all flex items-center justify-center group ${getStatusStyle(entry.status, entry.propertyId)} hover:opacity-80`}
                                style={entry.status === "SOFT_LOCK" ? {
                                  backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.15) 2px, rgba(0,0,0,0.15) 4px)"
                                } : {}}
                                title={`${entry.propertyName} - Unit ${entry.unitNumber} - ${entry.status}`}
                              >
                                <span className="text-[8px] font-bold opacity-70 truncate px-[1px]">{entry.unitNumber}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {activeNegotiations.length > 0 && (
            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-5 w-5" />
                  Active Soft Locks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {activeNegotiations.map((nego) => {
                    const propId = getUnitProperty(nego.unitId);
                    const color = propId ? propertyColorMap[propId] : null;
                    return (
                      <div
                        key={nego.id}
                        className="flex items-center justify-between p-3 rounded-lg border border-accent/50 bg-accent/10"
                        data-testid={`negotiation-${nego.id}`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`h-3 w-3 rounded-full shrink-0 ${color?.dot || "bg-muted"}`} />
                          <div>
                            <p className="font-medium">
                              {propId ? getPropertyName(propId) : "?"} — Unit {getUnitNumber(nego.unitId)} — {nego.prospectId}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {format(new Date(nego.startTimeUtc), "MMM d, yyyy h:mm a")}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <CountdownBadge expiresAt={nego.expiresAtUtc} />
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => breakLockMutation.mutate(nego.id)}
                            disabled={breakLockMutation.isPending}
                            data-testid={`button-break-lock-${nego.id}`}
                          >
                            <Unlock className="h-4 w-4 mr-1" />
                            Break Lock
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={appointmentDialogOpen} onOpenChange={setAppointmentDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Appointment Details
            </DialogTitle>
          </DialogHeader>
          {selectedAppointment ? (
            <div className="space-y-4 pt-2">
              <div className="p-3 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">Date & Time</p>
                <p className="font-semibold">
                  {format(new Date(selectedAppointment.startTimeUtc), "EEEE, MMM d, yyyy")}
                </p>
                <p className="text-sm">
                  {format(new Date(selectedAppointment.startTimeUtc), "h:mm a")} - {format(new Date(selectedAppointment.endTimeUtc), "h:mm a")}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">Property / Unit</p>
                <p className="font-semibold">{selectedAppointment.propertyName}</p>
                <p className="text-sm">Unit {selectedAppointment.unitNumber}</p>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant={selectedAppointment.status === "BOOKED" ? "default" : "secondary"}>
                  {selectedAppointment.status === "BOOKED" ? "Confirmed" : "Negotiating"}
                </Badge>
                {selectedAppointment.conversationState && (
                  <Badge variant="outline">{selectedAppointment.conversationState}</Badge>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Prospect</p>
                  {selectedAppointment.prospectName ? (
                    <div className="space-y-1">
                      <p className="font-medium">{selectedAppointment.prospectName}</p>
                      {selectedAppointment.prospectPhone && (
                        <p className="text-sm flex items-center gap-2">
                          <Phone className="h-3 w-3 text-muted-foreground" />
                          <a href={`tel:${selectedAppointment.prospectPhone}`} className="text-primary hover:underline">
                            {selectedAppointment.prospectPhone}
                          </a>
                        </p>
                      )}
                      {selectedAppointment.prospectEmail && (
                        <p className="text-sm flex items-center gap-2">
                          <Mail className="h-3 w-3 text-muted-foreground" />
                          <a href={`mailto:${selectedAppointment.prospectEmail}`} className="text-primary hover:underline">
                            {selectedAppointment.prospectEmail}
                          </a>
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-muted-foreground italic">No prospect info available</p>
                  )}
                </div>

                <div>
                  <p className="text-sm text-muted-foreground mb-1">Assigned Agent</p>
                  {selectedAppointment.agentName ? (
                    <p className="font-medium flex items-center gap-2">
                      <User className="h-4 w-4 text-muted-foreground" />
                      {selectedAppointment.agentName}
                    </p>
                  ) : (
                    <p className="text-muted-foreground italic">No agent assigned</p>
                  )}
                </div>

                {selectedAppointment.status === "SOFT_LOCK" && selectedAppointment.softLockExpiresAt && (
                  <div className="p-3 rounded-lg bg-accent/10 border border-accent/30">
                    <p className="text-sm text-muted-foreground mb-1">Lock Expires</p>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-accent" />
                      <CountdownBadge expiresAt={selectedAppointment.softLockExpiresAt} />
                    </div>
                  </div>
                )}
              </div>

              {selectedAppointment.prospectId && (
                <div className="pt-2 border-t">
                  <Link href={`/leads/${selectedAppointment.prospectId}`}>
                    <Button variant="outline" className="w-full" data-testid="button-view-conversation">
                      <MessageSquare className="mr-2 h-4 w-4" />
                      View Conversation
                      <ExternalLink className="ml-2 h-3 w-3" />
                    </Button>
                  </Link>
                </div>
              )}

              <div className="pt-2 border-t flex gap-2">
                <Link href={`/properties/${selectedAppointment.propertyId}`} className="flex-1">
                  <Button variant="outline" className="w-full" data-testid="button-goto-property">
                    <Building className="mr-2 h-4 w-4" />
                    {selectedAppointment.propertyName}
                  </Button>
                </Link>
                <Link href={`/units/${selectedAppointment.unitId}`} className="flex-1">
                  <Button variant="outline" className="w-full" data-testid="button-goto-unit">
                    <Home className="mr-2 h-4 w-4" />
                    Unit {selectedAppointment.unitNumber}
                  </Button>
                </Link>
              </div>

              {selectedAppointment.status === "SOFT_LOCK" && selectedSoftLockId && selectedProspectId && (
                <div className="pt-2 border-t flex gap-2">
                  <Button
                    className="flex-1"
                    onClick={() => {
                      confirmBookingMutation.mutate({
                        softLockId: selectedSoftLockId,
                        prospectId: selectedProspectId,
                        prospectName: selectedAppointment.prospectName || undefined,
                        prospectPhone: selectedAppointment.prospectPhone || undefined,
                      });
                    }}
                    disabled={confirmBookingMutation.isPending}
                    data-testid="button-confirm-booking"
                  >
                    {confirmBookingMutation.isPending ? "Confirming..." : "Confirm Booking"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      breakLockMutation.mutate(selectedSoftLockId);
                      setAppointmentDialogOpen(false);
                    }}
                    disabled={breakLockMutation.isPending}
                    data-testid="button-release-lock"
                  >
                    <Unlock className="mr-2 h-4 w-4" />
                    Release
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              <p>No appointment details available for this slot.</p>
              <p className="text-sm mt-2">This may be a manually created booking without linked prospect data.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={bookingDialogOpen} onOpenChange={setBookingDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5" />
              Book Appointment
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            {bookingSlotStart && bookingSlotEnd && bookingUnitId && (
              <div className="p-3 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">Time Slot</p>
                <p className="font-semibold">
                  {format(bookingSlotStart, "EEEE, MMM d, yyyy")}
                </p>
                <p className="text-sm">
                  {format(bookingSlotStart, "h:mm a")} - {format(bookingSlotEnd, "h:mm a")}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  {getPropertyName(getUnitProperty(bookingUnitId) || "")} — Unit {getUnitNumber(bookingUnitId)}
                </p>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <Label htmlFor="prospect-name">Prospect Name *</Label>
                <Input
                  id="prospect-name"
                  value={prospectName}
                  onChange={(e) => setProspectName(e.target.value)}
                  placeholder="John Smith"
                  data-testid="input-prospect-name"
                />
              </div>
              <div>
                <Label htmlFor="prospect-phone">Phone Number *</Label>
                <Input
                  id="prospect-phone"
                  value={prospectPhone}
                  onChange={(e) => setProspectPhone(e.target.value)}
                  placeholder="+1 555-123-4567"
                  data-testid="input-prospect-phone"
                />
              </div>
              <div>
                <Label htmlFor="prospect-email">Email (optional)</Label>
                <Input
                  id="prospect-email"
                  type="email"
                  value={prospectEmail}
                  onChange={(e) => setProspectEmail(e.target.value)}
                  placeholder="john@example.com"
                  data-testid="input-prospect-email"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                className="flex-1"
                onClick={() => {
                  if (!prospectName.trim() || !prospectPhone.trim() || !bookingSlotStart || !bookingSlotEnd || !bookingUnitId) {
                    toast.error("Please enter prospect name and phone number");
                    return;
                  }
                  createManualBookingMutation.mutate({
                    unitId: bookingUnitId,
                    startTimeUtc: bookingSlotStart.toISOString(),
                    endTimeUtc: bookingSlotEnd.toISOString(),
                    prospectName: prospectName.trim(),
                    prospectPhone: prospectPhone.trim(),
                    prospectEmail: prospectEmail.trim() || undefined,
                  });
                }}
                disabled={createManualBookingMutation.isPending}
                data-testid="button-reserve-appointment"
              >
                {createManualBookingMutation.isPending ? "Reserving..." : "Reserve (10 min hold)"}
              </Button>
              <Button
                variant="outline"
                onClick={() => setBookingDialogOpen(false)}
                data-testid="button-cancel-booking"
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
