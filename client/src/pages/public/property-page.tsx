import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Building2, MapPin, Home, Bed, Bath, Square, ChevronRight, ArrowLeft, User } from "lucide-react";
import BookTourModal from "@/components/BookTourModal";

interface PublicAgent {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
}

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
  agents: PublicAgent[];
  units: PublicUnit[];
}

export default function PublicPropertyPage() {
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

  if (error || !property) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center">
        <Card className="p-12 text-center max-w-md">
          <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium mb-2">Property not found</h3>
          <p className="text-muted-foreground mb-4">This property may no longer be available</p>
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

  const vacantUnits = property.units.filter(u => u.status === "Vacant");

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="bg-white border-b shadow-sm">
        <div className="container mx-auto px-4 py-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/p">
            <span className="hover:text-primary cursor-pointer" data-testid="link-breadcrumb-properties">All Properties</span>
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">{property.name}</span>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-5xl mx-auto">
          <div className="mb-8">
            {property.photos.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {property.photos.map((photo, i) => (
                  <div
                    key={i}
                    className={`rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity ${
                      i === 0 ? "md:col-span-2 md:row-span-2 aspect-video md:aspect-auto" : "aspect-video"
                    }`}
                    onClick={() => window.open(photo, "_blank")}
                  >
                    <img
                      src={photo}
                      alt={`${property.name} - ${i + 1}`}
                      className="w-full h-full object-cover"
                      data-testid={`img-property-photo-${i}`}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-64 bg-gradient-to-br from-primary/20 to-primary/5 rounded-lg flex items-center justify-center">
                <Building2 className="h-24 w-24 text-primary/40" />
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="md:col-span-2">
              <h1 className="text-3xl font-bold mb-2" data-testid="text-property-name">{property.name}</h1>
              <div className="flex items-center text-muted-foreground mb-4">
                <MapPin className="h-5 w-5 mr-2" />
                <span>{property.address}</span>
              </div>

              {property.agents && property.agents.length > 0 && (
                <div className="flex flex-wrap gap-4 mb-6 border-y py-4" data-testid="section-leasing-agents-relocated">
                  {property.agents.map(agent => (
                    <div key={agent.id} className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <User className="h-4 w-4 text-primary/60" />
                      </div>
                      <div className="text-sm">
                        <p className="font-semibold leading-none">{agent.firstName} {agent.lastName}</p>
                        <p className="text-xs text-muted-foreground capitalize mt-1">
                          {agent.role === "AGENT" ? "Leasing Agent" : agent.role === "MANAGER" ? "Property Manager" : agent.role}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {(!property.agents || property.agents.length === 0) && (
                <div className="mb-6 border-y py-4 text-sm text-muted-foreground">
                  Contact the leasing office for more information.
                </div>
              )}

              {property.headline && (
                <p className="text-xl text-muted-foreground mb-4">{property.headline}</p>
              )}

              {property.publicDescription && (
                <div className="prose prose-slate max-w-none mb-8">
                  <p>{property.publicDescription}</p>
                </div>
              )}

              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-semibold">Available Units</h2>
                {vacantUnits.length > 0 && (
                  <Badge variant="secondary" className="text-sm">
                    {vacantUnits.length} {vacantUnits.length === 1 ? "unit" : "units"} available
                  </Badge>
                )}
              </div>

              {vacantUnits.length > 0 ? (
                <div className="grid gap-4">
                  {vacantUnits.map(unit => (
                    <Link key={unit.id} href={`/p/${property.id}/units/${unit.id}`}>
                      <Card className="cursor-pointer hover:shadow-md transition-shadow group" data-testid={`card-unit-${unit.id}`}>
                        <CardContent className="p-0">
                          <div className="flex">
                            <div className="w-32 h-32 bg-gradient-to-br from-primary/10 to-primary/5 flex items-center justify-center flex-shrink-0 rounded-l-lg overflow-hidden">
                              {unit.photos.length > 0 ? (
                                <img src={unit.photos[0]} alt={unit.unitNumber} className="w-full h-full object-cover" />
                              ) : (
                                <Home className="h-8 w-8 text-primary/40" />
                              )}
                            </div>
                            <div className="flex-1 p-4 flex items-center justify-between min-w-0">
                              <div className="min-w-0">
                                <h3 className="font-semibold group-hover:text-primary transition-colors">
                                  Unit {unit.unitNumber}
                                </h3>
                                <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                                  <span className="flex items-center gap-1">
                                    <Bed className="h-4 w-4" /> {unit.bedrooms} bed
                                  </span>
                                  <span className="flex items-center gap-1">
                                    <Bath className="h-4 w-4" /> {unit.bathrooms} bath
                                  </span>
                                  {unit.sqft && (
                                    <span className="flex items-center gap-1">
                                      <Square className="h-4 w-4" /> {unit.sqft} sqft
                                    </span>
                                  )}
                                </div>
                                {unit.headline && (
                                  <p className="text-sm text-muted-foreground mt-2 truncate">{unit.headline}</p>
                                )}
                              </div>
                              <div className="text-right flex-shrink-0 ml-4">
                                {unit.currentRent && (
                                  <div className="text-lg font-semibold text-primary">
                                    ${unit.currentRent.toLocaleString()}/mo
                                  </div>
                                )}
                                <Badge variant="secondary" className="mt-1">Available</Badge>
                              </div>
                            </div>
                            <div className="flex items-center pr-4">
                              <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  ))}
                </div>
              ) : (
                <Card className="p-8 text-center">
                  <Home className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                  <p className="text-muted-foreground">No units currently available at this property</p>
                </Card>
              )}
            </div>

            <div className="space-y-6">
              <Card data-testid="card-book-tour">
                <CardContent className="p-6 text-center">
                  <h3 className="font-semibold mb-2">Interested in this property?</h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    Schedule a tour and see available units in person.
                  </p>
                  <BookTourModal
                    propertyId={property.id}
                    propertyName={property.name}
                    timezone={property.timezone || "America/Chicago"}
                  />
                </CardContent>
              </Card>

              <Card className="sticky top-4">
                <CardContent className="p-6">
                  <h3 className="font-semibold mb-4">Property Details</h3>
                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Location</dt>
                      <dd className="font-medium">{property.address}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Total Units</dt>
                      <dd className="font-medium">{property.units.length}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Available</dt>
                      <dd className="font-medium text-green-700">{vacantUnits.length} units</dd>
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
