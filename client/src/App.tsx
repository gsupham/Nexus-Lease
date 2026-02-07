import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Layout } from "@/components/layout";
import LoginPage from "@/pages/login";
import LandingPage from "@/pages/landing";
import Dashboard from "@/pages/dashboard";
import Properties from "@/pages/properties";
import PropertyDetail from "@/pages/property-detail";
import UnitDetail from "@/pages/unit-detail";
import AgentsPage from "@/pages/agents";
import AgentDetailPage from "@/pages/agent-detail";
import LeadsPage from "@/pages/leads";
import LeadDetailPage from "@/pages/lead-detail";
import CalendarView from "@/pages/calendar-view";
import AdminPage from "@/pages/admin";
import About from "@/pages/about";
import NotFound from "@/pages/not-found";
import { PublicPropertyListWrapper, PublicPropertyPageWrapper, PublicUnitPageWrapper } from "@/pages/public/public-wrapper";

function ProtectedRouter() {
  return (
    <ProtectedRoute>
      <Layout>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/properties" component={Properties} />
          <Route path="/properties/:id" component={PropertyDetail} />
          <Route path="/units/:id" component={UnitDetail} />
          <Route path="/agents" component={AgentsPage} />
          <Route path="/agents/:id" component={AgentDetailPage} />
          <Route path="/leads" component={LeadsPage} />
          <Route path="/leads/:id" component={LeadDetailPage} />
          <Route path="/calendar" component={CalendarView} />
          <Route path="/admin" component={AdminPage} />
          <Route path="/about" component={About} />
          <Route component={NotFound} />
        </Switch>
      </Layout>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Switch>
            <Route path="/landing" component={LandingPage} />
            <Route path="/login" component={LoginPage} />
            <Route path="/p" component={PublicPropertyListWrapper} />
            <Route path="/p/:id" component={PublicPropertyPageWrapper} />
            <Route path="/p/:propertyId/units/:unitId" component={PublicUnitPageWrapper} />
            <Route component={ProtectedRouter} />
          </Switch>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
