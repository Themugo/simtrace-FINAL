"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth";
import Link from "next/link";
import {
  Users,
  ShieldCheck,
  Activity,
  Key,
  Server,
  DollarSign,
  TrendingUp,
  Sliders,
  AlertTriangle,
  FileText,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
  Database,
  Download,
  Plus,
  RefreshCw,
  Lock,
  Globe,
  Radio,
  Palette,
  Sparkles,
  ArrowLeft
} from "lucide-react";
import AdminRedesignStudio from "../../components/admin/AdminRedesignStudio";
import { SiteConfigProvider, useSiteConfig } from "../../components/SiteConfigContext";

function AdminConsolePageContent() {
  const { config } = useSiteConfig();
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading && (!user || !["admin", "super_admin"].includes(user.role))) router.replace("/login"); }, [user, loading, router]);
  const [activeTab, setActiveTab] = useState<"redesign" | "users" | "system" | "audit" | "intelligence">("redesign");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRole] = useState("ALL");

  const users: Array<{id:string;name:string;email:string;role:string;status:string;lastLogin:string;region:string}> = [];
  const auditLogs: Array<{id:string;timestamp:string;actor:string;action:string;target:string;ip:string}> = [];
  const systemHealth: Array<{name:string;status:string;latency:string;health:string}> = [];

  if (loading || !user || !["admin", "super_admin"].includes(user.role)) return <div className="p-8 text-sm text-slate-500">Checking administrative access…</div>;

  return (
    <div className="simtrace-admin-workspace min-h-screen bg-[#EEF5FD] text-slate-800 p-4 sm:p-6 lg:p-8 space-y-6">
      
      {/* Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-full text-xs font-bold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Control Centre
            </Link>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> {config.brandName} Sovereign Admin Console
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-[#0F172A] tracking-tight">
            System Administration & Redesign Studio
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Governed platform administration, operational oversight and commercial controls with audited permissions.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/admin/commercial" className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition">Commercial Operations</Link>
          <Link href="/admin/enrollment" className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition">Device Enrollment Oversight</Link>
          <Link
            href="/"
            className="bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md transition flex items-center gap-1.5"
          >
            <Globe className="w-3.5 h-3.5" /> Preview Live Site
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        Platform-wide operational and financial metrics are displayed only when the canonical database/API source is connected. Open Commercial Operations for database-backed subscription and billing metrics.
      </div>

      {/* Primary Navigation Tabs */}
      <div className="flex border-b border-slate-200 space-x-2 overflow-x-auto pb-1">
        {[
          { id: "redesign", label: "★ Site Redesign & CMS Studio", icon: Palette, highlight: true },
          { id: "users", label: "User Management", icon: Users },
          { id: "system", label: "System Health & Config", icon: Server },
          { id: "audit", label: "Security & Audit Logs", icon: FileText },
          { id: "intelligence", label: "Business Intelligence", icon: TrendingUp },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 py-3 px-4 rounded-xl font-bold text-xs transition ${
                isActive
                  ? tab.highlight
                    ? "bg-amber-500 text-slate-950 shadow-md font-black"
                    : "bg-[#2563EB] text-white shadow-md font-bold"
                  : tab.highlight
                    ? "bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200"
                    : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Absolute Redesign Studio */}
      {activeTab === "redesign" && <AdminRedesignStudio />}

      {/* Tab 2: User Management */}
      {activeTab === "users" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by user ID, name, or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Filter Role:</span>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-1.5 font-medium text-slate-700"
              >
                <option value="ALL">All Roles</option>
                <option value="ADMINISTRATOR">Administrator</option>
                <option value="CUSTOMER">Customer</option>
                <option value="LAW_ENFORCEMENT">Law Enforcement</option>
                <option value="TELECOM_PARTNER">Telecom Partner</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3">User ID & Name</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Region</th>
                  <th className="p-3">Last Active</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{u.email} ({u.id})</div>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 bg-blue-50 text-[#2563EB] rounded-md font-semibold text-[10px]">
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600">{u.region}</td>
                    <td className="p-3 text-slate-500">{u.lastLogin}</td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold text-[11px]">
                        <CheckCircle2 className="w-3 h-3" /> {u.status}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button className="text-blue-600 font-semibold hover:underline">Edit</button>
                      <button className="text-rose-600 font-semibold hover:underline">Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {users.length === 0 && <p className="p-4 text-xs text-slate-500">No live customer directory endpoint is connected to this legacy panel. Use the database-backed Commercial Operations directory.</p>}
          </div>
        </div>
      )}

      {/* Tab 3: System Health */}
      {activeTab === "system" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-600" /> Microservice & Database Clusters
            </h3>
            <div className="space-y-3 text-xs">
              {systemHealth.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">Live service-health probes are not connected to this panel. No services are reported as healthy by assumption.</p>}
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Key className="w-4 h-4 text-purple-600" /> API Gateway & Key Provisions
            </h3>
            <p className="text-xs text-slate-500">Provider secrets are not displayed in the UI. Configure approved credentials in the deployment secret manager. No provider credentials are assumed to exist.</p>
            <div className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">Secret-management integration and rotation workflow are not yet connected to this panel.</div>
          </div>
        </div>
      )}

      {/* Tab 4: Security & Audit Logs */}
      {activeTab === "audit" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-700" /> Real-time System Audit Ledger
          </h3>
          <div className="space-y-2">
            {auditLogs.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">No live audit records are available in this legacy panel. The commercial API writes to the append-only commercial audit ledger.</p>}
          </div>
        </div>
      )}

      {/* Tab 5: Business Intelligence */}
      {activeTab === "intelligence" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" /> Platform Revenue & Growth Dynamics
          </h3>
          <p className="text-sm text-slate-600">Revenue and growth metrics are not populated with sample values. Use the canonical commercial dashboard for persisted invoice and payment-ledger data.</p>
          <Link href="/admin/commercial" className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">Open Commercial Operations</Link>
        </div>
      )}

    </div>
  );
}

export default function AdminConsolePage() {
  return (
    <SiteConfigProvider>
      <AdminConsolePageContent />
    </SiteConfigProvider>
  );
}
