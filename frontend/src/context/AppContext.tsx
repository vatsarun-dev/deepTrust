import type { ReactNode } from "react";
import type { AnalysisResult, ComplaintDraft, DefenseKit, ReputationReport, User } from "../types";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

const AppContext = createContext<ReturnType<typeof useAppState> | null>(null);
const USER_STORAGE_KEY = "deeptrust_user";

function useAppState() {
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [complaintDraft, setComplaintDraft] = useState<ComplaintDraft | null>(null);
  const [lastComplaint, setLastComplaint] = useState<{ _id: string } | null>(null);
  const [defenseKit, setDefenseKit] = useState<DefenseKit | null>(null);
  const [reputationReport, setReputationReport] = useState<ReputationReport | null>(null);
  const [explanationMode, setExplanationMode] = useState("simple");
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const storedUser = window.localStorage.getItem(USER_STORAGE_KEY);

      if (storedUser) {
        setUserState(JSON.parse(storedUser));
      }
    } catch (error) {
      console.warn(`Unable to restore saved user session: ${error.message}`);
    }
  }, []);

  const setUser = (nextUser: User | null) => {
    setUserState(nextUser);

    try {
      if (nextUser) {
        window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
      } else {
        window.localStorage.removeItem(USER_STORAGE_KEY);
      }
    } catch (error) {
      console.warn(`Unable to persist user session: ${error.message}`);
    }
  };

  const value = useMemo(
    () => ({
      analysisResult,
      setAnalysisResult,
      complaintDraft,
      setComplaintDraft,
      lastComplaint,
      setLastComplaint,
      defenseKit,
      setDefenseKit,
      reputationReport,
      setReputationReport,
      explanationMode,
      setExplanationMode,
      user,
      setUser,
      loading,
      setLoading,
    }),
    [
      analysisResult,
      complaintDraft,
      lastComplaint,
      defenseKit,
      reputationReport,
      explanationMode,
      user,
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
