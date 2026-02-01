import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, Mail, Building, Calendar as CalendarIcon } from "lucide-react";

interface Agent {
  id: string;
  name: string;
  email: string;
  propertyIdLink: string | null;
  calendarUri: string | null;
}

interface Property {
  id: string;
  name: string;
}

export default function AgentsPage() {
  const { data: agents, isLoading: agentsLoading } = useQuery<Agent[]>({
    queryKey: ["agents"],
    queryFn: async () => {
      const res = await fetch("/api/agents");
      if (!res.ok) throw new Error("Failed to fetch agents");
      return res.json();
    },
  });

  const { data: properties } = useQuery<Property[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await fetch("/api/properties");
      if (!res.ok) throw new Error("Failed to fetch properties");
      return res.json();
    },
  });

  if (agentsLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  const getPropertyName = (id: string | null) => {
    if (!id) return "Unassigned";
    return properties?.find(p => p.id === id)?.name || "Unknown Property";
  };

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2 flex items-center gap-2">
          <Users className="h-8 w-8 text-primary" />
          Leasing Agents
        </h1>
        <p className="text-muted-foreground">Manage and view all leasing agents across your properties.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {agents?.map((agent) => (
          <Link key={agent.id} href={`/agents/${agent.id}`}>
            <Card className="hover:border-primary/40 transition-all group cursor-pointer" data-testid={`card-agent-${agent.id}`}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between">
                  <span className="group-hover:text-primary transition-colors">{agent.name}</span>
                  <Badge variant="outline" className="font-normal">Agent</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Mail className="h-4 w-4 shrink-0" />
                    <span className="truncate">{agent.email}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Building className="h-4 w-4 shrink-0" />
                    <span>{getPropertyName(agent.propertyIdLink)}</span>
                  </div>
                  {agent.calendarUri && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CalendarIcon className="h-4 w-4 shrink-0" />
                      <span className="truncate italic">Calendar Integrated</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
