import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Home, Bed, Bath, Square, ArrowLeft, ArrowRight, Phone, Mail } from "lucide-react";

interface PublicUnit {
  id: string; unitNumber: string; bedrooms: number; bathrooms: string;
  sqft: number | null; currentRent: number | null; headline: string | null;
  photos: string[]; status: string;
}
interface PublicProperty {
  id: string; name: string; address: string; timezone: string;
  headline: string | null; publicDescription: string | null;
  photos: string[]; units: PublicUnit[];
}

export default function MinimalPropertyPage() {
  const { id } = useParams<{ id: string }>();

  const { data: property, isLoading, error } = useQuery<PublicProperty>({
    queryKey: ["public-property", id],
    queryFn: async () => { const res = await fetch(`/api/public/properties/${id}`); if (!res.ok) throw new Error("Property not found"); return res.json(); },
    enabled: !!id,
  });

  if (isLoading) return (
    <div className="min-h-screen bg-white"><div className="container mx-auto px-4 py-12 max-w-3xl"><div className="animate-pulse"><div className="h-6 bg-neutral-100 rounded w-1/3 mb-4" /><div className="h-48 bg-neutral-100 rounded mb-8" /></div></div></div>
  );

  if (error || !property) return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <div className="text-center"><p className="text-neutral-400 mb-4">Property not found</p><Link href="/p"><Button variant="ghost" className="text-sm"><ArrowLeft className="h-4 w-4 mr-1" />Back</Button></Link></div>
    </div>
  );

  const vacantUnits = property.units.filter(u => u.status === "Vacant");

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-neutral-400">
          <Link href="/p"><span className="hover:text-black cursor-pointer" data-testid="link-breadcrumb-properties">Properties</span></Link>
          <span>/</span>
          <span className="text-black">{property.name}</span>
        </div>
      </header>

      {property.photos.length > 0 && (
        <div className="w-full h-72 overflow-hidden">
          <img src={property.photos[0]} alt={property.name} className="w-full h-full object-cover" data-testid="img-property-photo-0" />
        </div>
      )}

      <main className="container mx-auto px-4 py-12">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-3xl font-light mb-2" data-testid="text-property-name">{property.name}</h1>
          <div className="flex items-center text-neutral-500 text-sm mb-6">
            <MapPin className="h-3.5 w-3.5 mr-1" />{property.address}
          </div>

          {property.headline && <p className="text-lg text-neutral-600 mb-4">{property.headline}</p>}
          {property.publicDescription && <p className="text-neutral-500 leading-relaxed mb-10">{property.publicDescription}</p>}

          <div className="border-t pt-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-light">Available Units</h2>
              {vacantUnits.length > 0 && <span className="text-sm text-neutral-400">{vacantUnits.length} available</span>}
            </div>

            {vacantUnits.length > 0 ? (
              <div className="divide-y">
                {vacantUnits.map(unit => (
                  <Link key={unit.id} href={`/p/${property.id}/units/${unit.id}`}>
                    <div className="py-5 flex items-center justify-between group cursor-pointer" data-testid={`card-unit-${unit.id}`}>
                      <div>
                        <h3 className="font-medium group-hover:underline underline-offset-4">Unit {unit.unitNumber}</h3>
                        <div className="flex items-center gap-4 text-sm text-neutral-500 mt-1">
                          <span>{unit.bedrooms} bed</span>
                          <span>{unit.bathrooms} bath</span>
                          {unit.sqft && <span>{unit.sqft} sqft</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {unit.currentRent && <span className="font-medium">${unit.currentRent.toLocaleString()}/mo</span>}
                        <ArrowRight className="h-4 w-4 text-neutral-300 group-hover:text-black" />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-neutral-400">No units currently available</p>
            )}
          </div>

          <div className="border-t mt-8 pt-8 text-sm text-neutral-500">
            <h3 className="font-medium text-black mb-3">Contact</h3>
            <div className="flex items-center gap-2 mb-1"><Phone className="h-3.5 w-3.5" />(555) 123-4567</div>
            <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" />leasing@nexusproperties.com</div>
          </div>
        </div>
      </main>

      <footer className="border-t mt-16">
        <div className="container mx-auto px-4 py-6 text-xs text-neutral-400">Powered by Nexus-Lease</div>
      </footer>
    </div>
  );
}
