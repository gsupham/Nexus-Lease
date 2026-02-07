import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { MapPin, Home, Bed, Bath, Square, ArrowLeft, Check, Calendar, ExternalLink, Clock, CheckCircle2, AlertCircle } from "lucide-react";

interface PublicUnitProperty { id: string; name: string; address: string; timezone: string; }
interface PublicUnit {
  id: string; unitNumber: string; bedrooms: number; bathrooms: string; sqft: number | null;
  currentRent: number | null; floorPlan: string | null; amenities: string[];
  headline: string | null; publicDescription: string | null; photos: string[];
  virtualTourUrl: string | null; status: string; property: PublicUnitProperty | null;
}
interface AvailabilitySlot { id: string; startTimeUtc: string; endTimeUtc: string; }

function formatSlotDate(dateStr: string): string { return new Date(dateStr).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }
function formatSlotTime(dateStr: string): string { return new Date(dateStr).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }
function groupSlotsByDate(slots: AvailabilitySlot[]): Record<string, AvailabilitySlot[]> {
  const groups: Record<string, AvailabilitySlot[]> = {};
  for (const slot of slots) { const k = formatSlotDate(slot.startTimeUtc); if (!groups[k]) groups[k] = []; groups[k].push(slot); }
  return groups;
}

export default function MinimalUnitPage() {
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
    queryFn: async () => { const res = await fetch(`/api/public/units/${unitId}`); if (!res.ok) throw new Error("Unit not found"); return res.json(); },
    enabled: !!unitId,
  });

  const { data: availability } = useQuery<AvailabilitySlot[]>({
    queryKey: ["public-unit-availability", unitId],
    queryFn: async () => { const res = await fetch(`/api/public/units/${unitId}/availability`); if (!res.ok) throw new Error("Failed"); return res.json(); },
    enabled: !!unitId,
  });

  const bookTourMutation = useMutation({
    mutationFn: async (data: { startTime: string; prospectName: string; prospectPhone: string; prospectEmail: string }) => {
      const res = await fetch(`/api/public/units/${unitId}/book-tour`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || "Failed to book tour"); }
      return res.json();
    },
    onSuccess: () => { setBookingComplete(true); setBookingError(null); },
    onError: (err: Error) => { setBookingError(err.message); },
  });

  const groupedSlots = useMemo(() => availability ? groupSlotsByDate(availability) : {}, [availability]);
  const handleBookTour = () => { if (!selectedSlot) return; setBookingError(null); bookTourMutation.mutate({ startTime: selectedSlot.startTimeUtc, prospectName, prospectPhone, prospectEmail }); };
  const resetDialog = () => { setShowScheduleDialog(false); setSelectedSlot(null); setProspectName(""); setProspectPhone(""); setProspectEmail(""); setBookingComplete(false); setBookingError(null); };

  if (isLoading) return (
    <div className="min-h-screen bg-white"><div className="container mx-auto px-4 py-12 max-w-3xl"><div className="animate-pulse"><div className="h-6 bg-neutral-100 rounded w-1/3 mb-4" /><div className="h-48 bg-neutral-100 rounded" /></div></div></div>
  );

  if (error || !unit) return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <div className="text-center"><p className="text-neutral-400 mb-4">Unit not found</p><Link href="/p"><Button variant="ghost" className="text-sm"><ArrowLeft className="h-4 w-4 mr-1" />Back</Button></Link></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-neutral-400">
          <Link href="/p"><span className="hover:text-black cursor-pointer" data-testid="link-breadcrumb-properties">Properties</span></Link>
          <span>/</span>
          <Link href={`/p/${propertyId}`}><span className="hover:text-black cursor-pointer" data-testid="link-breadcrumb-property">{unit.property?.name || "Property"}</span></Link>
          <span>/</span>
          <span className="text-black">Unit {unit.unitNumber}</span>
        </div>
      </header>

      {unit.photos.length > 0 && (
        <div className="w-full h-72 overflow-hidden">
          <img src={unit.photos[0]} alt={`Unit ${unit.unitNumber}`} className="w-full h-full object-cover" data-testid="img-unit-photo-0" />
        </div>
      )}

      <main className="container mx-auto px-4 py-12">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-3xl font-light" data-testid="text-unit-number">Unit {unit.unitNumber}</h1>
              {unit.property && (
                <div className="flex items-center text-neutral-500 text-sm mt-1">
                  <MapPin className="h-3.5 w-3.5 mr-1" />{unit.property.name} &mdash; {unit.property.address}
                </div>
              )}
            </div>
            {unit.currentRent && <div className="text-2xl font-light">${unit.currentRent.toLocaleString()}<span className="text-sm text-neutral-400">/mo</span></div>}
          </div>

          <div className="flex items-center gap-6 text-sm text-neutral-500 mb-8">
            <span>{unit.bedrooms} bed</span>
            <span>{unit.bathrooms} bath</span>
            {unit.sqft && <span>{unit.sqft.toLocaleString()} sqft</span>}
            <Badge variant={unit.status === "Vacant" ? "outline" : "secondary"} className="text-xs font-normal">
              {unit.status === "Vacant" ? "Available" : unit.status}
            </Badge>
          </div>

          {unit.headline && <p className="text-lg text-neutral-600 mb-4">{unit.headline}</p>}
          {unit.publicDescription && <p className="text-neutral-500 leading-relaxed mb-8">{unit.publicDescription}</p>}

          <Button className="mb-8" onClick={() => setShowScheduleDialog(true)} data-testid="button-schedule-tour">
            <Calendar className="h-4 w-4 mr-2" />Schedule a Tour
          </Button>

          {unit.amenities && unit.amenities.length > 0 && (
            <div className="border-t pt-8 mb-8">
              <h3 className="text-sm font-medium uppercase tracking-wider text-neutral-400 mb-4">Amenities</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {unit.amenities.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-neutral-600"><Check className="h-3.5 w-3.5 text-neutral-400" />{a}</div>
                ))}
              </div>
            </div>
          )}

          <div className="border-t pt-8 grid grid-cols-2 gap-4 text-sm text-neutral-500">
            <div><span className="text-neutral-400">Floor Plan:</span> {unit.floorPlan || "Standard"}</div>
            <div><span className="text-neutral-400">Size:</span> {unit.sqft ? `${unit.sqft.toLocaleString()} sq ft` : "Contact for details"}</div>
          </div>

          {unit.virtualTourUrl && (
            <div className="border-t pt-8 mt-8">
              <a href={unit.virtualTourUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="ghost" className="text-sm" data-testid="button-virtual-tour"><ExternalLink className="h-4 w-4 mr-2" />Virtual Tour</Button>
              </a>
            </div>
          )}
        </div>
      </main>

      <Dialog open={showScheduleDialog} onOpenChange={(open) => { if (!open) resetDialog(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {bookingComplete ? (
            <div className="text-center py-6">
              <CheckCircle2 className="h-12 w-12 text-green-600 mx-auto mb-4" />
              <DialogHeader>
                <DialogTitle className="text-xl font-light">Tour Scheduled</DialogTitle>
                <DialogDescription className="mt-2">Your tour for Unit {unit.unitNumber} has been reserved.</DialogDescription>
              </DialogHeader>
              <div className="mt-4 p-4 bg-neutral-50 rounded text-sm">
                <p className="font-medium">{selectedSlot && `${formatSlotDate(selectedSlot.startTimeUtc)} at ${formatSlotTime(selectedSlot.startTimeUtc)}`}</p>
                <p className="mt-1 text-neutral-500">Held for 10 minutes while we confirm.</p>
              </div>
              <Button variant="ghost" className="mt-6" onClick={resetDialog} data-testid="button-close-booking">Close</Button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="font-light text-xl">Schedule a Tour</DialogTitle>
                <DialogDescription>Unit {unit.unitNumber} at {unit.property?.name}</DialogDescription>
              </DialogHeader>
              {!selectedSlot ? (
                <div className="mt-4">
                  <h4 className="text-sm font-medium mb-3 flex items-center gap-2"><Clock className="h-4 w-4" />Select a Time</h4>
                  {availability && availability.length > 0 ? (
                    <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                      {Object.entries(groupedSlots).map(([date, slots]) => (
                        <div key={date}>
                          <p className="text-xs text-neutral-400 mb-2 uppercase tracking-wider">{date}</p>
                          <div className="grid grid-cols-3 gap-2">
                            {slots.map(slot => (
                              <Button key={slot.id} variant="outline" size="sm" onClick={() => setSelectedSlot(slot)} className="text-sm" data-testid={`button-slot-${slot.id}`}>
                                {formatSlotTime(slot.startTimeUtc)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-neutral-400">
                      <p>No tour times available. Contact us directly.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="p-3 bg-neutral-50 rounded flex items-center justify-between">
                    <div><p className="font-medium text-sm">{formatSlotDate(selectedSlot.startTimeUtc)}</p><p className="text-xs text-neutral-500">{formatSlotTime(selectedSlot.startTimeUtc)} - {formatSlotTime(selectedSlot.endTimeUtc)}</p></div>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedSlot(null)}>Change</Button>
                  </div>
                  <div className="space-y-3">
                    <div><Label htmlFor="name" className="text-sm">Full Name</Label><Input id="name" value={prospectName} onChange={e => setProspectName(e.target.value)} placeholder="Your full name" data-testid="input-prospect-name" /></div>
                    <div><Label htmlFor="phone" className="text-sm">Phone</Label><Input id="phone" type="tel" value={prospectPhone} onChange={e => setProspectPhone(e.target.value)} placeholder="(555) 123-4567" data-testid="input-prospect-phone" /></div>
                    <div><Label htmlFor="email" className="text-sm">Email</Label><Input id="email" type="email" value={prospectEmail} onChange={e => setProspectEmail(e.target.value)} placeholder="you@example.com" data-testid="input-prospect-email" /></div>
                  </div>
                  {bookingError && <div className="p-3 bg-red-50 text-red-700 rounded flex items-center gap-2 text-sm"><AlertCircle className="h-4 w-4" />{bookingError}</div>}
                  <Button className="w-full" onClick={handleBookTour} disabled={!prospectName || !prospectPhone || !prospectEmail || bookTourMutation.isPending} data-testid="button-confirm-tour">
                    {bookTourMutation.isPending ? "Booking..." : "Confirm Tour"}
                  </Button>
                  <p className="text-xs text-center text-neutral-400">By scheduling, you agree to be contacted about this listing.</p>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <footer className="border-t mt-16">
        <div className="container mx-auto px-4 py-6 text-xs text-neutral-400">Powered by Nexus-Lease</div>
      </footer>
    </div>
  );
}
