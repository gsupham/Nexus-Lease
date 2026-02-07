// Classic template variant of the public unit page. Read-only unit details —
// booking happens through the AI chatbot (see chat-widget.tsx).
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Home, Bed, Bath, Square, ArrowLeft, Check, Calendar, ExternalLink, MessageCircle } from "lucide-react";

interface PublicUnitProperty { id: string; name: string; address: string; timezone: string; }
interface PublicUnit {
  id: string; unitNumber: string; bedrooms: number; bathrooms: string; sqft: number | null;
  currentRent: number | null; floorPlan: string | null; amenities: string[];
  headline: string | null; publicDescription: string | null; photos: string[];
  virtualTourUrl: string | null; status: string; property: PublicUnitProperty | null;
}

const openChatWidget = () => {
  window.dispatchEvent(new CustomEvent("open-chat"));
};

export default function ClassicUnitPage() {
  const { propertyId, unitId } = useParams<{ propertyId: string; unitId: string }>();

  const { data: unit, isLoading, error } = useQuery<PublicUnit>({
    queryKey: ["public-unit", unitId],
    queryFn: async () => { const res = await fetch(`/api/public/units/${unitId}`); if (!res.ok) throw new Error("Unit not found"); return res.json(); },
    enabled: !!unitId,
  });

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
                <Button className="w-full mb-3 font-serif bg-stone-800 hover:bg-stone-700" size="lg" onClick={openChatWidget} data-testid="button-schedule-tour">
                  <MessageCircle className="h-4 w-4 mr-2" />Schedule a Tour
                </Button>
                <p className="text-sm text-stone-500 text-center font-serif">
                  Chat with our AI assistant to find the perfect tour time
                </p>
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

      <footer className="border-t border-stone-200 bg-stone-900 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-stone-500 font-serif"><p>Powered by Nexus-Lease</p></div>
      </footer>
    </div>
  );
}
