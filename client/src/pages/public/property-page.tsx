import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Building2, MapPin, Home, Bed, Bath, Square, ChevronRight, ArrowLeft, User, Calendar, Clock, Check, AlertCircle } from "lucide-react";
import { useState } from "react";

interface PublicAgent {
  id: string;
  name: string;
  role: string;
}

interface PublicUnit {
  id: string;
  unitNumber: string;
  bedrooms: number;
  bathrooms: string;
  sqft: number | null;
  currentRent: number | null;
  headline: string | null;
  photos: string[];
  status: string;
}

interface PublicProperty {
  id: string;
  name: string;
  address: string;
  timezone: string;
  headline: string | null;
  publicDescription: string | null;
  photos: string[];
  agents: PublicAgent[];
  units: PublicUnit[];
}

interface AvailableDay {
  date: string;
  dayOfWeek: string;
  slotCount: number;
}

interface TimeSlot {
  startTime: string;
  endTime: string;
  agentId: string | null;
}

function formatTime(isoString: string, timezone: string): string {
  const d = new Date(isoString);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone });
}

function formatDateLabel(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00Z");
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function TourBookingCalendar({ propertyId, propertyName, timezone }: { propertyId: string; propertyName: string; timezone: string }) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [formData, setFormData] = useState({ name: "", email: "", phone: "" });
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [bookingResult, setBookingResult] = useState<any>(null);

  const { data: availability, isLoading: loadingDays } = useQuery<{ availableDays: AvailableDay[] }>({
    queryKey: ["property-availability", propertyId],
    queryFn: async () => {
      const res = await fetch(`/api/public/properties/${propertyId}/availability`);
      if (!res.ok) throw new Error("Failed to load availability");
      return res.json();
    },
  });

  const { data: daySlots, isLoading: loadingSlots } = useQuery<{ slots: TimeSlot[] }>({
    queryKey: ["property-slots", propertyId, selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/public/properties/${propertyId}/availability?date=${selectedDate}`);
      if (!res.ok) throw new Error("Failed to load time slots");
      return res.json();
    },
    enabled: !!selectedDate,
  });

  const bookTourMutation = useMutation({
    mutationFn: async (data: { startTime: string; prospectName: string; prospectEmail: string; prospectPhone: string }) => {
      const res = await fetch(`/api/public/properties/${propertyId}/book-tour`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Booking failed");
      }
      return res.json();
    },
    onSuccess: (result) => {
      setBookingSuccess(true);
      setBookingResult(result);
    },
  });

  const handleBook = () => {
    if (!selectedSlot || !formData.name || !formData.email || !formData.phone) return;
    bookTourMutation.mutate({
      startTime: selectedSlot.startTime,
      prospectName: formData.name,
      prospectEmail: formData.email,
      prospectPhone: formData.phone,
    });
  };

  if (bookingSuccess) {
    return (
      <Card data-testid="card-booking-success">
        <CardContent className="p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
            <Check className="h-6 w-6 text-green-600" />
          </div>
          <h3 className="font-semibold text-lg mb-1">Tour Booked!</h3>
          <p className="text-sm text-muted-foreground mb-3">
            Your tour at {propertyName} has been scheduled.
          </p>
          {bookingResult?.agentName && (
            <p className="text-sm mb-2">
              <span className="font-medium">Your guide:</span> {bookingResult.agentName}
            </p>
          )}
          {selectedSlot && (
            <p className="text-sm text-muted-foreground">
              {formatDateLabel(selectedDate!)} at {formatTime(selectedSlot.startTime, timezone)}
            </p>
          )}
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => { setBookingSuccess(false); setSelectedSlot(null); setSelectedDate(null); setFormData({ name: "", email: "", phone: "" }); }}
            data-testid="button-book-another"
          >
            Book Another Tour
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="card-tour-booking">
      <CardContent className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">Schedule a Tour</h3>
        </div>

        {loadingDays ? (
          <div className="space-y-2">
            <div className="h-8 bg-muted rounded animate-pulse" />
            <div className="h-8 bg-muted rounded animate-pulse" />
          </div>
        ) : !availability?.availableDays?.length ? (
          <p className="text-sm text-muted-foreground">No tour times available at the moment.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground mb-3">Pick a day:</p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {availability.availableDays.slice(0, 10).map(day => (
                <button
                  key={day.date}
                  onClick={() => { setSelectedDate(day.date); setSelectedSlot(null); }}
                  className={`text-left text-sm p-2 rounded border transition-colors ${
                    selectedDate === day.date
                      ? "border-primary bg-primary/5 text-primary font-medium"
                      : "border-border hover:border-primary/50"
                  }`}
                  data-testid={`button-date-${day.date}`}
                >
                  <div className="font-medium">{formatDateLabel(day.date)}</div>
                  <div className="text-xs text-muted-foreground">{day.slotCount} slots</div>
                </button>
              ))}
            </div>
          </>
        )}

        {selectedDate && (
          <>
            {loadingSlots ? (
              <div className="space-y-2 mb-4">
                <div className="h-8 bg-muted rounded animate-pulse" />
                <div className="h-8 bg-muted rounded animate-pulse" />
              </div>
            ) : !daySlots?.slots?.length ? (
              <p className="text-sm text-muted-foreground mb-4">No slots available for this day.</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground mb-2">
                  <Clock className="h-3.5 w-3.5 inline mr-1" />
                  Pick a time:
                </p>
                <div className="grid grid-cols-2 gap-2 mb-4">
                  {daySlots.slots.map((slot, i) => (
                    <button
                      key={i}
                      onClick={() => setSelectedSlot(slot)}
                      className={`text-sm p-2 rounded border transition-colors ${
                        selectedSlot?.startTime === slot.startTime
                          ? "border-primary bg-primary/5 text-primary font-medium"
                          : "border-border hover:border-primary/50"
                      }`}
                      data-testid={`button-slot-${i}`}
                    >
                      {formatTime(slot.startTime, timezone)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {selectedSlot && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-medium">Your Information</p>
            <div>
              <Label htmlFor="prospect-name" className="text-xs">Full Name</Label>
              <Input
                id="prospect-name"
                placeholder="Jane Doe"
                value={formData.name}
                onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                data-testid="input-prospect-name"
              />
            </div>
            <div>
              <Label htmlFor="prospect-email" className="text-xs">Email</Label>
              <Input
                id="prospect-email"
                type="email"
                placeholder="jane@example.com"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                data-testid="input-prospect-email"
              />
            </div>
            <div>
              <Label htmlFor="prospect-phone" className="text-xs">Phone</Label>
              <Input
                id="prospect-phone"
                type="tel"
                placeholder="(555) 123-4567"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                data-testid="input-prospect-phone"
              />
            </div>

            {bookTourMutation.isError && (
              <div className="flex items-center gap-2 text-destructive text-sm" data-testid="text-booking-error">
                <AlertCircle className="h-4 w-4" />
                <span>{(bookTourMutation.error as Error).message}</span>
              </div>
            )}

            <Button
              className="w-full"
              disabled={!formData.name || !formData.email || !formData.phone || bookTourMutation.isPending}
              onClick={handleBook}
              data-testid="button-book-tour"
            >
              {bookTourMutation.isPending ? "Booking..." : "Book Tour"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function PublicPropertyPage() {
  const { id } = useParams<{ id: string }>();

  const { data: property, isLoading, error } = useQuery<PublicProperty>({
    queryKey: ["public-property", id],
    queryFn: async () => {
      const res = await fetch(`/api/public/properties/${id}`);
      if (!res.ok) throw new Error("Property not found");
      return res.json();
    },
    enabled: !!id,
  });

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

  if (error || !property) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center">
        <Card className="p-12 text-center max-w-md">
          <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium mb-2">Property not found</h3>
          <p className="text-muted-foreground mb-4">This property may no longer be available</p>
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

  const vacantUnits = property.units.filter(u => u.status === "Vacant");

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="bg-white border-b shadow-sm">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/p">
            <span className="hover:text-primary cursor-pointer" data-testid="link-breadcrumb-properties">All Properties</span>
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">{property.name}</span>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-5xl mx-auto">
          <div className="mb-8">
            {property.photos.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {property.photos.map((photo, i) => (
                  <div
                    key={i}
                    className={`rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity ${
                      i === 0 ? "md:col-span-2 md:row-span-2 aspect-video md:aspect-auto" : "aspect-video"
                    }`}
                    onClick={() => window.open(photo, "_blank")}
                  >
                    <img
                      src={photo}
                      alt={`${property.name} - ${i + 1}`}
                      className="w-full h-full object-cover"
                      data-testid={`img-property-photo-${i}`}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-64 bg-gradient-to-br from-primary/20 to-primary/5 rounded-lg flex items-center justify-center">
                <Building2 className="h-24 w-24 text-primary/40" />
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="md:col-span-2">
              <h1 className="text-3xl font-bold mb-2" data-testid="text-property-name">{property.name}</h1>
              <div className="flex items-center text-muted-foreground mb-4">
                <MapPin className="h-5 w-5 mr-2" />
                <span>{property.address}</span>
              </div>

              {property.headline && (
                <p className="text-xl text-muted-foreground mb-4">{property.headline}</p>
              )}

              {property.publicDescription && (
                <div className="prose prose-slate max-w-none mb-8">
                  <p>{property.publicDescription}</p>
                </div>
              )}

              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-semibold">Available Units</h2>
                {vacantUnits.length > 0 && (
                  <Badge variant="secondary" className="text-sm">
                    {vacantUnits.length} {vacantUnits.length === 1 ? "unit" : "units"} available
                  </Badge>
                )}
              </div>

              {vacantUnits.length > 0 ? (
                <div className="grid gap-4">
                  {vacantUnits.map(unit => (
                    <Link key={unit.id} href={`/p/${property.id}/units/${unit.id}`}>
                      <Card className="cursor-pointer hover:shadow-md transition-shadow group" data-testid={`card-unit-${unit.id}`}>
                        <CardContent className="p-0">
                          <div className="flex">
                            <div className="w-32 h-32 bg-gradient-to-br from-primary/10 to-primary/5 flex items-center justify-center flex-shrink-0 rounded-l-lg overflow-hidden">
                              {unit.photos.length > 0 ? (
                                <img src={unit.photos[0]} alt={unit.unitNumber} className="w-full h-full object-cover" />
                              ) : (
                                <Home className="h-8 w-8 text-primary/40" />
                              )}
                            </div>
                            <div className="flex-1 p-4 flex items-center justify-between min-w-0">
                              <div className="min-w-0">
                                <h3 className="font-semibold group-hover:text-primary transition-colors">
                                  Unit {unit.unitNumber}
                                </h3>
                                <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                                  <span className="flex items-center gap-1">
                                    <Bed className="h-4 w-4" /> {unit.bedrooms} bed
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <Bath className="h-4 w-4" /> {unit.bathrooms} bath
                                  </span>
                                  {unit.sqft && (
                                    <span className="flex items-center gap-1">
                                      <Square className="h-4 w-4" /> {unit.sqft} sqft
                                    </span>
                                  )}
                                </div>
                                {unit.headline && (
                                  <p className="text-sm text-muted-foreground mt-2 truncate">{unit.headline}</p>
                                )}
                              </div>
                              <div className="text-right flex-shrink-0 ml-4">
                                {unit.currentRent && (
                                  <div className="text-lg font-semibold text-primary">
                                    ${unit.currentRent.toLocaleString()}/mo
                                  </div>
                                )}
                                <Badge variant="secondary" className="mt-1">Available</Badge>
                              </div>
                            </div>
                            <div className="flex items-center pr-4">
                              <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  ))}
                </div>
              ) : (
                <Card className="p-8 text-center">
                  <Home className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">No units currently available at this property</p>
                </Card>
              )}
            </div>

            <div className="space-y-6">
              {property.agents && property.agents.length > 0 && (
                <Card data-testid="card-leasing-team">
                  <CardContent className="p-6">
                    <h3 className="font-semibold mb-4">Leasing Team</h3>
                    <div className="space-y-3">
                      {property.agents.map(agent => (
                        <div key={agent.id} className="flex items-center gap-3" data-testid={`agent-${agent.id}`}>
                          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <User className="h-5 w-5 text-primary/60" />
                          </div>
                          <div>
                            <p className="font-medium text-sm">{agent.name}</p>
                            <p className="text-xs text-muted-foreground capitalize">
                              {agent.role === "AGENT" ? "Leasing Agent" : agent.role === "MANAGER" ? "Property Manager" : agent.role}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              <TourBookingCalendar
                propertyId={property.id}
                propertyName={property.name}
                timezone={property.timezone || "America/Chicago"}
              />

              <Card className="sticky top-4">
                <CardContent className="p-6">
                  <h3 className="font-semibold mb-4">Property Details</h3>
                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Location</dt>
                      <dd className="font-medium">{property.address}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Total Units</dt>
                      <dd className="font-medium">{property.units.length}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Available</dt>
                      <dd className="font-medium text-green-700">{vacantUnits.length} units</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t bg-slate-50 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>Powered by Nexus-Lease</p>
        </div>
      </footer>
    </div>
  );
}
