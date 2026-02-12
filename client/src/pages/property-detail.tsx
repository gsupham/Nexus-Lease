import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Calendar, ChevronRight, Home, Users, MapPin, Clock, User, Phone, Mail, MessageSquare, Image, X, Plus, ExternalLink, FileText, Save, Eye, EyeOff } from "lucide-react";
import { addDays, startOfDay } from "date-fns";
import { localTimeToUtc, getDayInTimezone, formatTimeInTimezone, formatFullDateInTimezone, formatInTimezone, timezoneAbbreviation, getLocalDateString } from "@/lib/timezone";
import { ObjectUploader } from "@/components/ObjectUploader";
import { toast } from "sonner";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
  photos: string[] | null;
  headline: string | null;
  publicDescription: string | null;
  isPublished: string;
}

interface Unit {
  id: string;
  propertyId: string;
  unitNumber: string;
  status: "Vacant" | "Occupied" | "Notice";
  currentRent: number | null;
}

interface Agent {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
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
}

interface AvailabilityEntry {
  id: string;
  propertyId: string;
  agentId: string | null;
  unitId: string | null;
  startTimeUtc: string;
  endTimeUtc: string;
  status: "AVAILABLE" | "BOOKED" | "PMS_BLOCKED";
  source: string;
}

const AGENT_COLORS = [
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

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [visibleAgents, setVisibleAgents] = useState<Set<string>>(new Set());
  const [agentColorMap, setAgentColorMap] = useState<Record<string, typeof AGENT_COLORS[0]>>({});
  const [selectedDate] = useState(new Date());
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [bookingSlotStart, setBookingSlotStart] = useState<Date | null>(null);
  const [bookingSlotEnd, setBookingSlotEnd] = useState<Date | null>(null);
  const [prospectName, setProspectName] = useState("");
  const [prospectPhone, setProspectPhone] = useState("");
  const [prospectEmail, setProspectEmail] = useState("");

  const { data: property, isLoading: propertyLoading } = useQuery<Property>({
    queryKey: ["property", id],
    queryFn: async () => {
      const res = await fetch(`/api/properties/${id}`);
      if (!res.ok) throw new Error("Failed to fetch property");
      return res.json();
    },
  });

  const { data: units } = useQuery<Unit[]>({
    queryKey: ["units", id],
    queryFn: async () => {
      const res = await fetch(`/api/units?propertyId=${id}`);
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: agents } = useQuery<Agent[]>({
    queryKey: ["agents", id],
    queryFn: async () => {
      const res = await fetch(`/api/agents?propertyId=${id}`);
      if (!res.ok) throw new Error("Failed to fetch agents");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: calendarData, refetch: refetchCalendar } = useQuery<{
    availability: AvailabilityEntry[];
  }>({
    queryKey: ["propertyCalendar", id, selectedDate.toISOString()],
    queryFn: async () => {
      const startTime = startOfDay(selectedDate).toISOString();
      const endTime = addDays(startOfDay(selectedDate), 14).toISOString();
      const res = await fetch(`/api/calendar/property/${id}?startTime=${startTime}&endTime=${endTime}`);
      if (!res.ok) throw new Error("Failed to fetch property calendar");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: appointments } = useQuery<Appointment[]>({
    queryKey: ["appointments", "property", id],
    queryFn: async () => {
      const res = await fetch(`/api/appointments?propertyId=${id}&status=BOOKED`);
      if (!res.ok) throw new Error("Failed to fetch appointments");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const selectedAppointment = appointments?.find(a => a.id === selectedSlotId) || null;

  useEffect(() => {
    if (agents && agents.length > 0) {
      const newColorMap: Record<string, typeof AGENT_COLORS[0]> = {};
      agents.forEach((agent, index) => {
        newColorMap[agent.id] = AGENT_COLORS[index % AGENT_COLORS.length];
      });
      setAgentColorMap(newColorMap);
      setVisibleAgents(prev => {
        if (prev.size === 0) {
          return new Set(agents.map(a => a.id));
        }
        return prev;
      });
    }
  }, [agents]);

  const [headline, setHeadline] = useState(property?.headline || "");
  const [publicDescription, setPublicDescription] = useState(property?.publicDescription || "");

  useEffect(() => {
    if (property) {
      setHeadline(property.headline || "");
      setPublicDescription(property.publicDescription || "");
    }
  }, [property]);

  const updatePhotosMutation = useMutation({
    mutationFn: async (photos: string[]) => {
      const res = await fetch(`/api/properties/${id}/photos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      if (!res.ok) throw new Error("Failed to update photos");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      toast.success("Photos updated");
    },
    onError: () => {
      toast.error("Failed to update photos");
    },
  });

  const updateDetailsMutation = useMutation({
    mutationFn: async (details: { headline?: string | null; publicDescription?: string | null }) => {
      const res = await fetch(`/api/properties/${id}/details`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      if (!res.ok) throw new Error("Failed to update details");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["property", id] });
      toast.success("Property details updated");
    },
    onError: () => {
      toast.error("Failed to update details");
    },
  });

  const createManualBookingMutation = useMutation({
    mutationFn: async (data: { unitId: string; startTimeUtc: string; endTimeUtc: string; prospectName: string; prospectPhone: string; prospectEmail?: string }): Promise<{ success: boolean; prospectId: string; bookingId: string; agentName?: string }> => {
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
      queryClient.invalidateQueries({ queryKey: ["appointments", "property", id] });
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

  const handleSaveDetails = () => {
    updateDetailsMutation.mutate({
      headline: headline || null,
      publicDescription: publicDescription || null,
    });
  };

  const handlePhotoUploadComplete = async (result: unknown) => {
    const uploadResult = result as { successful?: Array<{ meta?: { objectPath?: string } }> };
    const newPhotos = (uploadResult.successful || [])
      .map((file) => file.meta?.objectPath)
      .filter((path): path is string => !!path);

    if (newPhotos.length > 0) {
      const currentPhotos = property?.photos || [];
      updatePhotosMutation.mutate([...currentPhotos, ...newPhotos]);
    }
  };

  const handleRemovePhoto = (photoToRemove: string) => {
    const currentPhotos = property?.photos || [];
    updatePhotosMutation.mutate(currentPhotos.filter((p) => p !== photoToRemove));
  };

  const toggleAgent = (agentId: string) => {
    setVisibleAgents(prev => {
      const next = new Set(prev);
      if (next.has(agentId)) {
        next.delete(agentId);
      } else {
        next.add(agentId);
      }
      return next;
    });
  };

  const toggleAllAgents = () => {
    if (!agents) return;
    if (visibleAgents.size === agents.length) {
      setVisibleAgents(new Set());
    } else {
      setVisibleAgents(new Set(agents.map(a => a.id)));
    }
  };

  if (propertyLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading property...</p>
        </div>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Property not found.</p>
      </div>
    );
  }

  const vacantUnits = units?.filter(u => u.status === "Vacant") || [];
  const occupiedUnits = units?.filter(u => u.status === "Occupied") || [];
  const noticeUnits = units?.filter(u => u.status === "Notice") || [];

  const days = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(selectedDate), i));
  const hours = Array.from({ length: 10 }, (_, i) => i + 8);

  const getSlotUnits = (day: Date, hour: number) => {
    const dayInfo = getDayInTimezone(day, property.timezone);
    const slotStart = localTimeToUtc(dayInfo.year, dayInfo.month, dayInfo.day, hour, 0, property.timezone);
    const slotEnd = new Date(slotStart.getTime() + 3600000);

    const results: Array<{
      unitId: string;
      unitNumber: string;
      status: "AVAILABLE" | "BOOKED" | "PMS_BLOCKED";
      slotId: string | null;
    }> = [];

    if (!units || !calendarData) return results;

    for (const unit of units) {
      if (!visibleUnits.has(unit.id)) continue;

      const availability = calendarData.availability?.find(a => {
        if (a.unitId !== unit.id) return false;
        const aStart = new Date(a.startTimeUtc);
        const aEnd = new Date(a.endTimeUtc);
        return slotStart < aEnd && slotEnd > aStart;
      });

      if (availability) {
        results.push({
          unitId: unit.id,
          unitNumber: unit.unitNumber,
          status: availability.status,
          slotId: availability.id,
        });
      }
    }

    return results;
  };

  const getStatusStyle = (status: string, unitId: string) => {
    const color = unitColorMap[unitId];
    if (!color) return "bg-muted";
    switch (status) {
      case "AVAILABLE": return color.bgLight;
      case "BOOKED": return color.bgStrong;
      case "PMS_BLOCKED": return "bg-destructive/60";
      default: return "bg-muted";
    }
  };

  return (
    <div className="p-8">
      <Link href="/properties">
        <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Properties
        </Button>
      </Link>

      <div className="flex items-center justify-between mb-4">
        <h1 className="text-3xl font-bold" data-testid="text-property-name">{property.name}</h1>
        <a href={`/p/${property.id}`} target="_blank" rel="noopener noreferrer">
          <Button variant="outline" size="sm" data-testid="button-view-public">
            <ExternalLink className="h-4 w-4 mr-2" />
            View Public Page
          </Button>
        </a>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-start gap-3" data-testid="property-address">
              <MapPin className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm text-muted-foreground">Address</p>
                <p className="font-medium">{property.address}</p>
              </div>
            </div>
            <div className="flex items-start gap-3" data-testid="property-timezone">
              <Clock className="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <p className="text-sm text-muted-foreground">Timezone</p>
                <p className="font-medium">{property.timezone.replace("America/", "").replace("_", " ")}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {agents && agents.length > 0 && (
        <Card className="mb-4" data-testid="section-leasing-agents-relocated">
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground mb-3 flex items-center gap-2">
              <Users className="h-4 w-4" />
              Leasing Team
            </p>
            <div className="flex flex-wrap gap-4">
              {agents.map(agent => (
                <div key={agent.id} className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4 text-primary/60" />
                  </div>
                  <div className="text-sm">
                    <p className="font-semibold leading-none">{agent.firstName} {agent.lastName}</p>
                    <p className="text-xs text-muted-foreground mt-1">{agent.email}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Card className="border-chart-3/30">
          <CardContent className="py-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-chart-3">{vacantUnits.length}</p>
              <p className="text-xs text-muted-foreground">Vacant</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-primary/30">
          <CardContent className="py-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-primary">{occupiedUnits.length}</p>
              <p className="text-xs text-muted-foreground">Occupied</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-chart-4/30">
          <CardContent className="py-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-chart-4">{noticeUnits.length}</p>
              <p className="text-xs text-muted-foreground">Notice</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="text-center">
              <p className="text-2xl font-bold">{agents?.length || 0}</p>
              <p className="text-xs text-muted-foreground">Agents</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="details" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="details" className="flex items-center gap-2" data-testid="tab-property-detail">
            <FileText className="h-4 w-4" />
            Property Detail
          </TabsTrigger>
          <TabsTrigger value="units" className="flex items-center gap-2" data-testid="tab-units">
            <Home className="h-4 w-4" />
            Units
          </TabsTrigger>
          <TabsTrigger value="calendar" className="flex items-center gap-2" data-testid="tab-calendar">
            <Calendar className="h-4 w-4" />
            Calendar
          </TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="space-y-6">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <FileText className="h-5 w-5" />
                  Public Listing Content
                </CardTitle>
                <Button
                  size="sm"
                  onClick={handleSaveDetails}
                  disabled={updateDetailsMutation.isPending}
                  data-testid="button-save-details"
                >
                  <Save className="h-4 w-4 mr-1" />
                  {updateDetailsMutation.isPending ? "Saving..." : "Save"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="headline">Headline</Label>
                <Input
                  id="headline"
                  placeholder="Eye-catching headline for this property"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  data-testid="input-headline"
                />
                <p className="text-xs text-muted-foreground mt-1">A short, attention-grabbing headline shown on the public listing</p>
              </div>
              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe the property, its features, neighborhood, and what makes it special..."
                  value={publicDescription}
                  onChange={(e) => setPublicDescription(e.target.value)}
                  rows={4}
                  data-testid="input-description"
                />
                <p className="text-xs text-muted-foreground mt-1">Detailed description shown on the public property page</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Image className="h-5 w-5" />
                  Property Photos
                </CardTitle>
                <ObjectUploader
                  maxNumberOfFiles={10}
                  maxFileSize={10485760}
                  onGetUploadParameters={async (file) => {
                    const res = await fetch("/api/uploads/request-url", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        name: file.name,
                        size: file.size,
                        contentType: file.type,
                      }),
                    });
                    const { uploadURL, objectPath } = await res.json();
                    file.meta = { ...file.meta, objectPath };
                    return {
                      method: "PUT" as const,
                      url: uploadURL,
                      headers: { "Content-Type": file.type || "application/octet-stream" },
                    };
                  }}
                  onComplete={handlePhotoUploadComplete}
                  buttonClassName="h-8"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Add Photos
                </ObjectUploader>
              </div>
            </CardHeader>
            <CardContent>
              {property.photos && property.photos.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {property.photos.map((photo, index) => (
                    <div key={index} className="relative group aspect-video bg-muted rounded-lg overflow-hidden">
                      <img
                        src={photo.startsWith("/objects/") ? photo : photo}
                        alt={`Property photo ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        onClick={() => handleRemovePhoto(photo)}
                        className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                        data-testid={`button-remove-photo-${index}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Image className="h-12 w-12 mx-auto mb-2 opacity-30" />
                  <p>No photos uploaded yet</p>
                  <p className="text-sm">Add photos to showcase this property on the public page</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="units" className="space-y-6">
          <div>
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <Home className="h-5 w-5" />
              Units
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {units?.map(unit => (
                <Link key={unit.id} href={`/units/${unit.id}`}>
                  <Card
                    className="hover:border-primary/40 transition-all cursor-pointer group"
                    data-testid={`card-unit-${unit.id}`}
                  >
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className={`h-3 w-3 rounded-full ${
                            unit.status === "Vacant" ? "bg-chart-3" :
                            unit.status === "Occupied" ? "bg-primary" :
                            "bg-chart-4"
                          }`} />
                          <div>
                            <p className="font-semibold group-hover:text-primary transition-colors">
                              Unit {unit.unitNumber}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {unit.currentRent ? `$${unit.currentRent}/mo` : "—"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={unit.status === "Vacant" ? "default" : "secondary"}
                            className={unit.status === "Vacant" ? "bg-chart-3 hover:bg-chart-3" : ""}
                          >
                            {unit.status}
                          </Badge>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>

          {/* Units Grid removed from here */}
        </TabsContent>

        <TabsContent value="calendar" className="space-y-6">
          <div className="flex gap-6">
            <Card className="w-56 shrink-0">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">Unit Calendars</CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={toggleAllUnits}
                    data-testid="button-toggle-all-units"
                  >
                    {visibleUnits.size === (units?.length || 0) ? (
                      <><EyeOff className="h-3 w-3 mr-1" /> Hide All</>
                    ) : (
                      <><Eye className="h-3 w-3 mr-1" /> Show All</>
                    )}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-1">
                {units?.map(unit => {
                  const color = unitColorMap[unit.id];
                  const isVisible = visibleUnits.has(unit.id);
                  return (
                    <label
                      key={unit.id}
                      className={`flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors hover:bg-muted/50 ${!isVisible ? "opacity-40" : ""}`}
                      data-testid={`toggle-unit-${unit.id}`}
                    >
                      <Checkbox
                        checked={isVisible}
                        onCheckedChange={() => toggleUnit(unit.id)}
                      />
                      <div className={`h-3 w-3 rounded-full shrink-0 ${color?.dot || "bg-muted"}`} />
                      <span className="text-sm font-medium truncate">Unit {unit.unitNumber}</span>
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
                    Building Calendar ({timezoneAbbreviation(property.timezone)})
                  </CardTitle>
                  <div className="flex gap-4 mt-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm">
                      <div className="h-3 w-8 rounded opacity-20 bg-foreground"></div>
                      <span className="text-muted-foreground">Available</span>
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
                            <div className="font-semibold">{formatInTimezone(day, property.timezone, { weekday: 'short' })}</div>
                            <div>{formatInTimezone(day, property.timezone, { month: 'short', day: 'numeric' })}</div>
                          </div>
                        ))}
                      </div>

                      {hours.map((hour) => (
                        <div key={hour} className="grid grid-cols-[60px_repeat(14,1fr)] gap-1 mb-1">
                          <div className="text-xs text-muted-foreground text-right pr-2 pt-1">
                            {hour}:00
                          </div>
                          {days.map((day, dayIdx) => {
                            const slotUnits = getSlotUnits(day, hour);
                            const dayInfo = getDayInTimezone(day, property.timezone);
                            const slotStart = localTimeToUtc(dayInfo.year, dayInfo.month, dayInfo.day, hour, 0, property.timezone);
                            const slotEnd = new Date(slotStart.getTime() + 3600000);
                            const hasActivity = slotUnits.length > 0;

                            if (!hasActivity) {
                              return (
                                <div
                                  key={dayIdx}
                                  className="h-8 rounded bg-muted/30"
                                  data-testid={`slot-${getLocalDateString(day, property.timezone)}-${hour}`}
                                />
                              );
                            }

                            if (slotUnits.length === 1) {
                              const entry = slotUnits[0];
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
                                    } else if (entry.status === "BOOKED" && entry.slotId) {
                                      setSelectedSlotId(entry.slotId);
                                      setAppointmentDialogOpen(true);
                                    }
                                  }}
                                  className={`h-8 rounded cursor-pointer transition-all flex items-center justify-center group ${getStatusStyle(entry.status, entry.unitId)} hover:opacity-80`}
                                  title={`Unit ${entry.unitNumber} - ${entry.status}`}
                                  data-testid={`slot-${getLocalDateString(day, property.timezone)}-${hour}`}
                                >
                                  <span className="text-[9px] font-bold opacity-70">{entry.unitNumber}</span>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={dayIdx}
                                className="h-8 rounded flex gap-[1px] overflow-hidden"
                                data-testid={`slot-${getLocalDateString(day, property.timezone)}-${hour}`}
                              >
                                {slotUnits.map((entry) => (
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
                                      } else if (entry.status === "BOOKED" && entry.slotId) {
                                        setSelectedSlotId(entry.slotId);
                                        setAppointmentDialogOpen(true);
                                      }
                                    }}
                                    className={`flex-1 cursor-pointer transition-all flex items-center justify-center group ${getStatusStyle(entry.status, entry.unitId)} hover:opacity-80`}
                                    title={`Unit ${entry.unitNumber} - ${entry.status}`}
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

            </div>
          </div>
        </TabsContent>
      </Tabs>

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
                <p className="text-sm text-muted-foreground mb-1">Date & Time ({timezoneAbbreviation(property.timezone)})</p>
                <p className="font-semibold">
                  {formatFullDateInTimezone(selectedAppointment.startTimeUtc, property.timezone)}
                </p>
                <p className="text-sm">
                  {formatTimeInTimezone(selectedAppointment.startTimeUtc, property.timezone)} - {formatTimeInTimezone(selectedAppointment.endTimeUtc, property.timezone)}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">Unit</p>
                <p className="font-semibold">Unit {selectedAppointment.unitNumber}</p>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant="default">Confirmed</Badge>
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

              <div className="pt-2 border-t">
                <Link href={`/units/${selectedAppointment.unitId}`}>
                  <Button variant="outline" className="w-full" data-testid="button-goto-unit">
                    <Home className="mr-2 h-4 w-4" />
                    Go to Unit {selectedAppointment.unitNumber}
                    <ExternalLink className="ml-2 h-3 w-3" />
                  </Button>
                </Link>
              </div>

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
                <p className="text-sm text-muted-foreground mb-1">Time Slot ({timezoneAbbreviation(property.timezone)})</p>
                <p className="font-semibold">
                  {formatFullDateInTimezone(bookingSlotStart, property.timezone)}
                </p>
                <p className="text-sm">
                  {formatTimeInTimezone(bookingSlotStart, property.timezone)} - {formatTimeInTimezone(bookingSlotEnd, property.timezone)}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Unit {units?.find(u => u.id === bookingUnitId)?.unitNumber || "?"}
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
