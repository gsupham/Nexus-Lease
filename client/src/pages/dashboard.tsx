import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Building2, Users, Calendar, Zap, Database, AlertCircle, ChevronRight } from "lucide-react";
import { toast } from "sonner";

interface Property {
  id: string;
  name: string;
  address: string;
  timezone: string;
  vacantCount: number;
  totalCount: number;
}

export default function Dashboard() {
  const queryClient = useQueryClient();

  const { data: properties, isLoading } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  const { data: negotiations } = useQuery({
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

  const simulateLeadMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/simulate/lead", { method: "POST" });
      if (!res.ok) throw new Error("Failed to simulate lead");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activeNegotiations"] });
      toast.success("Inbound lead simulated");
    },
  });

  const simulatePMSMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/simulate/pms-update", { method: "POST" });
      if (!res.ok) throw new Error("Failed to simulate PMS update");
      return res.json();
    },
    onSuccess: () => {
      toast.success("PMS update simulated");
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading data bus...</p>
        </div>
      </div>
    );
  }

  if (!properties || properties.length === 0) {
    return (
      <div className="p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Dashboard</h1>
          <p className="text-muted-foreground">Shadow System of Record</p>
        </div>

        <Card className="border-2 border-dashed border-border">
          <CardContent className="pt-12 pb-12 text-center">
            <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
            <h2 className="text-2xl font-semibold mb-2">No Data Loaded</h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Initialize the system with mock data to see properties, units, and active negotiations.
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

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-2" data-testid="text-dashboard-title">Dashboard</h1>
          <p className="text-muted-foreground">Shadow System of Record</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => simulateLeadMutation.mutate()}
            disabled={simulateLeadMutation.isPending}
            data-testid="button-simulate-lead"
          >
            <Users className="mr-2 h-4 w-4" />
            Simulate Lead
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => simulatePMSMutation.mutate()}
            disabled={simulatePMSMutation.isPending}
            data-testid="button-simulate-pms"
          >
            <AlertCircle className="mr-2 h-4 w-4" />
            Simulate PMS Update
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Card className="border-primary/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Total Properties</p>
                <p className="text-3xl font-bold" data-testid="text-total-properties">
                  {properties.length}
                </p>
              </div>
              <Building2 className="h-10 w-10 text-primary opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-accent/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Total Units</p>
                <p className="text-3xl font-bold" data-testid="text-total-units">
                  {properties.reduce((sum, p) => sum + p.totalCount, 0)}
                </p>
              </div>
              <Calendar className="h-10 w-10 text-accent opacity-50" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-chart-3/20">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Active Negotiations</p>
                <p className="text-3xl font-bold" data-testid="text-active-negotiations">
                  {negotiations?.length || 0}
                </p>
              </div>
              <Zap className="h-10 w-10 text-chart-3 opacity-50" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-bold">Properties Overview</h2>
        <Link href="/properties">
          <Button variant="ghost" size="sm">
            View All <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {properties.slice(0, 4).map((property) => (
          <Link key={property.id} href={`/properties/${property.id}`}>
            <Card 
              className="hover:border-primary/40 transition-all cursor-pointer group" 
              data-testid={`card-property-${property.id}`}
            >
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold group-hover:text-primary transition-colors">
                        {property.name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {property.vacantCount} vacant / {property.totalCount} total
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary" />
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
