import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalendarDays, Check, AlertCircle, Loader2 } from "lucide-react";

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

interface BookTourModalProps {
  propertyId: string;
  propertyName: string;
  timezone: string;
  trigger?: React.ReactNode;
}

function formatSlotTime(isoString: string, timezone: string): string {
  const d = new Date(isoString);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });
}

function formatConfirmDate(isoString: string, timezone: string): string {
  const d = new Date(isoString);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: timezone });
}

export default function BookTourModal({ propertyId, propertyName, timezone, trigger }: BookTourModalProps) {
  const [open, setOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [formData, setFormData] = useState({ name: "", email: "", phone: "" });
  const [preferredBeds, setPreferredBeds] = useState<string>("");
  const [preferredBaths, setPreferredBaths] = useState<string>("");
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [bookingResult, setBookingResult] = useState<any>(null);

  const selectedDateStr = selectedDate
    ? `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`
    : null;

  const { data: availability, isLoading: loadingDays } = useQuery<{ availableDays: AvailableDay[] }>({
    queryKey: ["property-availability", propertyId],
    queryFn: async () => {
      const res = await fetch(`/api/public/properties/${propertyId}/availability`);
      if (!res.ok) throw new Error("Failed to load availability");
      return res.json();
    },
    enabled: open,
  });

  const availableDateSet = useMemo(() => {
    if (!availability?.availableDays) return new Set<string>();
    return new Set(availability.availableDays.map(d => d.date));
  }, [availability]);

  const { data: daySlots, isLoading: loadingSlots } = useQuery<{ slots: TimeSlot[] }>({
    queryKey: ["property-slots", propertyId, selectedDateStr],
    queryFn: async () => {
      const res = await fetch(`/api/public/properties/${propertyId}/availability?date=${selectedDateStr}`);
      if (!res.ok) throw new Error("Failed to load time slots");
      return res.json();
    },
    enabled: !!selectedDateStr,
  });

  const bookTourMutation = useMutation({
    mutationFn: async (data: {
      startTime: string;
      prospectName: string;
      prospectEmail: string;
      prospectPhone?: string;
      preferredBedrooms?: number;
      preferredBathrooms?: number;
    }) => {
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

  const handleSubmit = () => {
    if (!selectedSlot || !formData.name || !formData.email) return;
    const payload: any = {
      startTime: selectedSlot,
      prospectName: formData.name,
      prospectEmail: formData.email,
    };
    if (formData.phone) payload.prospectPhone = formData.phone;
    if (preferredBeds) payload.preferredBedrooms = parseInt(preferredBeds);
    if (preferredBaths) payload.preferredBathrooms = parseFloat(preferredBaths);
    bookTourMutation.mutate(payload);
  };

  const resetForm = () => {
    setSelectedDate(undefined);
    setSelectedSlot("");
    setFormData({ name: "", email: "", phone: "" });
    setPreferredBeds("");
    setPreferredBaths("");
    setBookingSuccess(false);
    setBookingResult(null);
    bookTourMutation.reset();
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) resetForm();
  };

  const isDateAvailable = (date: Date) => {
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return availableDateSet.has(dateStr);
  };

  const canSubmit = !!selectedSlot && !!formData.name && !!formData.email && !bookTourMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button size="lg" data-testid="button-book-tour-open">
            <CalendarDays className="h-4 w-4 mr-2" />
            Book a Tour
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        {bookingSuccess ? (
          <div className="text-center py-6">
            <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <Check className="h-7 w-7 text-green-600" />
            </div>
            <DialogHeader>
              <DialogTitle className="text-center">Tour Booked!</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground mt-2 mb-4">
              Your tour at {propertyName} has been scheduled.
            </p>
            {bookingResult?.agentName && (
              <p className="text-sm mb-2">
                <span className="font-medium">Your guide:</span> {bookingResult.agentName}
              </p>
            )}
            {bookingResult?.tourTime && (
              <p className="text-sm text-muted-foreground mb-1">
                {formatConfirmDate(bookingResult.tourTime.start, timezone)} at{" "}
                {formatSlotTime(bookingResult.tourTime.start, timezone)}
              </p>
            )}
            <p className="text-sm text-muted-foreground mt-4">
              A confirmation email has been sent to <span className="font-medium">{formData.email}</span>.
            </p>
            <div className="flex gap-3 justify-center mt-6">
              <Button variant="outline" onClick={() => handleOpenChange(false)} data-testid="button-close-success">
                Close
              </Button>
              <Button onClick={resetForm} data-testid="button-book-another">
                Book Another Tour
              </Button>
            </div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Book a Tour at {propertyName}</DialogTitle>
            </DialogHeader>

            <div className="space-y-5 mt-2">
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Your Information</h4>
                <div className="grid gap-3">
                  <div>
                    <Label htmlFor="tour-name">Name *</Label>
                    <Input
                      id="tour-name"
                      placeholder="Jane Doe"
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      data-testid="input-tour-name"
                    />
                  </div>
                  <div>
                    <Label htmlFor="tour-email">Email *</Label>
                    <Input
                      id="tour-email"
                      type="email"
                      placeholder="jane@example.com"
                      value={formData.email}
                      onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                      data-testid="input-tour-email"
                    />
                  </div>
                  <div>
                    <Label htmlFor="tour-phone">Phone <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input
                      id="tour-phone"
                      type="tel"
                      placeholder="(555) 123-4567"
                      value={formData.phone}
                      onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                      data-testid="input-tour-phone"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">What Are You Looking For?</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Bedrooms</Label>
                    <Select value={preferredBeds} onValueChange={setPreferredBeds}>
                      <SelectTrigger data-testid="select-beds">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Studio</SelectItem>
                        <SelectItem value="1">1 Bedroom</SelectItem>
                        <SelectItem value="2">2 Bedrooms</SelectItem>
                        <SelectItem value="3">3+ Bedrooms</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Bathrooms</Label>
                    <Select value={preferredBaths} onValueChange={setPreferredBaths}>
                      <SelectTrigger data-testid="select-baths">
                        <SelectValue placeholder="Any" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 Bath</SelectItem>
                        <SelectItem value="1.5">1.5 Baths</SelectItem>
                        <SelectItem value="2">2 Baths</SelectItem>
                        <SelectItem value="2.5">2.5+ Baths</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Pick a Day</h4>
                {loadingDays ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : !availability?.availableDays?.length ? (
                  <p className="text-sm text-muted-foreground py-4">No tour times available at the moment. Please check back later.</p>
                ) : (
                  <div className="flex justify-center">
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      onSelect={(date) => { setSelectedDate(date); setSelectedSlot(""); }}
                      disabled={(date) => !isDateAvailable(date)}
                      fromDate={new Date()}
                      data-testid="calendar-tour-date"
                    />
                  </div>
                )}
              </div>

              {selectedDateStr && (
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Choose a Time</h4>
                  {loadingSlots ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : !daySlots?.slots?.length ? (
                    <p className="text-sm text-muted-foreground">No slots available for this day.</p>
                  ) : (
                    <Select value={selectedSlot} onValueChange={setSelectedSlot}>
                      <SelectTrigger data-testid="select-time-slot">
                        <SelectValue placeholder="Select a time..." />
                      </SelectTrigger>
                      <SelectContent>
                        {daySlots.slots.map((slot, i) => (
                          <SelectItem key={i} value={slot.startTime}>
                            {formatSlotTime(slot.startTime, timezone)} – {formatSlotTime(slot.endTime, timezone)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}

              {bookTourMutation.isError && (
                <div className="flex items-center gap-2 text-destructive text-sm" data-testid="text-booking-error">
                  <AlertCircle className="h-4 w-4 flex-shrink-0" />
                  <span>{(bookTourMutation.error as Error).message}</span>
                </div>
              )}

              <Button
                className="w-full"
                size="lg"
                disabled={!canSubmit}
                onClick={handleSubmit}
                data-testid="button-submit-booking"
              >
                {bookTourMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Booking...
                  </>
                ) : (
                  "Confirm Booking"
                )}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
