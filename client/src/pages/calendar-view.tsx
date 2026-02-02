import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, Database, Zap, Building, Clock, ChevronRight, Home } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { format, addDays, startOfDay, addHours } from "date-fns";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
  vacantCount: number;
  totalCount: number;
}

interface Unit {
  id: string;
  propertyId: string;
  unitNumber: string;
  status: "Vacant" | "Occupied" | "Notice";
  bedrooms: number;
  bathrooms: string;
  assignedAgentId: string | null;
}

interface SoftLock {
  id: string;
  slotId: string;
  prospectId: string;
  expiresAt: string;
  createdAt: string;
}

interface AvailabilityEntry {
  id: string;
  unitId: string;
  startTimeUtc: string;
  endTimeUtc: string;
  status: "AVAILABLE" | "SOFT_LOCK" | "BOOKED" | "PMS_BLOCKED";
}

export default function CalendarView() {
  const queryClient = useQueryClient();
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedDate] = useState(new Date());

  const { data: properties, isLoading: propertiesLoading } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  const { data: units } = useQuery<Unit[]>({
    queryKey: ["units", selectedPropertyId],
    queryFn: async () => {
      const url = selectedPropertyId 
        ? `/api/units?propertyId=${selectedPropertyId}` 
        : "/api/units";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch units");
      return res.json();
    },
    enabled: !!selectedPropertyId,
  });

  const { data: softLocks } = useQuery<SoftLock[]>({
    queryKey: ["softLocks"],
    queryFn: async () => {
      const res = await fetch("/api/soft-locks");
      if (!res.ok) throw new Error("Failed to fetch soft locks");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/seed", { method: "POST" });
      if (!res.ok) throw new Error("Failed to seed data");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      toast.success("Mock data seeded successfully");
    },
  });

  const vacantUnits = units?.filter(u => u.status === "Vacant") || [];

  if (propertiesLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading calendar...</p>
        </div>
      </div>
    );
  }

  if (!properties || properties.length === 0) {
    return (
      <div className="p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Master Calendar</h1>
          <p className="text-muted-foreground">Unified view of all property schedules</p>
        </div>

        <Card className="border-2 border-dashed border-border">
          <CardContent className="pt-12 pb-12 text-center">
            <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
            <h2 className="text-2xl font-semibold mb-2">No Properties Found</h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Initialize the system with mock data to view calendars.
            </p>
            <Button
              size="lg"
              onClick={() => seedMutation.mutate()}
              disabled={seedMutation.isPending}
              data-testid="button-seed-data"
            >
              <Zap className="mr-2 h-5 w-5" />
              {seedMutation.isPending ? "Seeding..." : "Seed Mock Data"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeSoftLocksCount = softLocks?.filter(n => new Date(n.expiresAt) > new Date()).length || 0;
  const selectedProperty = properties.find(p => p.id === selectedPropertyId);
  const days = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(selectedDate), i));

  return (
    <div className="p-8">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2" data-testid="text-calendar-title">Master Calendar</h1>
          <p className="text-muted-foreground">Unified view of all property schedules</p>
        </div>
        <Select
          value={selectedPropertyId || ""}
          onValueChange={(value) => setSelectedPropertyId(value || null)}
        >
          <SelectTrigger className="w-64" data-testid="select-property">
            <SelectValue placeholder="Select a property" />
          </SelectTrigger>
          <SelectContent>
            {properties.map((property) => (
              <SelectItem key={property.id} value={property.id}>
                {property.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <Card className="border-primary/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Properties</p>
                <p className="text-3xl font-bold">{properties.length}</p>
              </div>
              <Building className="h-10 w-10 text-primary opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-chart-3/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Vacant Units</p>
                <p className="text-3xl font-bold text-chart-3">
                  {properties.reduce((sum, p) => sum + p.vacantCount, 0)}
                </p>
              </div>
              <Home className="h-10 w-10 text-chart-3 opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-accent/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Active Negotiations</p>
                <p className="text-3xl font-bold text-accent">{activeSoftLocksCount}</p>
              </div>
              <Clock className="h-10 w-10 text-accent opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-muted">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Week of</p>
                <p className="text-lg font-bold">{format(selectedDate, "MMM d, yyyy")}</p>
              </div>
              <Calendar className="h-10 w-10 text-muted-foreground opacity-50" />
            </div>
          </CardContent>
        </Card>
      </div>

      {!selectedPropertyId ? (
        <Card>
          <CardHeader>
            <CardTitle>Property Quick Links</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {properties.map((property) => (
                <button
                  key={property.id}
                  onClick={() => setSelectedPropertyId(property.id)}
                  className="flex items-center justify-between p-4 rounded-lg border hover:border-primary/50 hover:bg-muted/50 transition-colors text-left"
                  data-testid={`button-property-${property.id}`}
                >
                  <div>
                    <p className="font-semibold">{property.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {property.vacantCount} vacant / {property.totalCount} units
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{selectedProperty?.name} - Vacant Units</span>
              <Badge variant="outline">{vacantUnits.length} units</Badge>
            </CardTitle>
            <div className="flex gap-4 mt-2 flex-wrap text-sm">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded bg-chart-3"></div>
                <span className="text-muted-foreground">Available</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded bg-accent"></div>
                <span className="text-muted-foreground">Negotiating</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded bg-primary"></div>
                <span className="text-muted-foreground">Booked</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded bg-destructive"></div>
                <span className="text-muted-foreground">Blocked</span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {vacantUnits.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                No vacant units available for this property.
              </p>
            ) : (
              <div className="space-y-4">
                {vacantUnits.slice(0, 5).map((unit) => (
                  <div key={unit.id} className="border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <Home className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-semibold">Unit {unit.unitNumber}</p>
                          <p className="text-sm text-muted-foreground">
                            {unit.bedrooms === 0 ? "Studio" : `${unit.bedrooms} bed`} / {unit.bathrooms} bath
                          </p>
                        </div>
                      </div>
                      <Link href={`/units/${unit.id}`}>
                        <Button variant="outline" size="sm" data-testid={`button-view-unit-${unit.id}`}>
                          View Calendar
                          <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {days.map((day, i) => (
                        <div key={i} className="text-center">
                          <p className="text-xs text-muted-foreground mb-1">{format(day, "EEE")}</p>
                          <div className="h-8 rounded bg-chart-3/20 flex items-center justify-center">
                            <span className="text-xs text-muted-foreground">{format(day, "d")}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {vacantUnits.length > 5 && (
                  <p className="text-center text-muted-foreground">
                    +{vacantUnits.length - 5} more units
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
