"use client";

import * as React from "react";
import { useState, useEffect, useCallback } from "react";

// Types matching the admin API responses
interface Plan {
  id: string;
  name: string;
  deactivatedAt: string | null;
  createdAt: string;
}

interface Entitlement {
  capability: string;
  limitValue: number | null;
}

interface Account {
  id: string;
  name: string;
  email?: string;
  planName?: string;
}

interface Exception {
  id: string;
  accountId: string;
  capability: string;
  expiresAt: string;
  reason: string;
  accountName?: string;
  planName?: string;
  email?: string;
}

interface Rollout {
  featureKey: string;
  stage: "internal" | "beta" | "public";
  updatedAt: string;
}

interface Admin {
  id: string;
  email: string;
  name: string;
}

type Tab = "accounts" | "admins" | "plans" | "rollout" | "exceptions" | "audit";

export interface AdminConsoleProps {
  user: {
    role: "user" | "admin";
    id: string;
    email: string;
    name: string;
  };
}

export default function AdminConsole({ user }: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<Tab>("accounts");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [rollouts, setRollouts] = useState<Rollout[]>([]);
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Load data based on active tab
  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin?method=accounts`);
      if (!res.ok) throw new Error("Failed to fetch accounts");
      const data = await res.json();
      setAccounts(data.accounts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load accounts");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAdmins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin?method=admins`);
      if (!res.ok) throw new Error("Failed to fetch admins");
      const data = await res.json();
      setAdmins(data.admins || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admins");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin?method=plans&sub=list`);
      if (!res.ok) throw new Error("Failed to fetch plans");
      const data = await res.json();
      setPlans(data.plans || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plans");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRollouts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin?method=rollout&sub=list`);
      if (!res.ok) throw new Error("Failed to fetch rollouts");
      const data = await res.json();
      setRollouts(data.rollout || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rollouts");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchExceptions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin?method=exceptions&sub=list`);
      if (!res.ok) throw new Error("Failed to fetch exceptions");
      const data = await res.json();
      setExceptions(data.exceptions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load exceptions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    switch (activeTab) {
      case "accounts":
        fetchAccounts();
        break;
      case "admins":
        fetchAdmins();
        break;
      case "plans":
        fetchPlans();
        break;
      case "rollout":
        fetchRollouts();
        break;
      case "exceptions":
        fetchExceptions();
        break;
      case "audit":
        // Audit logs would be loaded here
        break;
    }
  }, [activeTab, fetchAccounts, fetchAdmins, fetchPlans, fetchRollouts, fetchExceptions]);

  const handleGrantAdmin = async (email: string) => {
    if (!email.trim()) return;
    try {
      const res = await fetch(`/api/admin?method=grant-admin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to grant admin");
      setSuccess(`Granted admin to ${email}`);
      fetchAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to grant admin");
    }
  };

  const handleRevokeAdmin = async (userId: string) => {
    if (!confirm("Are you sure you want to revoke admin privileges?")) return;
    try {
      const res = await fetch(`/api/admin?method=revoke-admin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke admin");
      setSuccess("Admin privileges revoked");
      fetchAdmins();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke admin");
    }
  };

  const handleCreatePlan = async (name: string) => {
    if (!name.trim()) return;
    try {
      const res = await fetch(`/api/admin?method=plans&sub=create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create plan");
      setSuccess(`Plan "${name}" created`);
      fetchPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create plan");
    }
  };

  const handleDeactivatePlan = async (planId: string) => {
    if (!confirm("Are you sure you want to deactivate this plan?")) return;
    try {
      const res = await fetch(`/api/admin?method=plans&sub=delete&planId=${planId}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to deactivate plan");
      setSuccess("Plan deactivated");
      fetchPlans();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate plan");
    }
  };

  const handleUpdateRollout = async (featureKey: string, stage: "internal" | "beta" | "public") => {
    try {
      const res = await fetch(`/api/admin?method=rollout&sub=update&featureKey=${featureKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update rollout");
      setSuccess(`Rollout for ${featureKey} updated to ${stage}`);
      fetchRollouts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update rollout");
    }
  };

  const handleCreateException = async (
    accountId: string,
    capability: string,
    expiresAt: string,
    reason: string,
  ) => {
    if (!accountId.trim() || !capability.trim() || !expiresAt || !reason.trim()) return;
    try {
      const res = await fetch(`/api/admin?method=exceptions&sub=create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, capability, expiresAt, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create exception");
      setSuccess("Exception created");
      fetchExceptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create exception");
    }
  };

  const handleRevokeException = async (exceptionId: string) => {
    if (!confirm("Are you sure you want to revoke this exception?")) return;
    try {
      const res = await fetch(`/api/admin?method=exceptions&sub=delete&exceptionId=${exceptionId}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke exception");
      setSuccess("Exception revoked");
      fetchExceptions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke exception");
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-6">
      {/* Header */}
      <header className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold">Admin Governance Console</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-400">
            Signed in as {user.email} ({user.name})
          </span>
        </div>
      </header>

      {/* Messages */}
      {success && (
        <div className="mb-4 p-3 bg-green-900 border border-green-700 rounded text-sm">
          {success}
          <button
            onClick={() => setSuccess(null)}
            className="ml-4 text-green-400 hover:text-green-300"
          >
            ✕
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 bg-red-900 border border-red-700 rounded text-sm">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-4 text-red-400 hover:text-red-300"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <nav className="flex flex-wrap gap-2 mb-6 border-b border-gray-800 pb-4">
        <button
          onClick={() => setActiveTab("accounts")}
          className={
            activeTab === "accounts"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Accounts
        </button>
        <button
          onClick={() => setActiveTab("admins")}
          className={
            activeTab === "admins"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Admins
        </button>
        <button
          onClick={() => setActiveTab("plans")}
          className={
            activeTab === "plans"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Plans
        </button>
        <button
          onClick={() => setActiveTab("rollout")}
          className={
            activeTab === "rollout"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Rollout
        </button>
        <button
          onClick={() => setActiveTab("exceptions")}
          className={
            activeTab === "exceptions"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Exceptions
        </button>
        <button
          onClick={() => setActiveTab("audit")}
          className={
            activeTab === "audit"
              ? "px-4 py-2 bg-blue-600 text-white rounded"
              : "px-4 py-2 text-gray-400 hover:text-white"
          }
        >
          Audit
        </button>
      </nav>

      {/* Loading state */}
      {loading && <div className="text-gray-400">Loading...</div>}

      {/* Accounts tab */}
      {activeTab === "accounts" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Accounts & Customers</h2>
          {accounts.length === 0 ? (
            <p className="text-gray-500">No accounts found.</p>
          ) : (
            <table className="w-full bg-gray-800 rounded overflow-hidden">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className="text-left p-3 text-sm font-medium">Account</th>
                  <th className="text-left p-3 text-sm font-medium">Plan</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id} className="border-b border-gray-700">
                    <td className="p-3 text-sm">{acc.name}</td>
                    <td className="p-3 text-sm text-gray-400">{acc.planName || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Admins tab */}
      {activeTab === "admins" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Global Admins</h2>
          
          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Grant Admin Access</h3>
            <input
              type="email"
              placeholder="admin@example.com"
              className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
            />
            <button
              onClick={(e) => handleGrantAdmin((e.currentTarget.previousElementSibling as HTMLInputElement).value)}
              className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
            >
              Grant Admin
            </button>
          </div>

          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Current Admins</h3>
            <div className="space-y-2">
              {admins.map((admin) => (
                <div key={admin.id} className="flex items-center justify-between p-2 bg-gray-900 rounded">
                  <div>
                    <p className="text-sm">{admin.name}</p>
                    <p className="text-xs text-gray-400">{admin.email}</p>
                  </div>
                  <button
                    onClick={() => handleRevokeAdmin(admin.id)}
                    className="text-red-400 text-sm hover:text-red-300"
                  >
                    Revoke
                  </button>
                </div>
              ))}
              {admins.length === 0 && <p className="text-sm text-gray-500">No admins found.</p>}
            </div>
          </div>
        </div>
      )}

      {/* Plans tab */}
      {activeTab === "plans" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Plans & Entitlements</h2>
          
          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Create New Plan</h3>
            <input
              type="text"
              placeholder="Plan name"
              className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
            />
            <button
              onClick={(e) => handleCreatePlan((e.currentTarget.previousElementSibling as HTMLInputElement).value)}
              className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
            >
              Create Plan
            </button>
          </div>

          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Existing Plans</h3>
            <div className="space-y-2">
              {plans.map((plan) => (
                <div key={plan.id} className="flex items-center justify-between p-2 bg-gray-900 rounded">
                  <div>
                    <p className="text-sm">{plan.name}</p>
                    <p className="text-xs text-gray-400">
                      Created: {new Date(plan.createdAt).toLocaleDateString()}
                      {plan.deactivatedAt && " (deactivated)"}
                    </p>
                  </div>
                  {!plan.deactivatedAt && (
                    <button
                      onClick={() => handleDeactivatePlan(plan.id)}
                      className="text-red-400 text-sm hover:text-red-300"
                    >
                      Deactivate
                    </button>
                  )}
                </div>
              ))}
              {plans.length === 0 && <p className="text-sm text-gray-500">No plans found.</p>}
            </div>
          </div>
        </div>
      )}

      {/* Rollout tab */}
      {activeTab === "rollout" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Feature Rollout</h2>
          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <div className="space-y-3">
              {rollouts.map((rollout) => (
                <div key={rollout.featureKey} className="flex items-center justify-between p-2 bg-gray-900 rounded">
                  <div>
                    <p className="text-sm">{rollout.featureKey}</p>
                    <p className="text-xs text-gray-400">
                      Last updated: {new Date(rollout.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <select
                    value={rollout.stage}
                    onChange={(e) => handleUpdateRollout(rollout.featureKey, e.target.value as any)}
                    className="bg-gray-800 text-white border border-gray-600 rounded p-1"
                  >
                    <option value="internal">Internal</option>
                    <option value="beta">Beta</option>
                    <option value="public">Public</option>
                  </select>
                </div>
              ))}
              {rollouts.length === 0 && (
                <p className="text-sm text-gray-500">
                  No rollout features found. Features will appear here when they are created.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Exceptions tab */}
      {activeTab === "exceptions" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Temporary Exceptions</h2>
          
          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Create Exception</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
              <input type="text" placeholder="Account ID" className="bg-gray-900 text-white border border-gray-600 rounded p-2" />
              <input type="text" placeholder="Capability (e.g., chat, towns)" className="bg-gray-900 text-white border border-gray-600 rounded p-2" />
              <input type="datetime-local" className="bg-gray-900 text-white border border-gray-600 rounded p-2" />
              <input type="text" placeholder="Reason (required)" className="bg-gray-900 text-white border border-gray-600 rounded p-2" />
            </div>
            <button
              onClick={(e) => {
                const container = e.currentTarget.parentElement;
                if (!container) return;
                const inputs = container.querySelectorAll("input");
                handleCreateException(
                  (inputs[0] as HTMLInputElement).value,
                  (inputs[1] as HTMLInputElement).value,
                  (inputs[2] as HTMLInputElement).value,
                  (inputs[3] as HTMLInputElement).value,
                );
              }}
              className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
            >
              Create Exception
            </button>
          </div>

          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <h3 className="text-sm font-medium mb-3">Active Exceptions</h3>
            <div className="space-y-2">
              {exceptions.map((exc) => (
                <div key={exc.id} className="flex items-center justify-between p-2 bg-gray-900 rounded">
                  <div>
                    <p className="text-sm">{exc.capability}</p>
                    <p className="text-xs text-gray-400">
                      Account: {exc.accountName || exc.accountId} | Reason: {exc.reason}
                    </p>
                    <p className="text-xs text-gray-500">
                      Expires: {new Date(exc.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRevokeException(exc.id)}
                    className="text-red-400 text-sm hover:text-red-300"
                  >
                    Revoke
                  </button>
                </div>
              ))}
              {exceptions.length === 0 && <p className="text-sm text-gray-500">No active exceptions.</p>}
            </div>
          </div>
        </div>
      )}

      {/* Audit tab */}
      {activeTab === "audit" && !loading && (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Audit History</h2>
          <div className="bg-gray-800 p-4 rounded border border-gray-700">
            <p className="text-sm text-gray-500">
              Audit logs would be displayed here once the API endpoint is implemented.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
