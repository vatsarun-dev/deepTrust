import { useState } from "react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

type GuidanceState =
  | { status: "idle" | "confirm" | "declined" | "loading" | "error" }
  | { status: "ready"; steps: string[] };

export default function ImageGuidance({ score }: { score: number }) {
  const [guidance, setGuidance] = useState<GuidanceState>({ status: "idle" });

  const requestGuidance = async () => {
    setGuidance({ status: "loading" });
    try {
      const response = await fetch(`${API_BASE_URL}/api/image-guidance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depictsMe: true, score }),
      });
      const result = await response.json();
      if (!response.ok || !Array.isArray(result?.steps)) throw new Error("Guidance request failed.");
      setGuidance({ status: "ready", steps: result.steps });
    } catch {
      setGuidance({ status: "error" });
    }
  };

  return (
    <section className="mt-4 space-y-3 border-t border-white/10 pt-4" aria-label="What should I do?">
      {guidance.status === "idle" ? (
        <button type="button" className="dt-button-muted" onClick={() => setGuidance({ status: "confirm" })}>
          What should I do?
        </button>
      ) : <h4 className="font-semibold">What should I do?</h4>}

      <div aria-live="polite">
        {guidance.status === "confirm" && (
          <div className="space-y-3">
            <p>Does this image depict you?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="dt-button" onClick={requestGuidance}>Yes</button>
              <button type="button" className="dt-button-muted" onClick={() => setGuidance({ status: "declined" })}>No</button>
            </div>
          </div>
        )}
        {guidance.status === "declined" && <p className="text-sm text-white/70">This guidance ends here.</p>}
        {guidance.status === "loading" && <p>Generating guidance…</p>}
        {guidance.status === "error" && (
          <div className="space-y-3">
            <p>AI guidance is unavailable right now. Please try again.</p>
            <button type="button" className="dt-button-muted" onClick={requestGuidance}>Try again</button>
          </div>
        )}
        {guidance.status === "ready" && (
          <div className="space-y-3 text-sm leading-6 text-white/80">
            <p>General reporting and legal information</p>
            <ol className="list-decimal space-y-2 pl-5">
              {guidance.steps.map((step, index) => <li key={index}>{step}</li>)}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
