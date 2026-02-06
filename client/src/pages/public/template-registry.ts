import { lazy, type ComponentType } from "react";

export type TemplateName = "modern" | "classic" | "minimal";

export interface TemplateSet {
  PropertyList: ComponentType;
  PropertyPage: ComponentType;
  UnitPage: ComponentType;
}

const templates: Record<TemplateName, TemplateSet> = {
  modern: {
    PropertyList: lazy(() => import("./property-list")),
    PropertyPage: lazy(() => import("./property-page")),
    UnitPage: lazy(() => import("./unit-page")),
  },
  classic: {
    PropertyList: lazy(() => import("./templates/classic/property-list")),
    PropertyPage: lazy(() => import("./templates/classic/property-page")),
    UnitPage: lazy(() => import("./templates/classic/unit-page")),
  },
  minimal: {
    PropertyList: lazy(() => import("./templates/minimal/property-list")),
    PropertyPage: lazy(() => import("./templates/minimal/property-page")),
    UnitPage: lazy(() => import("./templates/minimal/unit-page")),
  },
};

export function getTemplateSet(name: string): TemplateSet {
  return templates[name as TemplateName] || templates.modern;
}
