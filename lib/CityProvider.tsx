"use client";

import { createContext, useContext, ReactNode, useMemo } from "react";
import { useParams } from "next/navigation";

interface CityContextValue {
  slug: string;
}

const CityContext = createContext<CityContextValue | null>(null);

export function useCity() {
  const ctx = useContext(CityContext);
  if (!ctx) throw new Error("useCity must be used within CityProvider");
  return ctx;
}

export function CityProvider({ children }: { children: ReactNode }) {
  const params = useParams();
  const slug = (params?.slug as string) || "main";

  const value = useMemo(() => ({ slug }), [slug]);

  return (
    <CityContext.Provider value={value}>
      {children}
    </CityContext.Provider>
  );
}
