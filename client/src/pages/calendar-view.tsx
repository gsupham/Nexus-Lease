import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, Database, Zap } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
  vacantCount: number;
  totalCount: number;
}

interface ActiveNegotiation {
  id: string;
  prospectId: string;
  unitId: string;
  startTimeUtc: string;
  expiresAtUtc: string;
}

export default function CalendarView() {
  const queryClient = useQueryClient();

  const { data: properties, isLoading: propertiesLoading } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  const { data: negotiations } = useQuery<ActiveNegotiation[]>({
    queryKey: ["activeNegotiations"],
    queryFn: async () => {
      const res = await fetch("/api/active-negotiations");
      if (!res.ok) throw new Error("Failed to fetch negotiations");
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

  const activeNegotiationsCount = negotiations?.filter(n => new Date(n.expiresAtUtc) > new Date()).length || 0;

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2" data-testid="text-calendar-title">Master Calendar</h1>
        <p className="text-muted-foreground">Unified view of all property schedules</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Card className="border-primary/30">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Properties</p>
                <p className="text-3xl font-bold">{properties.length}</p>
              </div>
              <Calendar className="h-10 w-10 text-primary opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-chart-3/30">
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-1">Total Vacant Units</p>
              <p className="text-3xl font-bold text-chart-3">
                {properties.reduce((sum, p) => sum + p.vacantCount, 0)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-accent/30">
          <CardContent className="pt-6">
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-1">Active Soft Locks</p>
              <p className="text-3xl font-bold text-accent">{activeNegotiationsCount}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Property Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-center py-8">
            Select a property from the Properties page to view its detailed unit calendar.
            <br />
            <span className="text-sm">
              The master calendar aggregation will be built based on the unit-level calendar patterns.
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
