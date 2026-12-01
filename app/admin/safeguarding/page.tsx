"use client";
import { useEffect, useState } from "react";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { useRouter } from "next/navigation";
import { useToast } from "../../../components/ToastProvider";

type Review = { id: string; familyId: string; familyName: string; userId: string; userName: string; role: string; relationship?: string; permissions: string[]; consentId?: string | null; consent?: { purpose: string; permissions: string[]; status: string } | null };
type Report = { _id: string; familyId?: string; reporterUserId: string; subjectUserId?: string; category: string; description: string; status: string; createdAt: string };

export default function AdminSafeguardingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    try {
      const [reviewData, reportData] = await Promise.all([
        api.get("/api/family-safety/admin/pending-reviews"),
        api.get("/api/family-safety/admin/safeguarding-reports"),
      ]);
      setReviews(reviewData.reviews || []);
      setReports(reportData.reports || []);
    } catch (error: any) {
      toast?.add(error.message || "Could not load safeguarding queues", "danger");
    }
  }

  useEffect(() => {
    if (!loading && (!user || !["admin", "super_admin"].includes(String(user.role).toLowerCase()))) router.push("/dashboard");
    else if (user) void load();
  }, [user, loading]);

  async function reviewRelationship(item: Review, decision: "approve" | "reject") {
    const evidenceReference = window.prompt("Enter the evidence reference reviewed (minimum 8 characters):");
    if (!evidenceReference) return;
    const reviewNotes = window.prompt("Record the safeguarding review notes (minimum 10 characters):");
    if (!reviewNotes) return;
    setBusy(item.id);
    try {
      await api.post(`/api/family-safety/admin/memberships/${item.id}/review`, { decision, evidenceReference, reviewNotes });
      toast?.add(decision === "approve" ? "Relationship approved; permissions activated" : "Relationship rejected; permissions remain disabled", "success");
      await load();
    } catch (error: any) { toast?.add(error.message || "Review could not be completed", "danger"); }
    finally { setBusy(null); }
  }

  async function reviewReport(report: Report, status: "under_review" | "resolved" | "dismissed") {
    const reviewNotes = window.prompt("Enter safeguarding review notes (minimum 10 characters):");
    if (!reviewNotes) return;
    setBusy(report._id);
    try {
      await api.patch(`/api/family-safety/admin/safeguarding-reports/${report._id}`, { status, reviewNotes });
      toast?.add("Safeguarding report updated", "success");
      await load();
    } catch (error: any) { toast?.add(error.message || "Report update failed", "danger"); }
    finally { setBusy(null); }
  }

  if (loading || !user) return <div className="card">Loading safeguarding console…</div>;

  return <div style={{ display: "grid", gap: 20, maxWidth: 1100, margin: "0 auto" }}>
    <header className="card">
      <h1>Family Safeguarding Review</h1>
      <p className="text-muted">Review guardian and dependent relationship requests, and investigate reported family-safety concerns. Approval records an administrative review; it does not claim independent legal verification.</p>
    </header>

    <section className="card" style={{ display: "grid", gap: 12 }}>
      <h2>Pending guardian / dependent reviews ({reviews.length})</h2>
      {reviews.length === 0 ? <p className="text-muted">No relationships are awaiting safeguarding review.</p> : reviews.map((item) => <div key={item.id} style={{ borderBottom: "1px solid var(--border)", padding: "12px 0", display: "grid", gap: 8 }}>
        <div><strong>{item.userName}</strong> · {item.role.replace("_", " ")} · {item.familyName}<p className="text-muted">Account {item.userId} · Relationship {item.relationship || "not specified"}</p></div>
        <div className="text-muted" style={{ fontSize: 13 }}>Purpose: {item.consent?.purpose || "Not recorded"}<br />Requested permissions: {(item.consent?.permissions || item.permissions).join(", ") || "None"}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn-primary" disabled={busy === item.id} onClick={() => void reviewRelationship(item, "approve")}>Approve after review</button>
          <button className="btn-ghost" disabled={busy === item.id} onClick={() => void reviewRelationship(item, "reject")}>Reject</button>
        </div>
      </div>)}
    </section>

    <section className="card" style={{ display: "grid", gap: 12 }}>
      <h2>Safeguarding reports ({reports.length})</h2>
      {reports.length === 0 ? <p className="text-muted">No open safeguarding reports.</p> : reports.map((report) => <div key={report._id} style={{ borderBottom: "1px solid var(--border)", padding: "12px 0", display: "grid", gap: 8 }}>
        <div><strong>{report.category.replace("_", " ")}</strong> · {report.status}<p className="text-muted">Reported {new Date(report.createdAt).toLocaleString()} · Reporter {report.reporterUserId}</p></div>
        <p>{report.description}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn-ghost" disabled={busy === report._id} onClick={() => void reviewReport(report, "under_review")}>Mark under review</button>
          <button className="btn-primary" disabled={busy === report._id} onClick={() => void reviewReport(report, "resolved")}>Resolve</button>
          <button className="btn-ghost" disabled={busy === report._id} onClick={() => void reviewReport(report, "dismissed")}>Dismiss</button>
        </div>
      </div>)}
    </section>
  </div>;
}
