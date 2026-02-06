import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Home, Search } from "lucide-react";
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
  if (parts.length >= 2) {
    return parts[parts.length - 2].trim().replace(/^\d+\s+\w+\s+\w+,?\s*/, "");
  }
  return address;
}

export default function ClassicPropertyList() {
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
        p.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.headline && p.headline.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesCity = !selectedCity || extractCity(p.address) === selectedCity;
      return matchesSearch && matchesCity;
    });
  }, [properties, searchQuery, selectedCity]);

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="bg-stone-900 text-stone-100">
        <div className="container mx-auto px-4 py-8 text-center">
          <h1 className="text-3xl font-serif tracking-wide" data-testid="text-company-name">{tenantName}</h1>
          <p className="text-stone-400 mt-1 font-serif italic">Exceptional Living Spaces</p>
        </div>
      </header>

      <section className="bg-stone-800 py-12">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-3xl font-serif text-stone-100 mb-2">Our Communities</h2>
          <p className="text-stone-400 mb-6 max-w-xl mx-auto font-serif">
            Discover refined apartment living in premier locations.
          </p>
          <div className="max-w-md mx-auto relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
            <Input
              placeholder="Search communities..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-10 bg-stone-700 border-stone-600 text-stone-100 placeholder:text-stone-400"
              data-testid="input-search-properties"
            />
          </div>
        </div>
      </section>

      <main className="container mx-auto px-4 py-10">
        <div className="max-w-4xl mx-auto">
          {cities.length > 1 && (
            <div className="flex items-center gap-2 mb-8 flex-wrap justify-center">
              <Button
                variant={selectedCity === null ? "default" : "ghost"}
                size="sm"
                onClick={() => setSelectedCity(null)}
                className="font-serif"
                data-testid="button-filter-all"
              >
                All
              </Button>
              {cities.map(city => (
                <Button
                  key={city}
                  variant={selectedCity === city ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setSelectedCity(city === selectedCity ? null : city)}
                  className="font-serif"
                  data-testid={`button-filter-${city.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {city}
                </Button>
              ))}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-6">
              {[1, 2, 3].map(i => (
                <Card key={i} className="animate-pulse">
                  <CardContent className="p-8">
                    <div className="h-6 bg-muted rounded w-1/3 mb-3" />
                    <div className="h-4 bg-muted rounded w-1/2" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProperties.length > 0 ? (
            <div className="space-y-6">
              {filteredProperties.map(property => (
                <Link key={property.id} href={`/p/${property.id}`}>
                  <Card className="cursor-pointer hover:shadow-lg transition-all border-stone-200 group overflow-hidden" data-testid={`card-property-${property.id}`}>
                    <div className="flex flex-col md:flex-row">
                      <div className="w-full md:w-72 h-52 md:h-auto bg-stone-200 flex-shrink-0 overflow-hidden">
                        {property.photos.length > 0 ? (
                          <img
                            src={property.photos[0]}
                            alt={property.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Home className="h-12 w-12 text-stone-400" />
                          </div>
                        )}
                      </div>
                      <CardContent className="p-6 flex-1">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="text-xl font-serif font-semibold group-hover:text-stone-600 transition-colors">
                              {property.name}
                            </h3>
                            <div className="flex items-center text-stone-500 mt-1">
                              <MapPin className="h-4 w-4 mr-1" />
                              <span className="text-sm">{property.address}</span>
                            </div>
                          </div>
                          {property.vacantCount > 0 && (
                            <Badge className="bg-emerald-700 hover:bg-emerald-800 font-serif">
                              {property.vacantCount} Available
                            </Badge>
                          )}
                        </div>
                        {property.headline && (
                          <p className="mt-4 text-stone-600 font-serif italic">{property.headline}</p>
                        )}
                        <div className="mt-4 pt-4 border-t border-stone-100 text-xs text-stone-400 font-serif">
                          {property.totalUnits} units &middot; {extractCity(property.address)}
                        </div>
                      </CardContent>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="p-12 text-center border-stone-200">
              <Home className="h-10 w-10 mx-auto text-stone-400 mb-4" />
              <h3 className="text-lg font-serif mb-2">No properties found</h3>
              <p className="text-stone-500 font-serif mb-4">
                {searchQuery || selectedCity ? "Try adjusting your search" : "Check back soon"}
              </p>
              {(searchQuery || selectedCity) && (
                <Button variant="outline" onClick={() => { setSearchQuery(""); setSelectedCity(null); }} className="font-serif">
                  Clear Filters
                </Button>
              )}
            </Card>
          )}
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
