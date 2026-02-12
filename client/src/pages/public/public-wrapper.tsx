import { Suspense, createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { getTemplateSet } from "./template-registry";
import { ChatWidget } from "./chat-widget";

interface SiteConfig {
  template: string;
  tenantName: string;
}

const SiteConfigContext = createContext<SiteConfig>({ template: "modern", tenantName: "Nexus Properties" });

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}

function useSiteConfigQuery() {
  return useQuery<SiteConfig>({
    queryKey: ["public-site-config"],
    queryFn: async () => {
      const res = await fetch("/api/public/site-config");
      if (!res.ok) return { template: "modern", tenantName: "Nexus Properties" };
      const data = await res.json();
      return data.data || data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
}

function WithSiteConfig({ children }: { children: (config: SiteConfig) => React.ReactNode }) {
  const { data: config } = useSiteConfigQuery();
  const resolved = config || { template: "modern", tenantName: "Nexus Properties" };
  return (
    <SiteConfigContext.Provider value={resolved}>
      <div className="public-theme">
        {children(resolved)}
        <ChatWidget />
      </div>
    </SiteConfigContext.Provider>
  );
}

export function PublicPropertyListWrapper() {
  return (
    <WithSiteConfig>
      {(config) => {
        const Component = getTemplateSet(config.template).PropertyList;
        return <Suspense fallback={<LoadingFallback />}><Component /></Suspense>;
      }}
    </WithSiteConfig>
  );
}

export function PublicPropertyPageWrapper() {
  return (
    <WithSiteConfig>
      {(config) => {
        const Component = getTemplateSet(config.template).PropertyPage;
        return <Suspense fallback={<LoadingFallback />}><Component /></Suspense>;
      }}
    </WithSiteConfig>
  );
}

export function PublicUnitPageWrapper() {
  return (
    <WithSiteConfig>
      {(config) => {
        const Component = getTemplateSet(config.template).UnitPage;
        return <Suspense fallback={<LoadingFallback />}><Component /></Suspense>;
      }}
    </WithSiteConfig>
  );
}
