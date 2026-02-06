import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Building2, MapPin, Home, ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useSiteConfig } from "./public-wrapper";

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

export default function PublicPropertyList() {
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
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="bg-white border-b shadow-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-primary rounded-lg p-2">
                <Building2 className="h-6 w-6 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight" data-testid="text-company-name">{tenantName}</h1>
                <p className="text-muted-foreground text-sm">Find your perfect home</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-br from-primary/5 via-primary/10 to-primary/5 py-16">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-4xl font-bold mb-3 tracking-tight">Discover Your Next Home</h2>
          <p className="text-muted-foreground text-lg mb-8 max-w-2xl mx-auto">
            Browse our curated selection of apartment communities across multiple cities. Schedule a tour online in seconds.
          </p>
          <div className="max-w-lg mx-auto relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              placeholder="Search by name, city, or address..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-10 h-12 text-base bg-white shadow-sm"
              data-testid="input-search-properties"
            />
          </div>
        </div>
      </section>

      <main className="container mx-auto px-4 py-10">
        <div className="max-w-5xl mx-auto">
          {cities.length > 1 && (
            <div className="flex items-center gap-2 mb-6 flex-wrap">
              <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
              <Button
                variant={selectedCity === null ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCity(null)}
                data-testid="button-filter-all"
              >
                All Cities
              </Button>
              {cities.map(city => (
                <Button
                  key={city}
                  variant={selectedCity === city ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedCity(city === selectedCity ? null : city)}
                  data-testid={`button-filter-${city.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {city}
                </Button>
              ))}
            </div>
          )}

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map(i => (
                <Card key={i} className="animate-pulse">
                  <div className="h-48 bg-muted rounded-t-lg" />
                  <CardContent className="p-6">
                    <div className="h-6 bg-muted rounded w-3/4 mb-2" />
                    <div className="h-4 bg-muted rounded w-1/2 mb-4" />
                    <div className="h-4 bg-muted rounded w-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProperties.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2">
              {filteredProperties.map(property => (
                <Link key={property.id} href={`/p/${property.id}`}>
                  <Card className="cursor-pointer hover:shadow-lg transition-all duration-200 group overflow-hidden h-full" data-testid={`card-property-${property.id}`}>
                    <div className="relative h-48 bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center overflow-hidden">
                      {property.photos.length > 0 ? (
                        <img
                          src={property.photos[0]}
                          alt={property.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <Home className="h-16 w-16 text-primary/30" />
                      )}
                      {property.vacantCount > 0 && (
                        <Badge className="absolute top-3 right-3 bg-green-600 hover:bg-green-700">
                          {property.vacantCount} Available
                        </Badge>
                      )}
                    </div>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-lg font-semibold group-hover:text-primary transition-colors truncate">
                            {property.name}
                          </h3>
                          <div className="flex items-center text-muted-foreground mt-1">
                            <MapPin className="h-4 w-4 mr-1 flex-shrink-0" />
                            <span className="text-sm truncate">{property.address}</span>
                          </div>
                          {property.headline && (
                            <p className="mt-3 text-sm text-muted-foreground line-clamp-2">
                              {property.headline}
                            </p>
                          )}
                          <div className="mt-3 text-xs text-muted-foreground">
                            {property.totalUnits} total units
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors flex-shrink-0 mt-1" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="p-12 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No properties found</h3>
              <p className="text-muted-foreground mb-4">
                {searchQuery || selectedCity ? "Try adjusting your search or filters" : "Check back soon for new listings"}
              </p>
              {(searchQuery || selectedCity) && (
                <Button variant="outline" onClick={() => { setSearchQuery(""); setSelectedCity(null); }}>
                  Clear Filters
                </Button>
              )}
            </Card>
          )}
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
