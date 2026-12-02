import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAppContext } from "../context/AppContext.tsx";
import type { PostStatus, ReportCase, ReportPost } from "../reportMisuse.ts";
import { ncrpEvidence, ncrpUrl, postStatuses, removalRequest, scanSummary, youtubePrivacyUrl } from "../reportMisuse.ts";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";
const inputClass = "mt-1 w-full rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-white";
const panelClass = "space-y-4 rounded-2xl border border-white/15 bg-white/5 p-5 sm:p-6";
type CaseSummary = { id: string; label: string; updatedAt: string };
type CaseRequest = (path?: string, method?: string, body?: object) => Promise<Response>;

function PostFields({ required = false }: { required?: boolean }) {
  return (
    <>
      <label className="block">Post URL <input className={inputClass} type="url" name="url" maxLength={2048} required={required} /></label>
      <label className="block">Account or channel name (optional) <input className={inputClass} name="account" maxLength={200} /></label>
      <label className="block">Dates or video timestamps (optional) <input className={inputClass} name="timestamps" maxLength={250} placeholder="For example, first seen 12 Nov or 0:32–0:48" /></label>
    </>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-2">
      <label className="block">{label}
        <textarea className={inputClass} value={value} rows={value.includes("\n") ? 7 : 2} readOnly onFocus={event => event.currentTarget.select()} />
      </label>
      <button type="button" className="dt-button-muted" onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setMessage("Copied.");
        } catch {
          setMessage("Select the text to copy it manually.");
        }
      }}>Copy {label.toLowerCase()}</button>
      <span className="ml-2 text-sm text-white/75" role="status">{message}</span>
    </div>
  );
}

function PostCard({ post, report, index, save }: {
  post: ReportPost; report: ReportCase; index: number;
  save: (path: string, method: string, body: object) => Promise<boolean>;
}) {
  const [prepared, setPrepared] = useState(false);
  const [status, setStatus] = useState<PostStatus>(post.status);
  const request = removalRequest(report, post);
  return (
    <article className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{index === 0 ? "Original post" : `Repost ${index}`}</h3>
        <span className="rounded-full border border-white/20 px-3 py-1 text-sm">{post.status}</span>
      </div>
      <a href={post.url} target="_blank" rel="noreferrer" className="block break-all text-white/80 underline">{post.url}</a>
      <button type="button" className="dt-button-muted" aria-expanded={prepared} onClick={() => setPrepared(!prepared)}>Prepare removal request</button>
      {prepared && <div className="space-y-3">
        <p className="text-sm text-white/75">{request.youtube
          ? "Use YouTube’s privacy process. Include the exact timestamps and explain how the content identifies you."
          : "Use the site’s privacy, impersonation, or abuse reporting process to send this request."}</p>
        <CopyField label="Removal request" value={request.text} />
        {request.youtube && <a className="inline-block underline" href={youtubePrivacyUrl} target="_blank" rel="noreferrer">Open YouTube’s Privacy Complaint Process</a>}
      </div>}
      <form className="space-y-3 border-t border-white/15 pt-4" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void save(`/${report.id}/posts/${post.id}`, "PATCH", {
          ...Object.fromEntries(fields), currentStatus: post.status, confirmed: fields.has("confirmed"),
        });
      }}>
        <label className="block">Account or channel name <input className={inputClass} name="account" defaultValue={post.account} maxLength={200} /></label>
        <label className="block">Dates or video timestamps <input className={inputClass} name="timestamps" defaultValue={post.timestamps} maxLength={250} /></label>
        <label className="block">Platform status <select className={inputClass} name="status" value={status} onChange={event => setStatus(event.target.value as PostStatus)}>
          {postStatuses.map(option => <option key={option}>{option}</option>)}
        </select></label>
        {status !== post.status && <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="confirmed" required /> I confirm this status for this URL.</label>}
        <label className="block">Platform receipt or reference number <input className={inputClass} name="reference" defaultValue={post.reference} maxLength={250} /></label>
        <button className="dt-button-muted">Save post details</button>
      </form>
    </article>
  );
}

function CaseDashboard({ report, save, download }: {
  report: ReportCase;
  save: (path: string, method: string, body: object) => Promise<boolean>;
  download: () => void;
}) {
  const [showNcrp, setShowNcrp] = useState(false);
  return (
    <div className="space-y-5">
      <section className={panelClass}>
        <h2 className="text-xl font-semibold">Incident details</h2>
        <p className="whitespace-pre-wrap break-words">{report.description}</p>
        <p className="text-sm text-white/70">{scanSummary(report.scan)}</p>
        <details>
          <summary className="cursor-pointer underline">Edit description</summary>
          <form className="mt-3 space-y-3" onSubmit={event => {
            event.preventDefault();
            void save(`/${report.id}`, "PATCH", Object.fromEntries(new FormData(event.currentTarget)));
          }}>
            <label className="block">What happened? <textarea className={inputClass} name="description" defaultValue={report.description} rows={5} required maxLength={3000} /></label>
            <button className="dt-button-muted">Save description</button>
          </form>
        </details>
      </section>
      <h2 className="text-xl font-semibold">Posts and removal requests</h2>
      {report.posts.map((post, index) => <PostCard key={post.id} post={post} report={report} index={index} save={save} />)}
      <form className={panelClass} onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (await save(`/${report.id}/posts`, "POST", Object.fromEntries(new FormData(form)))) form.reset();
      }}>
        <h3 className="text-lg font-semibold">{report.posts.length ? "Add a repost" : "Add the original post"}</h3>
        <PostFields required />
        <button className="dt-button-muted">Add post</button>
      </form>

      <section className={panelClass}>
        <h2 className="text-xl font-semibold">National Cyber Crime Reporting Portal (India)</h2>
        <button type="button" className="dt-button-muted" aria-expanded={showNcrp} onClick={() => setShowNcrp(!showNcrp)}>Prepare NCRP complaint</button>
        <p className="text-sm text-white/75">{report.ncrpAcknowledgement
          ? `Acknowledgement recorded by you: ${report.ncrpAcknowledgement}. Verify filing status on NCRP.`
          : "No NCRP acknowledgement recorded. Submit the complaint on the official portal."}</p>
        {showNcrp && <div className="space-y-4">
          <p>Copy the fields relevant to the portal option you choose. Complete verification and submit on NCRP.</p>
          <CopyField label="Name" value={report.name} />
          <CopyField label="Email" value={report.email} />
          <CopyField label="Incident description" value={report.description} />
          <CopyField label="Evidence summary" value={ncrpEvidence(report)} />
          <a className="inline-block underline" href={ncrpUrl} target="_blank" rel="noreferrer">Open the official NCRP portal</a>
          <form className="space-y-3 border-t border-white/15 pt-4" onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save(`/${report.id}/ncrp`, "PATCH", {
              acknowledgement: fields.get("acknowledgement"), filedOnPortal: fields.has("filedOnPortal"),
            });
          }}>
            <label className="block">NCRP acknowledgement number <input className={inputClass} name="acknowledgement" defaultValue={report.ncrpAcknowledgement} maxLength={120} required /></label>
            <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="filedOnPortal" required /> I filed on NCRP and received this acknowledgement.</label>
            <button className="dt-button-muted">Save acknowledgement</button>
          </form>
        </div>}
      </section>
      <button type="button" className="dt-button-muted" onClick={download}>Download private case PDF</button>
    </div>
  );
}

function CaseWorkspace({ request, caseId, isNew, initialScan }: {
  request: CaseRequest; caseId?: string; isNew: boolean; initialScan?: string;
}) {
  const [scanToken, setScanToken] = useState(initialScan);
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [report, setReport] = useState<ReportCase | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (isNew) return;
    let active = true;
    void request(caseId ? `/${caseId}` : "").then(async response => {
      const data = await response.json();
      if (!active) return;
      if (caseId) setReport(data);
      else setCases(data.cases);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [caseId, isNew, request]);

  const save = async (path: string, method: string, body: object) => {
    setBusy(true);
    setError("");
    try {
      const response = await request(path, method, body);
      const updated: ReportCase = await response.json();
      if (isNew) navigate(`/complaint/${updated.id}`, { replace: true });
      else setReport(updated);
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setError("");
    try {
      const response = await request(`/${caseId}/pdf`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "deeptrust-private-case.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError(error.message);
    }
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save("", "POST", { ...Object.fromEntries(new FormData(event.currentTarget)), scanToken });
  };

  let content: ReactNode;
  if (isNew) {
    content = <form onSubmit={create} className={panelClass}>
      <h2 className="text-xl font-semibold">New misuse case</h2>
      <p className="text-sm text-white/75">Your account name and email are available for official reporting. This case stores links and notes.</p>
      {scanToken && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/20 p-3">
        <span>Media scan findings attached. The post URL is optional.</span>
        <button type="button" className="underline" onClick={() => setScanToken(undefined)}>Remove scan</button>
      </div>}
      {!scanToken && <p>Enter the post URL. You can start without a scan or an original file.</p>}
      <PostFields required={!scanToken} />
      <label className="block">What happened? <textarea className={inputClass} name="description" rows={5} required maxLength={3000} placeholder="Describe what was used and how viewers can identify you." /></label>
      <button className="dt-button">Save private case</button>
    </form>;
  } else if (report) {
    content = <CaseDashboard report={report} save={save} download={download} />;
  } else if (cases) {
    content = <section className={panelClass}>
      <h2 className="text-xl font-semibold">Your cases</h2>
      {cases.length ? <ul className="space-y-3">
        {cases.map(item => <li key={item.id}><Link className="block break-all rounded-xl border border-white/15 px-4 py-3 underline" to={`/complaint/${item.id}`}>{item.label}</Link></li>)}
      </ul> : <p>You have no saved cases.</p>}
      <Link className="dt-button inline-block" to="/complaint/new">Start a case</Link>
    </section>;
  } else if (!error) {
    content = <p role="status">Loading private cases…</p>;
  }

  return <>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/40 p-3 text-red-200">{error}</p>}
    <fieldset disabled={busy} aria-busy={busy} className="min-w-0">{content}</fieldset>
  </>;
}

export default function ComplaintPage() {
  const location = useLocation();
  const { caseId } = useParams();
  const { sessionToken } = useAppContext();
  const [expiredToken, setExpiredToken] = useState<string | null>(null);
  const isNew = location.pathname === "/complaint/new";
  const initialScan = typeof location.state?.scanToken === "string" ? location.state.scanToken : undefined;
  const signedIn = Boolean(sessionToken && expiredToken !== sessionToken);

  const request = useCaseRequest(sessionToken, setExpiredToken);
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pb-16 pt-28 sm:px-8">
      <header className="space-y-3">
        <h1 className="text-4xl font-semibold">Report misuse</h1>
        <p className="text-white/75">Keep a private record of where your image, video, or likeness appeared and prepare removal requests.</p>
        {(isNew || caseId) && <Link to="/complaint" className="inline-block underline">Back to your cases</Link>}
      </header>
      {signedIn ? <CaseWorkspace key={`${sessionToken}:${location.key}`} request={request} caseId={caseId} isNew={isNew} initialScan={initialScan} /> : (
        <section className={panelClass}>
          <p>Sign in to create or reopen a private case.</p>
          <Link className="dt-button inline-block" to="/auth" state={{
            returnTo: location.pathname,
            reportState: isNew ? { scanToken: initialScan } : undefined,
          }}>Sign in</Link>
        </section>
      )}
    </main>
  );
}

function useCaseRequest(token: string | null, onExpiry: (token: string) => void): CaseRequest {
  return useCallback(async (path = "", method = "GET", body?: object) => {
    const response = await fetch(`${API_BASE_URL}/api/complaint${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
      cache: "no-store",
    });
    if (!response.ok) {
      if (response.status === 401 && token) onExpiry(token);
      const result = await response.json().catch(() => null);
      throw new Error(result?.message || `The case request failed (${response.status}).`);
    }
    return response;
  }, [token, onExpiry]);
}
