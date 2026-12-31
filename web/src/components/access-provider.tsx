"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { WebAccess } from "@/lib/access";
import { NAV, type NavItem } from "@/lib/nav";
import { showsFeature } from "../../../src/contracts/access/features";

const AccessContext = createContext<WebAccess>({ access: null, admin: false, coaches: false });

/** The layout's answer to "what can this account use", for client components. */
export function AccessProvider({ value, children }: { value: WebAccess; children: ReactNode }) {
  return <AccessContext value={value}>{children}</AccessContext>;
}

/** The pages this account can open: the sidebar, Ctrl+K and the G-shortcuts all use this. */
export function useNav(): NavItem[] {
  const { access, admin, coaches } = useContext(AccessContext);
  return useMemo(() => NAV.filter((n) => (!n.feature || showsFeature(access, n.feature)) && (!n.admin || admin) && (!n.coaches || coaches)), [access, admin, coaches]);
}
