import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Calendar, ChevronRight, Home, Users, MapPin, Clock } from "lucide-react";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
}

interface Unit {
  id: string;
  propertyId: string;
  unitNumber: string;
  status: "Vacant" | "Occupied" | "Notice";
  currentRent: number | null;
}

interface Agent {
  id: string;
  name: string;
  email: string;
}

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>();

  const { data: property, isLoading: propertyLoading } = useQuery<Property>({
    queryKey: ["property", id],
    queryFn: async () => {
      const res = await fetch(`/api/properties/${id}`);
      if (!res.ok) throw new Error("Failed to fetch property");
      return res.json();
    },
  });

  const { data: units } = useQuery<Unit[]>({
    queryKey: ["units", id],
    queryFn: async () => {
      const res = await fetch(`/api/units?propertyId=${id}`);
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
    enabled: !!id,
  });

  const { data: agents } = useQuery<Agent[]>({
    queryKey: ["agents", id],
    queryFn: async () => {
      const res = await fetch(`/api/agents?propertyId=${id}`);
      if (!res.ok) throw new Error("Failed to fetch agents");
      return res.json();
    },
    enabled: !!id,
  });

  if (propertyLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading property...</p>
        </div>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Property not found.</p>
      </div>
    );
  }

  const vacantUnits = units?.filter(u => u.status === "Vacant") || [];
  const occupiedUnits = units?.filter(u => u.status === "Occupied") || [];
  const noticeUnits = units?.filter(u => u.status === "Notice") || [];

  return (
    <div className="p-8">
      <div className="mb-6">
        <Link href="/properties">
          <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Properties
          </Button>
        </Link>

        <h1 className="text-3xl font-bold mb-4" data-testid="text-property-name">{property.name}</h1>
        
        <Card className="mb-6">
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-start gap-3" data-testid="property-address">
                <MapPin className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-muted-foreground">Address</p>
                  <p className="font-medium">{property.address}</p>
                </div>
              </div>
              <div className="flex items-start gap-3" data-testid="property-timezone">
                <Clock className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-muted-foreground">Timezone</p>
                  <p className="font-medium">{property.timezone.replace("America/", "").replace("_", " ")}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <Card className="border-chart-3/30">
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-3xl font-bold text-chart-3">{vacantUnits.length}</p>
              <p className="text-sm text-muted-foreground">Vacant</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-primary/30">
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-3xl font-bold text-primary">{occupiedUnits.length}</p>
              <p className="text-sm text-muted-foreground">Occupied</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-chart-4/30">
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-3xl font-bold text-chart-4">{noticeUnits.length}</p>
              <p className="text-sm text-muted-foreground">Notice</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-3xl font-bold">{agents?.length || 0}</p>
              <p className="text-sm text-muted-foreground">Agents</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {agents && agents.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
            <Users className="h-5 w-5" />
            Leasing Agents
          </h2>
          <div className="flex gap-2 flex-wrap">
            {agents.map(agent => (
              <Badge key={agent.id} variant="secondary" className="text-sm py-1 px-3">
                {agent.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
          <Home className="h-5 w-5" />
          Units
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {units?.map(unit => (
            <Link key={unit.id} href={`/units/${unit.id}`}>
              <Card 
                className="hover:border-primary/40 transition-all cursor-pointer group"
                data-testid={`card-unit-${unit.id}`}
              >
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`h-3 w-3 rounded-full ${
                        unit.status === "Vacant" ? "bg-chart-3" :
                        unit.status === "Occupied" ? "bg-primary" :
                        "bg-chart-4"
                      }`} />
                      <div>
                        <p className="font-semibold group-hover:text-primary transition-colors">
                          Unit {unit.unitNumber}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {unit.currentRent ? `$${unit.currentRent}/mo` : "—"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge 
                        variant={unit.status === "Vacant" ? "default" : "secondary"}
                        className={unit.status === "Vacant" ? "bg-chart-3 hover:bg-chart-3" : ""}
                      >
                        {unit.status}
                      </Badge>
                      <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
