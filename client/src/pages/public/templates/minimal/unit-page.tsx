// Minimal template variant of the public unit page. Read-only unit details —
// booking happens through the AI chatbot (see chat-widget.tsx).
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

export default function MinimalUnitPage() {
  const { propertyId, unitId } = useParams<{ propertyId: string; unitId: string }>();

  const { data: unit, isLoading, error } = useQuery<PublicUnit>({
    queryKey: ["public-unit", unitId],
    queryFn: async () => { const res = await fetch(`/api/public/units/${unitId}`); if (!res.ok) throw new Error("Unit not found"); return res.json(); },
    enabled: !!unitId,
  });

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

          <div className="mb-8">
            <Button onClick={openChatWidget} data-testid="button-schedule-tour">
              <MessageCircle className="h-4 w-4 mr-2" />Schedule a Tour
            </Button>
            <p className="text-sm text-neutral-400 mt-2">Chat with our AI assistant to find the perfect tour time</p>
          </div>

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

      <footer className="border-t mt-16">
        <div className="container mx-auto px-4 py-6 text-xs text-neutral-400">Powered by Nexus-Lease</div>
      </footer>
    </div>
  );
}
