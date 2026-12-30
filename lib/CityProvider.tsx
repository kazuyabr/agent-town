"use client";

import {
  createContext,
  useContext,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useParams } from "next/navigation";

interface CityContextValue {
  slug: string;
  selectedTownId: string | null;
  setSelectedTownId: (townId: string | null) => void;
}

const CityContext = createContext<CityContextValue | null>(null);

export function useCity() {
  const ctx = useContext(CityContext);
  if (!ctx) throw new Error("useCity must be used within CityProvider");
  return ctx;
}

export function CityProvider({ children, accountId }: { children: ReactNode; accountId?: string }) {
  const params = useParams();
  const baseSlug = (params?.slug as string) || "main";
  const [selection, setSelection] = useState<{ accountId?: string; townId: string | null }>({
    accountId,
    townId: null,
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync persisted account selection after hydration
    setSelection({
      accountId,
      townId: accountId ? localStorage.getItem(`agent-town:active-town:${accountId}`) : null,
    });
  }, [accountId]);

  const selectedTownId = selection.accountId === accountId ? selection.townId : null;
  const setSelectedTownId = useCallback(
    (townId: string | null) => {
      setSelection({ accountId, townId });
      if (!accountId) return;
      if (townId) {
        localStorage.setItem(`agent-town:active-town:${accountId}`, townId);
      } else {
        localStorage.removeItem(`agent-town:active-town:${accountId}`);
      }
    },
    [accountId],
  );

  const activeSlug = selectedTownId ?? baseSlug;
  const slug = accountId ? `${accountId}:${activeSlug}` : activeSlug;

  const value = useMemo(
    () => ({ slug, selectedTownId, setSelectedTownId }),
    [slug, selectedTownId, setSelectedTownId],
  );

  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}
