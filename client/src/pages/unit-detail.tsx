import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Calendar, Clock, Lock, Unlock, Plus, Bed, Bath, Square, Home, Tag, User, Phone, Mail, MessageSquare, ExternalLink, Image, X, FileText, Save } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ObjectUploader } from "@/components/ObjectUploader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format, addDays, startOfDay, addHours } from "date-fns";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Unit {
  id: string;
  propertyId: string;
  unitNumber: string;
  status: "Vacant" | "Occupied" | "Notice";
  currentRent: number | null;
  bedrooms: number;
  bathrooms: string;
  sqft: number | null;
  floorPlan: string | null;
  amenities: string[] | null;
  assignedAgentId: string | null;
  photos: string[] | null;
  headline: string | null;
  publicDescription: string | null;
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
  address: string;
  timezone: string;
}

interface AvailabilityEntry {
  id: string;
  unitId: string;
  startTimeUtc: string;
  endTimeUtc: string;
  status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED";
  source: string;
  expiresAtUtc: string | null;
}

interface ActiveNegotiation {
  id: string;
  prospectId: string;
  unitId: string;
  startTimeUtc: string;
  expiresAtUtc: string;
  status: string;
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

function SlotCountdown({ expiresAt, onBreak, testId }: { expiresAt: string; onBreak?: () => void; testId: string }) {
  const { minutes, seconds, expired } = useCountdown(expiresAt);
  
  if (expired) return null;
  
  return (
    <div className="flex flex-col items-center justify-center w-full h-full">
      <span className="text-[10px] font-mono text-accent-foreground font-bold">
        {minutes}:{seconds.toString().padStart(2, "0")}
      </span>
      {onBreak && (
        <button
          onClick={(e) => { e.stopPropagation(); onBreak(); }}
          className="opacity-0 group-hover:opacity-100 transition-opacity mt-0.5"
          title="Break soft lock"
          data-testid={testId}
        >
          <Unlock className="h-3 w-3 text-destructive" />
        </button>
      )}
    </div>
  );
}

export default function UnitDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [selectedDate] = useState(new Date());
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");
  const [blockStartTime, setBlockStartTime] = useState("");
  const [blockEndTime, setBlockEndTime] = useState("");
  const [slotDialogOpen, setSlotDialogOpen] = useState(false);
  const [slotStartTime, setSlotStartTime] = useState("");
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [slotEndTime, setSlotEndTime] = useState("");
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [bookingSlotStart, setBookingSlotStart] = useState<Date | null>(null);
  const [bookingSlotEnd, setBookingSlotEnd] = useState<Date | null>(null);
  const [prospectName, setProspectName] = useState("");
  const [prospectPhone, setProspectPhone] = useState("");
  const [prospectEmail, setProspectEmail] = useState("");
  const [lastCreatedSoftLockId, setLastCreatedSoftLockId] = useState<string | null>(null);
  const [lastCreatedProspectId, setLastCreatedProspectId] = useState<string | null>(null);
  const [selectedSoftLockId, setSelectedSoftLockId] = useState<string | null>(null);
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);

  const { data: unit, isLoading: unitLoading } = useQuery<Unit>({
    queryKey: ["unit", id],
    queryFn: async () => {
      const res = await fetch(`/api/units/${id}`);
      if (!res.ok) throw new Error("Failed to fetch unit");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: property } = useQuery<Property>({
    queryKey: ["property", unit?.propertyId],
    queryFn: async () => {
      const res = await fetch(`/api/properties/${unit?.propertyId}`);
      if (!res.ok) throw new Error("Failed to fetch property");
      return res.json();
    },
    enabled: !!unit?.propertyId,
  });

  const { data: agents } = useQuery<Agent[]>({
    queryKey: ["agents", unit?.propertyId],
    queryFn: async () => {
      const res = await fetch(`/api/agents?propertyId=${unit?.propertyId}`);
      if (!res.ok) throw new Error("Failed to fetch agents");
      return res.json();
    },
    enabled: !!unit?.propertyId,
  });

  const { data: calendarData, refetch: refetchCalendar } = useQuery<{
    availability: AvailabilityEntry[];
    negotiations: ActiveNegotiation[];
  }>({
    queryKey: ["calendar", id, selectedDate.toISOString()],
    queryFn: async () => {
      const startTime = startOfDay(selectedDate).toISOString();
      const endTime = addDays(startOfDay(selectedDate), 14).toISOString();
      const res = await fetch(`/api/calendar/${id}?startTime=${startTime}&endTime=${endTime}`);
      if (!res.ok) throw new Error("Failed to fetch calendar");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: appointments } = useQuery<Appointment[]>({
    queryKey: ["appointments", id],
    queryFn: async () => {
      const res = await fetch(`/api/appointments?unitId=${id}&status=SOFT_LOCK,BOOKED`);
      if (!res.ok) throw new Error("Failed to fetch appointments");
      return res.json();
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const selectedAppointment = appointments?.find(a => a.id === selectedSlotId) || null;

  const [unitHeadline, setUnitHeadline] = useState(unit?.headline || "");
  const [unitDescription, setUnitDescription] = useState(unit?.publicDescription || "");

  useEffect(() => {
    if (unit) {
      setUnitHeadline(unit.headline || "");
      setUnitDescription(unit.publicDescription || "");
    }
  }, [unit]);

  const updatePhotosMutation = useMutation({
    mutationFn: async (photos: string[]) => {
      const res = await fetch(`/api/units/${id}/photos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      if (!res.ok) throw new Error("Failed to update photos");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["unit", id] });
      toast.success("Photos updated");
    },
    onError: () => {
      toast.error("Failed to update photos");
    },
  });

  const updateDetailsMutation = useMutation({
    mutationFn: async (details: { headline?: string | null; publicDescription?: string | null }) => {
      const res = await fetch(`/api/units/${id}/details`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      if (!res.ok) throw new Error("Failed to update details");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["unit", id] });
      toast.success("Unit details updated");
    },
    onError: () => {
      toast.error("Failed to update details");
    },
  });

  const handleSaveUnitDetails = () => {
    updateDetailsMutation.mutate({
      headline: unitHeadline || null,
      publicDescription: unitDescription || null,
    });
  };

  const handlePhotoUploadComplete = async (result: unknown) => {
    const uploadResult = result as { successful?: Array<{ meta?: { objectPath?: string } }> };
    const newPhotos = (uploadResult.successful || [])
      .map((file) => file.meta?.objectPath)
      .filter((path): path is string => !!path);

    if (newPhotos.length > 0) {
      const currentPhotos = unit?.photos || [];
      updatePhotosMutation.mutate([...currentPhotos, ...newPhotos]);
    }
  };

  const handleRemovePhoto = (photoToRemove: string) => {
    const currentPhotos = unit?.photos || [];
    updatePhotosMutation.mutate(currentPhotos.filter((p) => p !== photoToRemove));
  };

  const breakLockMutation = useMutation({
    mutationFn: async (lockId: string) => {
      const res = await fetch(`/api/availability/soft-lock/${lockId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to break lock");
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["softLocks"] });
      toast.success("Soft lock broken successfully");
    },
  });

  const createBlockMutation = useMutation({
    mutationFn: async (data: { unitId: string; startTimeUtc: string; endTimeUtc: string; reason: string }) => {
      const res = await fetch("/api/admin/manual-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create block");
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      setBlockDialogOpen(false);
      setBlockReason("");
      setBlockStartTime("");
      setBlockEndTime("");
      toast.success("Manual block created");
    },
  });

  const assignAgentMutation = useMutation({
    mutationFn: async (agentId: string | null) => {
      const res = await fetch(`/api/units/${id}/agent`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId }),
      });
      if (!res.ok) throw new Error("Failed to assign agent");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["unit", id] });
      queryClient.invalidateQueries({ queryKey: ["units"] });
      toast.success("Agent assignment updated");
    },
  });

  const createSlotMutation = useMutation({
    mutationFn: async (data: { unitId: string; startTimeUtc: string; endTimeUtc: string }) => {
      const res = await fetch("/api/availability/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create slot");
      return res.json();
    },
    onSuccess: () => {
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
      setSlotDialogOpen(false);
      setSlotStartTime("");
      setSlotEndTime("");
      toast.success("Available time slot created");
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
    onSuccess: (data) => {
      setLastCreatedSoftLockId(data.softLockId);
      setLastCreatedProspectId(data.prospectId);
      refetchCalendar();
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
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
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["softLocks"] });
      setAppointmentDialogOpen(false);
      toast.success("Booking confirmed!");
    },
  });

  if (unitLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading unit...</p>
        </div>
      </div>
    );
  }

  if (!unit) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Unit not found.</p>
      </div>
    );
  }

  const days = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(selectedDate), i));
  const hours = Array.from({ length: 10 }, (_, i) => i + 8);

  const getSlotStatus = (day: Date, hour: number) => {
    const slotStart = addHours(startOfDay(day), hour);
    const slotEnd = addHours(slotStart, 1);

    const negotiation = calendarData?.negotiations?.find(n => {
      const nStart = new Date(n.startTimeUtc);
      const nEnd = addHours(nStart, 1);
      return slotStart < nEnd && slotEnd > nStart && new Date(n.expiresAtUtc) > new Date();
    });

    if (negotiation) {
      return { 
        status: "SOFT_LOCK" as const, 
        lockId: negotiation.id,
        slotId: negotiation.id,
        expiresAt: negotiation.expiresAtUtc,
        prospectId: negotiation.prospectId,
      };
    }

    const availability = calendarData?.availability?.find(a => {
      const aStart = new Date(a.startTimeUtc);
      const aEnd = new Date(a.endTimeUtc);
      return slotStart < aEnd && slotEnd > aStart;
    });

    if (availability) {
      if (availability.status === "SOFT_LOCK") {
        return { 
          status: "SOFT_LOCK" as const, 
          lockId: availability.id,
          slotId: availability.id,
          expiresAt: availability.expiresAtUtc,
          prospectId: null,
        };
      }
      return { status: availability.status, slotId: availability.id, lockId: null, expiresAt: null, prospectId: null };
    }

    return { status: "AVAILABLE" as const, slotId: null, lockId: null, expiresAt: null, prospectId: null };
  };

  return (
    <div className="p-8">
      {property && (
        <Link href={`/properties/${property.id}`}>
          <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to {property.name}
          </Button>
        </Link>
      )}

      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-4 mb-2">
            <h1 className="text-3xl font-bold" data-testid="text-unit-number">
              Unit {unit.unitNumber}
            </h1>
            <a href={`/p/${unit.propertyId}/units/${unit.id}`} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" data-testid="button-view-public">
                <ExternalLink className="h-4 w-4 mr-2" />
                View Public Page
              </Button>
            </a>
          </div>
          <div className="flex items-center gap-3 mb-2">
            <Badge 
              variant={unit.status === "Vacant" ? "default" : "secondary"}
              className={unit.status === "Vacant" ? "bg-chart-3 hover:bg-chart-3" : ""}
            >
              {unit.status}
            </Badge>
            {unit.currentRent && (
              <span className="text-muted-foreground">${unit.currentRent}/month</span>
            )}
          </div>
          {property && (
            <p className="text-sm text-muted-foreground" data-testid="unit-address">{property.address}</p>
          )}
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Home className="h-5 w-5" />
            Unit Profile
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50" data-testid="unit-bedrooms">
              <Bed className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm text-muted-foreground">Bedrooms</p>
                <p className="font-semibold">{unit.bedrooms === 0 ? "Studio" : unit.bedrooms}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50" data-testid="unit-bathrooms">
              <Bath className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm text-muted-foreground">Bathrooms</p>
                <p className="font-semibold">{unit.bathrooms}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50" data-testid="unit-sqft">
              <Square className="h-5 w-5 text-primary" />
              <div>
                <p className="text-sm text-muted-foreground">Square Feet</p>
                <p className="font-semibold">{unit.sqft?.toLocaleString() || "N/A"}</p>
              </div>
            </div>
            {unit.floorPlan && (
              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50" data-testid="unit-floorplan">
                <Tag className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-sm text-muted-foreground">Floor Plan</p>
                  <p className="font-semibold">{unit.floorPlan}</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50" data-testid="unit-agent">
            <User className="h-5 w-5 text-primary" />
            <div className="flex-1">
              <p className="text-sm text-muted-foreground mb-1">Assigned Agent</p>
              <Select
                value={unit.assignedAgentId || "none"}
                onValueChange={(value) => assignAgentMutation.mutate(value === "none" ? null : value)}
              >
                <SelectTrigger className="w-full" data-testid="select-agent">
                  <SelectValue placeholder="Select an agent" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No agent assigned</SelectItem>
                  {agents?.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>{agent.firstName} {agent.lastName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="details" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="details" className="flex items-center gap-2" data-testid="tab-unit-detail">
            <FileText className="h-4 w-4" />
            Unit Detail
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
                  onClick={handleSaveUnitDetails}
                  disabled={updateDetailsMutation.isPending}
                  data-testid="button-save-unit-details"
                >
                  <Save className="h-4 w-4 mr-1" />
                  {updateDetailsMutation.isPending ? "Saving..." : "Save"}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="unit-headline">Headline</Label>
                <Input
                  id="unit-headline"
                  placeholder="Eye-catching headline for this unit"
                  value={unitHeadline}
                  onChange={(e) => setUnitHeadline(e.target.value)}
                  data-testid="input-unit-headline"
                />
                <p className="text-xs text-muted-foreground mt-1">A short, attention-grabbing headline shown on the public listing</p>
              </div>
              <div>
                <Label htmlFor="unit-description">Description</Label>
                <Textarea
                  id="unit-description"
                  placeholder="Describe this unit, its features, views, and what makes it special..."
                  value={unitDescription}
                  onChange={(e) => setUnitDescription(e.target.value)}
                  rows={4}
                  data-testid="input-unit-description"
                />
                <p className="text-xs text-muted-foreground mt-1">Detailed description shown on the public unit page</p>
              </div>
            </CardContent>
          </Card>

          {unit.amenities && unit.amenities.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Tag className="h-5 w-5" />
                  Amenities
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2" data-testid="unit-amenities">
                  {unit.amenities.map((amenity, idx) => (
                    <Badge key={idx} variant="outline">{amenity}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Image className="h-5 w-5" />
                  Unit Photos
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
              {unit.photos && unit.photos.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {unit.photos.map((photo, index) => (
                    <div key={index} className="relative group aspect-video bg-muted rounded-lg overflow-hidden">
                      <img
                        src={photo.startsWith("/objects/") ? photo : photo}
                        alt={`Unit photo ${index + 1}`}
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
                  <p className="text-sm">Add photos to showcase this unit on the public page</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calendar" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5" />
                  Availability Calendar
                </CardTitle>
                <div className="flex gap-2">
                  <Dialog open={slotDialogOpen} onOpenChange={setSlotDialogOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm" data-testid="button-add-slot">
                        <Plus className="mr-2 h-4 w-4" />
                        Add Available Slot
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Create Available Time Slot</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 pt-4">
                        <div>
                          <Label>Start Time</Label>
                          <Input
                            type="datetime-local"
                            value={slotStartTime}
                            onChange={(e) => setSlotStartTime(e.target.value)}
                            data-testid="input-slot-start"
                          />
                        </div>
                        <div>
                          <Label>End Time</Label>
                          <Input
                            type="datetime-local"
                            value={slotEndTime}
                            onChange={(e) => setSlotEndTime(e.target.value)}
                            data-testid="input-slot-end"
                          />
                        </div>
                        <Button
                          className="w-full"
                          onClick={() => {
                            if (!slotStartTime || !slotEndTime) {
                              toast.error("Please fill all fields");
                              return;
                            }
                            createSlotMutation.mutate({
                              unitId: unit.id,
                              startTimeUtc: new Date(slotStartTime).toISOString(),
                              endTimeUtc: new Date(slotEndTime).toISOString(),
                            });
                          }}
                          disabled={createSlotMutation.isPending}
                          data-testid="button-create-slot"
                        >
                          {createSlotMutation.isPending ? "Creating..." : "Create Slot"}
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>

                  <Dialog open={blockDialogOpen} onOpenChange={setBlockDialogOpen}>
                    <DialogTrigger asChild>
                      <Button variant="destructive" size="sm" data-testid="button-add-block">
                        <Plus className="mr-2 h-4 w-4" />
                        Add Block
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Create Manual Block</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 pt-4">
                        <div>
                          <Label>Start Time</Label>
                          <Input
                            type="datetime-local"
                            value={blockStartTime}
                            onChange={(e) => setBlockStartTime(e.target.value)}
                            data-testid="input-block-start"
                          />
                        </div>
                        <div>
                          <Label>End Time</Label>
                          <Input
                            type="datetime-local"
                            value={blockEndTime}
                            onChange={(e) => setBlockEndTime(e.target.value)}
                            data-testid="input-block-end"
                          />
                        </div>
                        <div>
                          <Label>Reason</Label>
                          <Input
                            value={blockReason}
                            onChange={(e) => setBlockReason(e.target.value)}
                            placeholder="Maintenance, inspection, etc."
                            data-testid="input-block-reason"
                          />
                        </div>
                        <Button
                          className="w-full"
                          onClick={() => {
                            if (!blockStartTime || !blockEndTime || !blockReason) {
                              toast.error("Please fill all fields");
                              return;
                            }
                            createBlockMutation.mutate({
                              unitId: unit.id,
                              startTimeUtc: new Date(blockStartTime).toISOString(),
                              endTimeUtc: new Date(blockEndTime).toISOString(),
                              reason: blockReason,
                            });
                          }}
                          disabled={createBlockMutation.isPending}
                          data-testid="button-create-block"
                        >
                          {createBlockMutation.isPending ? "Creating..." : "Create Block"}
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
              <div className="flex gap-4 mt-2 flex-wrap">
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-3 rounded bg-chart-3"></div>
                  <span className="text-muted-foreground">Available</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-3 rounded bg-accent opacity-60" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.3) 2px, rgba(0,0,0,0.3) 4px)" }}></div>
                  <span className="text-muted-foreground">Soft Lock (Negotiating)</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-3 rounded bg-primary"></div>
                  <span className="text-muted-foreground">Booked</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <div className="h-3 w-3 rounded bg-destructive"></div>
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
                        const slot = getSlotStatus(day, hour);
                        const slotStart = addHours(startOfDay(day), hour);
                        const slotEnd = addHours(slotStart, 1);
                        return (
                          <div
                            key={dayIdx}
                            onClick={() => {
                              if (slot.status === "AVAILABLE") {
                                setBookingSlotStart(slotStart);
                                setBookingSlotEnd(slotEnd);
                                setProspectName("");
                                setProspectPhone("");
                                setProspectEmail("");
                                setBookingDialogOpen(true);
                              } else if ((slot.status === "BOOKED" || slot.status === "SOFT_LOCK") && slot.slotId) {
                                setSelectedSlotId(slot.slotId);
                                setSelectedSoftLockId(slot.lockId);
                                setSelectedProspectId(slot.prospectId);
                                setAppointmentDialogOpen(true);
                              }
                            }}
                            className={`h-8 rounded cursor-pointer transition-all flex items-center justify-center group relative ${
                              slot.status === "AVAILABLE" ? "bg-chart-3/20 hover:bg-chart-3/40" :
                              slot.status === "SOFT_LOCK" ? "bg-accent/40 hover:bg-accent/60" :
                              slot.status === "BOOKED" ? "bg-primary/60 hover:bg-primary/80" :
                              "bg-destructive/60"
                            }`}
                            style={slot.status === "SOFT_LOCK" ? {
                              backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(0,0,0,0.15) 3px, rgba(0,0,0,0.15) 6px)"
                            } : {}}
                            data-testid={`slot-${format(day, "yyyy-MM-dd")}-${hour}`}
                          >
                            {slot.status === "SOFT_LOCK" && slot.expiresAt && (
                              <SlotCountdown 
                                expiresAt={slot.expiresAt} 
                                onBreak={slot.lockId ? () => breakLockMutation.mutate(slot.lockId!) : undefined}
                                testId={`button-break-slot-lock-${format(day, "yyyy-MM-dd")}-${hour}`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {calendarData?.negotiations && calendarData.negotiations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-5 w-5" />
                  Active Soft Locks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {calendarData.negotiations.map((nego) => {
                    const expiresAt = new Date(nego.expiresAtUtc);
                    const isExpired = expiresAt < new Date();

                    return (
                      <div
                        key={nego.id}
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          isExpired ? "border-muted opacity-50" : "border-accent/50 bg-accent/10"
                        }`}
                        data-testid={`negotiation-${nego.id}`}
                      >
                        <div>
                          <p className="font-medium">{nego.prospectId}</p>
                          <p className="text-sm text-muted-foreground">
                            {format(new Date(nego.startTimeUtc), "MMM d, yyyy h:mm a")}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {!isExpired && <CountdownBadge expiresAt={nego.expiresAtUtc} />}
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
                <p className="text-sm text-muted-foreground mb-1">Date & Time</p>
                <p className="font-semibold">
                  {format(new Date(selectedAppointment.startTimeUtc), "EEEE, MMM d, yyyy")}
                </p>
                <p className="text-sm">
                  {format(new Date(selectedAppointment.startTimeUtc), "h:mm a")} - {format(new Date(selectedAppointment.endTimeUtc), "h:mm a")}
                </p>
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
            {bookingSlotStart && bookingSlotEnd && (
              <div className="p-3 rounded-lg bg-muted/50">
                <p className="text-sm text-muted-foreground mb-1">Time Slot</p>
                <p className="font-semibold">
                  {format(bookingSlotStart, "EEEE, MMM d, yyyy")}
                </p>
                <p className="text-sm">
                  {format(bookingSlotStart, "h:mm a")} - {format(bookingSlotEnd, "h:mm a")}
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
                  if (!prospectName.trim() || !prospectPhone.trim() || !bookingSlotStart || !bookingSlotEnd || !id) {
                    toast.error("Please enter prospect name and phone number");
                    return;
                  }
                  createManualBookingMutation.mutate({
                    unitId: id,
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
