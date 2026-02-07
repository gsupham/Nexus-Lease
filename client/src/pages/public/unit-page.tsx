import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Building2, MapPin, Home, Bed, Bath, Square, ArrowLeft, Check, Calendar, ExternalLink, Clock, CheckCircle2, AlertCircle } from "lucide-react";

interface PublicUnitProperty {
  id: string;
  name: string;
  address: string;
  timezone: string;
}

interface PublicUnit {
  id: string;
  unitNumber: string;
  bedrooms: number;
  bathrooms: string;
  sqft: number | null;
  currentRent: number | null;
  floorPlan: string | null;
  amenities: string[];
  headline: string | null;
  publicDescription: string | null;
  photos: string[];
  virtualTourUrl: string | null;
  status: string;
  property: PublicUnitProperty | null;
}

interface AvailabilitySlot {
  id: string;
  startTimeUtc: string;
  endTimeUtc: string;
}

function formatSlotDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatSlotTime(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function groupSlotsByDate(slots: AvailabilitySlot[]): Record<string, AvailabilitySlot[]> {
  const groups: Record<string, AvailabilitySlot[]> = {};
  for (const slot of slots) {
    const dateKey = new Date(slot.startTimeUtc).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    if (!groups[dateKey]) groups[dateKey] = [];
    groups[dateKey].push(slot);
  }
  return groups;
}

export default function PublicUnitPage() {
  const { propertyId, unitId } = useParams<{ propertyId: string; unitId: string }>();
  const [showScheduleDialog, setShowScheduleDialog] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [prospectName, setProspectName] = useState("");
  const [prospectPhone, setProspectPhone] = useState("");
  const [prospectEmail, setProspectEmail] = useState("");
  const [bookingComplete, setBookingComplete] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const { data: unit, isLoading, error } = useQuery<PublicUnit>({
    queryKey: ["public-unit", unitId],
    queryFn: async () => {
      const res = await fetch(`/api/public/units/${unitId}`);
      if (!res.ok) throw new Error("Unit not found");
      return res.json();
    },
    enabled: !!unitId,
  });

  const { data: availability } = useQuery<AvailabilitySlot[]>({
    queryKey: ["public-unit-availability", unitId],
    queryFn: async () => {
      const res = await fetch(`/api/public/units/${unitId}/availability`);
      if (!res.ok) throw new Error("Failed to fetch availability");
      return res.json();
    },
    enabled: !!unitId,
  });

  const bookTourMutation = useMutation({
    mutationFn: async (data: { startTime: string; prospectName: string; prospectPhone: string; prospectEmail: string }) => {
      const res = await fetch(`/api/public/units/${unitId}/book-tour`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to book tour");
      }
      return res.json();
    },
    onSuccess: () => {
      setBookingComplete(true);
      setBookingError(null);
    },
    onError: (err: Error) => {
      setBookingError(err.message);
    },
  });

  const groupedSlots = useMemo(() => {
    if (!availability) return {};
    return groupSlotsByDate(availability);
  }, [availability]);

  const handleBookTour = () => {
    if (!selectedSlot) return;
    setBookingError(null);
    bookTourMutation.mutate({
      startTime: selectedSlot.startTimeUtc,
      prospectName,
      prospectPhone,
      prospectEmail,
    });
  };

  const resetDialog = () => {
    setShowScheduleDialog(false);
    setSelectedSlot(null);
    setProspectName("");
    setProspectPhone("");
    setProspectEmail("");
    setBookingComplete(false);
    setBookingError(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
        <div className="container mx-auto px-4 py-12">
          <div className="animate-pulse">
            <div className="h-8 bg-muted rounded w-1/3 mb-4" />
            <div className="h-64 bg-muted rounded mb-8" />
            <div className="h-4 bg-muted rounded w-2/3 mb-2" />
            <div className="h-4 bg-muted rounded w-1/2" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !unit) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center">
        <Card className="p-12 text-center max-w-md">
          <Home className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium mb-2">Unit not found</h3>
          <p className="text-muted-foreground mb-4">This unit may no longer be available</p>
          <Link href="/p">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to properties
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="bg-white border-b shadow-sm">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/p">
            <span className="hover:text-primary cursor-pointer" data-testid="link-breadcrumb-properties">All Properties</span>
          </Link>
          <span>/</span>
          <Link href={`/p/${propertyId}`}>
            <span className="hover:text-primary cursor-pointer" data-testid="link-breadcrumb-property">{unit.property?.name || "Property"}</span>
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">Unit {unit.unitNumber}</span>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-5xl mx-auto">
          <div className="mb-8">
            {unit.photos.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-3">
                {unit.photos.map((photo, i) => (
                  <div
                    key={i}
                    className={`rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity ${
                      i === 0 ? "md:col-span-2 md:row-span-2 h-80" : "h-38 aspect-video md:aspect-auto"
                    }`}
                    onClick={() => window.open(photo, "_blank")}
                  >
                    <img
                      src={photo}
                      alt={`Unit ${unit.unitNumber} - ${i + 1}`}
                      className="w-full h-full object-cover"
                      data-testid={`img-unit-photo-${i}`}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-64 bg-gradient-to-br from-primary/20 to-primary/5 rounded-lg flex items-center justify-center">
                <Home className="h-24 w-24 text-primary/40" />
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="md:col-span-2">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h1 className="text-3xl font-bold" data-testid="text-unit-number">Unit {unit.unitNumber}</h1>
                  {unit.property && (
                    <div className="flex items-center text-muted-foreground mt-1">
                      <MapPin className="h-4 w-4 mr-1" />
                      <span>{unit.property.name} - {unit.property.address}</span>
                    </div>
                  )}
                </div>
                <Badge variant={unit.status === "Vacant" ? "default" : "secondary"}>
                  {unit.status === "Vacant" ? "Available" : unit.status}
                </Badge>
              </div>

              <div className="flex items-center gap-6 text-lg mb-6">
                <span className="flex items-center gap-2">
                  <Bed className="h-5 w-5 text-muted-foreground" /> {unit.bedrooms} bed
                </span>
                <span className="flex items-center gap-2">
                  <Bath className="h-5 w-5 text-muted-foreground" /> {unit.bathrooms} bath
                </span>
                {unit.sqft && (
                  <span className="flex items-center gap-2">
                    <Square className="h-5 w-5 text-muted-foreground" /> {unit.sqft.toLocaleString()} sqft
                  </span>
                )}
              </div>

              {unit.headline && (
                <p className="text-xl text-muted-foreground mb-4">{unit.headline}</p>
              )}

              {unit.publicDescription && (
                <div className="prose prose-slate max-w-none mb-8">
                  <p>{unit.publicDescription}</p>
                </div>
              )}

              {unit.amenities && unit.amenities.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-lg font-semibold mb-3">Amenities</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {unit.amenities.map((amenity, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <Check className="h-4 w-4 text-green-600" />
                        <span>{amenity}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {unit.virtualTourUrl && (
                <div className="mb-8">
                  <a href={unit.virtualTourUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" data-testid="button-virtual-tour">
                      <ExternalLink className="h-4 w-4 mr-2" />
                      View Virtual Tour
                    </Button>
                  </a>
                </div>
              )}
            </div>

            <div>
              <Card className="sticky top-4">
                <CardContent className="p-6">
                  {unit.currentRent && (
                    <div className="mb-4">
                      <div className="text-3xl font-bold text-primary">
                        ${unit.currentRent.toLocaleString()}
                        <span className="text-base font-normal text-muted-foreground">/month</span>
                      </div>
                    </div>
                  )}

                  <Button
                    className="w-full mb-4"
                    size="lg"
                    onClick={() => setShowScheduleDialog(true)}
                    data-testid="button-schedule-tour"
                  >
                    <Calendar className="h-4 w-4 mr-2" />
                    Schedule a Tour
                  </Button>

                  <div className="text-sm text-muted-foreground text-center">
                    {availability && availability.length > 0 ? (
                      <p>{availability.length} tour times available</p>
                    ) : (
                      <p>Contact us to schedule</p>
                    )}
                  </div>

                  <hr className="my-4" />

                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Floor Plan</dt>
                      <dd className="font-medium">{unit.floorPlan || "Standard"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Size</dt>
                      <dd className="font-medium">{unit.sqft ? `${unit.sqft.toLocaleString()} sq ft` : "Contact for details"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Bedrooms</dt>
                      <dd className="font-medium">{unit.bedrooms}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Bathrooms</dt>
                      <dd className="font-medium">{unit.bathrooms}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      <Dialog open={showScheduleDialog} onOpenChange={(open) => { if (!open) resetDialog(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {bookingComplete ? (
            <div className="text-center py-6">
              <CheckCircle2 className="h-16 w-16 text-green-600 mx-auto mb-4" />
              <DialogHeader>
                <DialogTitle className="text-2xl">Tour Scheduled!</DialogTitle>
                <DialogDescription className="mt-2">
                  Your tour for Unit {unit.unitNumber} has been reserved. We'll confirm your appointment shortly.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-4 p-4 bg-green-50 rounded-lg text-sm text-green-800">
                <p className="font-medium">
                  {selectedSlot && `${formatSlotDate(selectedSlot.startTimeUtc)} at ${formatSlotTime(selectedSlot.startTimeUtc)}`}
                </p>
                <p className="mt-1">Your time slot is held for 10 minutes while we confirm.</p>
              </div>
              <Button className="mt-6" onClick={resetDialog} data-testid="button-close-booking">
                Done
              </Button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Schedule a Tour</DialogTitle>
                <DialogDescription>
                  Unit {unit.unitNumber} at {unit.property?.name}
                </DialogDescription>
              </DialogHeader>

              {!selectedSlot ? (
                <div className="mt-4">
                  <h4 className="font-medium mb-3 flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    Select a Time
                  </h4>
                  {availability && availability.length > 0 ? (
                    <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                      {Object.entries(groupedSlots).map(([date, slots]) => (
                        <div key={date}>
                          <p className="text-sm font-medium text-muted-foreground mb-2">{date}</p>
                          <div className="grid grid-cols-3 gap-2">
                            {slots.map(slot => (
                              <Button
                                key={slot.id}
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedSlot(slot)}
                                className="text-sm"
                                data-testid={`button-slot-${slot.id}`}
                              >
                                {formatSlotTime(slot.startTimeUtc)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-muted-foreground">
                      <Calendar className="h-10 w-10 mx-auto mb-3 opacity-50" />
                      <p>No tour times are currently available.</p>
                      <p className="text-sm mt-1">Please check back later or contact us directly.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="p-3 bg-primary/5 rounded-lg flex items-center justify-between">
                    <div>
                      <p className="font-medium">{formatSlotDate(selectedSlot.startTimeUtc)}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatSlotTime(selectedSlot.startTimeUtc)} - {formatSlotTime(selectedSlot.endTimeUtc)}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedSlot(null)}>
                      Change
                    </Button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="name">Full Name</Label>
                      <Input
                        id="name"
                        value={prospectName}
                        onChange={e => setProspectName(e.target.value)}
                        placeholder="Your full name"
                        data-testid="input-prospect-name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="phone">Phone Number</Label>
                      <Input
                        id="phone"
                        type="tel"
                        value={prospectPhone}
                        onChange={e => setProspectPhone(e.target.value)}
                        placeholder="(555) 123-4567"
                        data-testid="input-prospect-phone"
                      />
                    </div>
                    <div>
                      <Label htmlFor="email">Email Address</Label>
                      <Input
                        id="email"
                        type="email"
                        value={prospectEmail}
                        onChange={e => setProspectEmail(e.target.value)}
                        placeholder="you@example.com"
                        data-testid="input-prospect-email"
                      />
                    </div>
                  </div>

                  {bookingError && (
                    <div className="p-3 bg-destructive/10 text-destructive rounded-lg flex items-center gap-2 text-sm">
                      <AlertCircle className="h-4 w-4 flex-shrink-0" />
                      {bookingError}
                    </div>
                  )}

                  <Button
                    className="w-full"
                    size="lg"
                    onClick={handleBookTour}
                    disabled={!prospectName || !prospectPhone || !prospectEmail || bookTourMutation.isPending}
                    data-testid="button-confirm-tour"
                  >
                    {bookTourMutation.isPending ? "Booking..." : "Confirm Tour"}
                  </Button>

                  <p className="text-xs text-center text-muted-foreground">
                    By scheduling a tour, you agree to be contacted about this listing.
                  </p>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <footer className="border-t bg-slate-50 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>Powered by Nexus-Lease</p>
        </div>
      </footer>
    </div>
  );
}
