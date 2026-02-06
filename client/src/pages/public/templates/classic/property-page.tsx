import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Home, Bed, Bath, Square, ArrowLeft, Phone, Mail } from "lucide-react";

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
  units: PublicUnit[];
}

export default function ClassicPropertyPage() {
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
      <div className="min-h-screen bg-stone-50">
        <div className="container mx-auto px-4 py-12">
          <div className="animate-pulse max-w-4xl mx-auto">
            <div className="h-8 bg-stone-200 rounded w-1/3 mb-4" />
            <div className="h-64 bg-stone-200 rounded mb-8" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <Card className="p-12 text-center max-w-md border-stone-200">
          <Home className="h-12 w-12 mx-auto text-stone-400 mb-4" />
          <h3 className="text-lg font-serif mb-2">Property not found</h3>
          <Link href="/p">
            <Button variant="outline" className="font-serif">
              <ArrowLeft className="h-4 w-4 mr-2" />Back to properties
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  const vacantUnits = property.units.filter(u => u.status === "Vacant");

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="bg-stone-900 text-stone-100">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-stone-400 font-serif">
          <Link href="/p"><span className="hover:text-stone-200 cursor-pointer" data-testid="link-breadcrumb-properties">All Properties</span></Link>
          <span>/</span>
          <span className="text-stone-100">{property.name}</span>
        </div>
      </header>

      {property.photos.length > 0 && (
        <div className="w-full h-80 overflow-hidden">
          <img src={property.photos[0]} alt={property.name} className="w-full h-full object-cover" data-testid="img-property-photo-0" />
        </div>
      )}

      <main className="container mx-auto px-4 py-10">
        <div className="max-w-4xl mx-auto">
          <div className="grid md:grid-cols-3 gap-10">
            <div className="md:col-span-2">
              <h1 className="text-3xl font-serif font-bold mb-2" data-testid="text-property-name">{property.name}</h1>
              <div className="flex items-center text-stone-500 mb-6">
                <MapPin className="h-4 w-4 mr-1" />
                <span className="font-serif">{property.address}</span>
              </div>

              {property.headline && (
                <p className="text-xl text-stone-600 font-serif italic mb-4">{property.headline}</p>
              )}
              {property.publicDescription && (
                <p className="text-stone-600 font-serif leading-relaxed mb-8">{property.publicDescription}</p>
              )}

              <div className="border-t border-stone-200 pt-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-2xl font-serif font-semibold">Available Units</h2>
                  {vacantUnits.length > 0 && (
                    <Badge className="bg-emerald-700 font-serif">{vacantUnits.length} available</Badge>
                  )}
                </div>

                {vacantUnits.length > 0 ? (
                  <div className="space-y-4">
                    {vacantUnits.map(unit => (
                      <Link key={unit.id} href={`/p/${property.id}/units/${unit.id}`}>
                        <Card className="cursor-pointer hover:shadow-md transition-shadow border-stone-200 group" data-testid={`card-unit-${unit.id}`}>
                          <CardContent className="p-5 flex items-center justify-between">
                            <div>
                              <h3 className="font-serif font-semibold text-lg group-hover:text-stone-600">Unit {unit.unitNumber}</h3>
                              <div className="flex items-center gap-4 text-sm text-stone-500 mt-1 font-serif">
                                <span className="flex items-center gap-1"><Bed className="h-4 w-4" /> {unit.bedrooms} bed</span>
                                <span className="flex items-center gap-1"><Bath className="h-4 w-4" /> {unit.bathrooms} bath</span>
                                {unit.sqft && <span className="flex items-center gap-1"><Square className="h-4 w-4" /> {unit.sqft} sqft</span>}
                              </div>
                            </div>
                            <div className="text-right">
                              {unit.currentRent && (
                                <div className="text-lg font-serif font-bold text-stone-800">${unit.currentRent.toLocaleString()}/mo</div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Card className="p-8 text-center border-stone-200">
                    <p className="text-stone-500 font-serif">No units currently available</p>
                  </Card>
                )}
              </div>
            </div>

            <div>
              <Card className="sticky top-4 border-stone-200">
                <CardContent className="p-6">
                  <h3 className="font-serif font-semibold mb-4">Contact Us</h3>
                  <div className="space-y-3 text-sm font-serif text-stone-600">
                    <div className="flex items-center gap-2"><Phone className="h-4 w-4" />(555) 123-4567</div>
                    <div className="flex items-center gap-2"><Mail className="h-4 w-4" />leasing@nexusproperties.com</div>
                  </div>
                  <hr className="my-4 border-stone-200" />
                  <dl className="space-y-2 text-sm font-serif">
                    <div><dt className="text-stone-400">Total Units</dt><dd className="font-medium">{property.units.length}</dd></div>
                    <div><dt className="text-stone-400">Available</dt><dd className="font-medium text-emerald-700">{vacantUnits.length}</dd></div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-stone-200 bg-stone-900 mt-12">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-stone-500 font-serif">
          <p>Powered by Nexus-Lease</p>
        </div>
      </footer>
    </div>
  );
}
