import type { ReactNode } from "react";
import type { AnalysisResult, DefenseKit, ReputationReport, User } from "../types";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

const AppContext = createContext<ReturnType<typeof useAppState> | null>(null);
const SESSION_STORAGE_KEY = "deeptrust_session";

type Session = { user: User; token: string };

function restoreSession(): Session | null {
  try {
    const session = JSON.parse(window.sessionStorage.getItem(SESSION_STORAGE_KEY) || "null");
    return typeof session?.token === "string" && session.user?.id ? session : null;
  } catch {
    return null;
  }
}

function useAppState() {
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [defenseKit, setDefenseKit] = useState<DefenseKit | null>(null);
  const [reputationReport, setReputationReport] = useState<ReputationReport | null>(null);
  const [explanationMode, setExplanationMode] = useState("simple");
  const [session, setSession] = useState(restoreSession);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.removeItem("deeptrust_user");
    } catch {
      // A blocked storage API does not prevent sign-in for the current page.
    }
  }, []);

  const setUser = (user: User | null, token?: string) => {
    const nextSession = user && token ? { user, token } : null;
    setSession(nextSession);

    try {
      if (nextSession) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch (error) {
      console.warn(`Unable to persist user session: ${error.message}`);
    }
  };

  const value = useMemo(
    () => ({
      analysisResult,
      setAnalysisResult,
      defenseKit,
      setDefenseKit,
      reputationReport,
      setReputationReport,
      explanationMode,
      setExplanationMode,
      user: session?.user ?? null,
      sessionToken: session?.token ?? null,
      setUser,
      loading,
      setLoading,
    }),
    [
      analysisResult,
      defenseKit,
      reputationReport,
      explanationMode,
      session,
      loading,
    ]
  );

  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  return <AppContext.Provider value={useAppState()}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const context = useContext(AppContext);

  if (!context) {
    throw new Error("useAppContext must be used within an AppProvider");
  }

  return context;
}
