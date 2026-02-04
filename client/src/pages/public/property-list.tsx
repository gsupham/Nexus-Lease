import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Building2, MapPin, Home, ChevronRight } from "lucide-react";

interface PublicProperty {
  id: string;
  name: string;
  address: string;
  headline: string | null;
  publicDescription: string | null;
  photos: string[];
}

export default function PublicPropertyList() {
  const { data: properties, isLoading } = useQuery<PublicProperty[]>({
    queryKey: ["public-properties"],
    queryFn: async () => {
      const res = await fetch("/api/public/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="bg-white border-b">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center gap-3">
            <Building2 className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-2xl font-bold" data-testid="text-company-name">Nexus Properties</h1>
              <p className="text-muted-foreground text-sm">Find your perfect home</p>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold mb-2">Our Properties</h2>
          <p className="text-muted-foreground mb-8">Browse available apartments in our portfolio</p>

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2">
              {[1, 2].map(i => (
                <Card key={i} className="animate-pulse">
                  <div className="h-48 bg-muted rounded-t-lg" />
                  <CardContent className="p-6">
                    <div className="h-6 bg-muted rounded w-3/4 mb-2" />
                    <div className="h-4 bg-muted rounded w-1/2" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : properties && properties.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2">
              {properties.map(property => (
                <Link key={property.id} href={`/p/${property.id}`}>
                  <Card className="cursor-pointer hover:shadow-lg transition-shadow group" data-testid={`card-property-${property.id}`}>
                    <div className="relative h-48 bg-gradient-to-br from-primary/20 to-primary/5 rounded-t-lg flex items-center justify-center overflow-hidden">
                      {property.photos.length > 0 ? (
                        <img 
                          src={property.photos[0]} 
                          alt={property.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Home className="h-16 w-16 text-primary/40" />
                      )}
                    </div>
                    <CardContent className="p-6">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-xl font-semibold group-hover:text-primary transition-colors">
                            {property.name}
                          </h3>
                          <div className="flex items-center text-muted-foreground mt-1">
                            <MapPin className="h-4 w-4 mr-1" />
                            <span className="text-sm">{property.address}</span>
                          </div>
                          {property.headline && (
                            <p className="mt-3 text-sm text-muted-foreground line-clamp-2">
                              {property.headline}
                            </p>
                          )}
                        </div>
                        <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="p-12 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No properties available</h3>
              <p className="text-muted-foreground">Check back soon for new listings</p>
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
