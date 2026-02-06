import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Building2, Calendar, LayoutDashboard, Settings, Zap, Users, PanelLeft, MessageSquare, Info, Activity, LogOut, User, ExternalLink } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/components/ui/sidebar";

interface LayoutProps {
  children: React.ReactNode;
}

const navItems = [
  { href: "/", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/leads", icon: MessageSquare, label: "Leads" },
  { href: "/calendar", icon: Calendar, label: "Calendar" },
  { href: "/properties", icon: Building2, label: "Properties" },
  { href: "/agents", icon: Users, label: "Agents" },
  { href: "/admin", icon: Activity, label: "Admin" },
  { href: "/about", icon: Info, label: "About" },
];

export function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const { user, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
  };

  return (
    <SidebarProvider defaultOpen={true}>
      <Sidebar variant="sidebar" collapsible="icon">
        <SidebarHeader className="border-b border-sidebar-border pb-4">
          <Link href="/">
            <div className="flex items-center gap-2 px-2 cursor-pointer">
              <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
                <Zap className="h-5 w-5 text-primary-foreground" />
              </div>
              <div className="group-data-[collapsible=icon]:hidden">
                <h1 className="text-lg font-bold text-primary tracking-tight font-[var(--font-display)]">NEXUS</h1>
                <p className="text-[10px] text-muted-foreground -mt-1">LEASE</p>
              </div>
            </div>
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Navigation</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => {
                  const isActive = location === item.href || 
                    (item.href !== "/" && location.startsWith(item.href));
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                        <Link href={item.href} data-testid={`nav-${item.label.toLowerCase()}`}>
                          <item.icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Public</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild tooltip="View Public Site">
                    <a href="/p" target="_blank" rel="noopener noreferrer" data-testid="nav-public-site">
                      <ExternalLink className="h-4 w-4" />
                      <span>View Public Site</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border pt-4">
          <SidebarMenu>
            {user && (
              <SidebarMenuItem>
                <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground group-data-[collapsible=icon]:justify-center">
                  <User className="h-4 w-4 shrink-0" />
                  <span className="truncate group-data-[collapsible=icon]:hidden" data-testid="text-user-name">{user.name}</span>
                </div>
              </SidebarMenuItem>
            )}
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="Log out" onClick={handleLogout} data-testid="button-logout">
                <LogOut className="h-4 w-4" />
                <span>Log out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <header className="flex h-14 items-center gap-4 border-b bg-background px-4 lg:h-[60px]">
          <SidebarTrigger className="h-8 w-8" />
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
