import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export default function ClassicUnitPage() {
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
    <div className="min-h-screen bg-stone-50"><div className="container mx-auto px-4 py-12"><div className="animate-pulse max-w-4xl mx-auto"><div className="h-8 bg-stone-200 rounded w-1/3 mb-4" /><div className="h-64 bg-stone-200 rounded" /></div></div></div>
  );

  if (error || !unit) return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center">
      <Card className="p-12 text-center max-w-md border-stone-200">
        <Home className="h-12 w-12 mx-auto text-stone-400 mb-4" />
        <h3 className="text-lg font-serif mb-2">Unit not found</h3>
        <Link href="/p"><Button variant="outline" className="font-serif"><ArrowLeft className="h-4 w-4 mr-2" />Back to properties</Button></Link>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="bg-stone-900 text-stone-100">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-stone-400 font-serif">
          <Link href="/p"><span className="hover:text-stone-200 cursor-pointer" data-testid="link-breadcrumb-properties">All Properties</span></Link>
          <span>/</span>
          <Link href={`/p/${propertyId}`}><span className="hover:text-stone-200 cursor-pointer" data-testid="link-breadcrumb-property">{unit.property?.name || "Property"}</span></Link>
          <span>/</span>
          <span className="text-stone-100">Unit {unit.unitNumber}</span>
        </div>
      </header>

      {unit.photos.length > 0 && (
        <div className="w-full h-80 overflow-hidden">
          <img src={unit.photos[0]} alt={`Unit ${unit.unitNumber}`} className="w-full h-full object-cover" data-testid="img-unit-photo-0" />
        </div>
      )}

      <main className="container mx-auto px-4 py-10">
        <div className="max-w-4xl mx-auto grid md:grid-cols-3 gap-10">
          <div className="md:col-span-2">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h1 className="text-3xl font-serif font-bold" data-testid="text-unit-number">Unit {unit.unitNumber}</h1>
                {unit.property && (
                  <div className="flex items-center text-stone-500 mt-1 font-serif">
                    <MapPin className="h-4 w-4 mr-1" />{unit.property.name} &mdash; {unit.property.address}
                  </div>
                )}
              </div>
              <Badge variant={unit.status === "Vacant" ? "default" : "secondary"} className="font-serif">
                {unit.status === "Vacant" ? "Available" : unit.status}
              </Badge>
            </div>

            <div className="flex items-center gap-6 text-lg mb-6 font-serif text-stone-700">
              <span className="flex items-center gap-2"><Bed className="h-5 w-5" /> {unit.bedrooms} bed</span>
              <span className="flex items-center gap-2"><Bath className="h-5 w-5" /> {unit.bathrooms} bath</span>
              {unit.sqft && <span className="flex items-center gap-2"><Square className="h-5 w-5" /> {unit.sqft.toLocaleString()} sqft</span>}
            </div>

            {unit.headline && <p className="text-xl text-stone-600 font-serif italic mb-4">{unit.headline}</p>}
            {unit.publicDescription && <p className="text-stone-600 font-serif leading-relaxed mb-8">{unit.publicDescription}</p>}

            {unit.amenities && unit.amenities.length > 0 && (
              <div className="mb-8 border-t border-stone-200 pt-6">
                <h3 className="text-lg font-serif font-semibold mb-3">Amenities</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {unit.amenities.map((a, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm font-serif text-stone-600"><Check className="h-4 w-4 text-emerald-600" />{a}</div>
                  ))}
                </div>
              </div>
            )}

            {unit.virtualTourUrl && (
              <a href={unit.virtualTourUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" className="font-serif" data-testid="button-virtual-tour"><ExternalLink className="h-4 w-4 mr-2" />Virtual Tour</Button>
              </a>
            )}
          </div>

          <div>
            <Card className="sticky top-4 border-stone-200">
              <CardContent className="p-6">
                {unit.currentRent && (
                  <div className="mb-4 text-center">
                    <div className="text-3xl font-serif font-bold text-stone-800">${unit.currentRent.toLocaleString()}<span className="text-base font-normal text-stone-500">/mo</span></div>
                  </div>
                )}
                <Button className="w-full mb-4 font-serif bg-stone-800 hover:bg-stone-700" size="lg" onClick={() => setShowScheduleDialog(true)} data-testid="button-schedule-tour">
                  <Calendar className="h-4 w-4 mr-2" />Schedule a Tour
                </Button>
                <div className="text-sm text-stone-500 text-center font-serif">
                  {availability && availability.length > 0 ? <p>{availability.length} tour times available</p> : <p>Contact us to schedule</p>}
                </div>
                <hr className="my-4 border-stone-200" />
                <dl className="space-y-2 text-sm font-serif">
                  <div><dt className="text-stone-400">Floor Plan</dt><dd className="font-medium">{unit.floorPlan || "Standard"}</dd></div>
                  <div><dt className="text-stone-400">Size</dt><dd className="font-medium">{unit.sqft ? `${unit.sqft.toLocaleString()} sq ft` : "Contact for details"}</dd></div>
                </dl>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={showScheduleDialog} onOpenChange={(open) => { if (!open) resetDialog(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {bookingComplete ? (
            <div className="text-center py-6">
              <CheckCircle2 className="h-16 w-16 text-emerald-600 mx-auto mb-4" />
              <DialogHeader>
                <DialogTitle className="text-2xl font-serif">Tour Scheduled!</DialogTitle>
                <DialogDescription className="mt-2 font-serif">Your tour for Unit {unit.unitNumber} has been reserved.</DialogDescription>
              </DialogHeader>
              <div className="mt-4 p-4 bg-emerald-50 rounded-lg text-sm text-emerald-800 font-serif">
                <p className="font-medium">{selectedSlot && `${formatSlotDate(selectedSlot.startTimeUtc)} at ${formatSlotTime(selectedSlot.startTimeUtc)}`}</p>
                <p className="mt-1">Your time slot is held for 10 minutes.</p>
              </div>
              <Button className="mt-6 font-serif" onClick={resetDialog} data-testid="button-close-booking">Done</Button>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="font-serif">Schedule a Tour</DialogTitle>
                <DialogDescription className="font-serif">Unit {unit.unitNumber} at {unit.property?.name}</DialogDescription>
              </DialogHeader>
              {!selectedSlot ? (
                <div className="mt-4">
                  <h4 className="font-serif font-medium mb-3 flex items-center gap-2"><Clock className="h-4 w-4" />Select a Time</h4>
                  {availability && availability.length > 0 ? (
                    <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                      {Object.entries(groupedSlots).map(([date, slots]) => (
                        <div key={date}>
                          <p className="text-sm font-serif font-medium text-stone-500 mb-2">{date}</p>
                          <div className="grid grid-cols-3 gap-2">
                            {slots.map(slot => (
                              <Button key={slot.id} variant="outline" size="sm" onClick={() => setSelectedSlot(slot)} className="text-sm font-serif" data-testid={`button-slot-${slot.id}`}>
                                {formatSlotTime(slot.startTimeUtc)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-stone-500 font-serif">
                      <Calendar className="h-10 w-10 mx-auto mb-3 opacity-50" />
                      <p>No tour times available. Please contact us directly.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="p-3 bg-stone-100 rounded-lg flex items-center justify-between">
                    <div className="font-serif"><p className="font-medium">{formatSlotDate(selectedSlot.startTimeUtc)}</p><p className="text-sm text-stone-500">{formatSlotTime(selectedSlot.startTimeUtc)} - {formatSlotTime(selectedSlot.endTimeUtc)}</p></div>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedSlot(null)} className="font-serif">Change</Button>
                  </div>
                  <div className="space-y-3">
                    <div><Label htmlFor="name" className="font-serif">Full Name</Label><Input id="name" value={prospectName} onChange={e => setProspectName(e.target.value)} placeholder="Your full name" data-testid="input-prospect-name" /></div>
                    <div><Label htmlFor="phone" className="font-serif">Phone Number</Label><Input id="phone" type="tel" value={prospectPhone} onChange={e => setProspectPhone(e.target.value)} placeholder="(555) 123-4567" data-testid="input-prospect-phone" /></div>
                    <div><Label htmlFor="email" className="font-serif">Email Address</Label><Input id="email" type="email" value={prospectEmail} onChange={e => setProspectEmail(e.target.value)} placeholder="you@example.com" data-testid="input-prospect-email" /></div>
                  </div>
                  {bookingError && <div className="p-3 bg-destructive/10 text-destructive rounded-lg flex items-center gap-2 text-sm"><AlertCircle className="h-4 w-4" />{bookingError}</div>}
                  <Button className="w-full font-serif bg-stone-800 hover:bg-stone-700" size="lg" onClick={handleBookTour} disabled={!prospectName || !prospectPhone || !prospectEmail || bookTourMutation.isPending} data-testid="button-confirm-tour">
                    {bookTourMutation.isPending ? "Booking..." : "Confirm Tour"}
                  </Button>
                  <p className="text-xs text-center text-stone-500 font-serif">By scheduling a tour, you agree to be contacted about this listing.</p>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <footer className="border-t border-stone-200 bg-stone-900 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-stone-500 font-serif"><p>Powered by Nexus-Lease</p></div>
      </footer>
    </div>
  );
}
