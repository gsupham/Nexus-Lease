// ============================================================================
// PUBLIC UNIT PAGE — Read-Only Unit Details
// ============================================================================
// This page displays unit information (photos, amenities, rent, floor plan)
// to prospects browsing the public portal. It does NOT contain booking forms.
//
// Tour scheduling is handled by the AI chatbot. The "Schedule a Tour" button
// on this page opens the chat widget, which is the primary booking interface.
// This is by design — the chatbot collects intake preferences (bedrooms,
// budget, contact info) and books property-level tours with available agents.
// ============================================================================

import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Building2, MapPin, Home, Bed, Bath, Square, ArrowLeft, Check, Calendar, ExternalLink, MessageCircle } from "lucide-react";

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

const openChatWidget = () => {
  window.dispatchEvent(new CustomEvent("open-chat"));
};

export default function PublicUnitPage() {
  const { propertyId, unitId } = useParams<{ propertyId: string; unitId: string }>();

  const { data: unit, isLoading, error } = useQuery<PublicUnit>({
    queryKey: ["public-unit", unitId],
    queryFn: async () => {
      const res = await fetch(`/api/public/units/${unitId}`);
      if (!res.ok) throw new Error("Unit not found");
      return res.json();
    },
    enabled: !!unitId,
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
                    className="w-full mb-3"
                    size="lg"
                    onClick={openChatWidget}
                    data-testid="button-schedule-tour"
                  >
                    <MessageCircle className="h-4 w-4 mr-2" />
                    Schedule a Tour
                  </Button>

                  <p className="text-sm text-muted-foreground text-center">
                    Chat with our AI assistant to find the perfect tour time
                  </p>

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

      <footer className="border-t bg-slate-50 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>Powered by Nexus-Lease</p>
        </div>
      </footer>
    </div>
  );
}
