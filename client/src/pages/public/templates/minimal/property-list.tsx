import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Home, Search, ArrowRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useSiteConfig } from "../../public-wrapper";

interface PublicProperty {
  id: string;
  name: string;
  address: string;
  headline: string | null;
  publicDescription: string | null;
  photos: string[];
  vacantCount: number;
  totalUnits: number;
}

function extractCity(address: string): string {
  const parts = address.split(",");
  if (parts.length >= 2) return parts[parts.length - 2].trim().replace(/^\d+\s+\w+\s+\w+,?\s*/, "");
  return address;
}

export default function MinimalPropertyList() {
  const { tenantName } = useSiteConfig();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState<string | null>(null);

  const { data: properties, isLoading } = useQuery<PublicProperty[]>({
    queryKey: ["public-properties"],
    queryFn: async () => {
      const res = await fetch("/api/public/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      const data = await res.json();
      return data.data || data;
    },
  });

  const cities = useMemo(() => {
    if (!properties) return [];
    const citySet = new Set(properties.map(p => extractCity(p.address)));
    return Array.from(citySet).sort();
  }, [properties]);

  const filteredProperties = useMemo(() => {
    if (!properties) return [];
    return properties.filter(p => {
      const matchesSearch = !searchQuery ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.address.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCity = !selectedCity || extractCity(p.address) === selectedCity;
      return matchesSearch && matchesCity;
    });
  }, [properties, searchQuery, selectedCity]);

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="container mx-auto px-4 py-6">
          <h1 className="text-xl font-medium tracking-tight" data-testid="text-company-name">{tenantName}</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl font-light mb-8">Available Properties</h2>

          <div className="relative mb-8">
            <Search className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            <Input
              placeholder="Search..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-6 border-0 border-b rounded-none focus-visible:ring-0 text-base"
              data-testid="input-search-properties"
            />
          </div>

          {cities.length > 1 && (
            <div className="flex items-center gap-3 mb-8 text-sm">
              <button onClick={() => setSelectedCity(null)} className={`${!selectedCity ? "text-black underline underline-offset-4" : "text-neutral-400 hover:text-black"}`} data-testid="button-filter-all">All</button>
              {cities.map(city => (
                <button key={city} onClick={() => setSelectedCity(city === selectedCity ? null : city)} className={`${selectedCity === city ? "text-black underline underline-offset-4" : "text-neutral-400 hover:text-black"}`} data-testid={`button-filter-${city.toLowerCase().replace(/\s+/g, "-")}`}>
                  {city}
                </button>
              ))}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-8">
              {[1, 2, 3].map(i => <div key={i} className="animate-pulse border-b pb-8"><div className="h-5 bg-neutral-100 rounded w-1/3 mb-2" /><div className="h-4 bg-neutral-100 rounded w-1/2" /></div>)}
            </div>
          ) : filteredProperties.length > 0 ? (
            <div className="divide-y">
              {filteredProperties.map(property => (
                <Link key={property.id} href={`/p/${property.id}`}>
                  <div className="py-8 group cursor-pointer flex items-start justify-between" data-testid={`card-property-${property.id}`}>
                    <div className="flex gap-6 items-start flex-1 min-w-0">
                      {property.photos.length > 0 && (
                        <div className="w-24 h-24 rounded overflow-hidden flex-shrink-0">
                          <img src={property.photos[0]} alt={property.name} className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-lg font-medium group-hover:underline underline-offset-4">{property.name}</h3>
                        <div className="flex items-center text-neutral-500 text-sm mt-1">
                          <MapPin className="h-3.5 w-3.5 mr-1" />{property.address}
                        </div>
                        {property.headline && <p className="mt-2 text-sm text-neutral-500 line-clamp-1">{property.headline}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                      {property.vacantCount > 0 && <Badge variant="outline" className="text-xs font-normal">{property.vacantCount} available</Badge>}
                      <ArrowRight className="h-4 w-4 text-neutral-300 group-hover:text-black transition-colors" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-16 text-center">
              <p className="text-neutral-400">{searchQuery || selectedCity ? "No results found" : "No properties listed yet"}</p>
              {(searchQuery || selectedCity) && (
                <button onClick={() => { setSearchQuery(""); setSelectedCity(null); }} className="text-sm underline underline-offset-4 mt-2 text-neutral-500 hover:text-black">Clear filters</button>
              )}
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
