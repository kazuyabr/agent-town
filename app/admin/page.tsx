"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import AdminConsole from "@/components/panel/AdminConsole";

interface PageUser {
  role: "user" | "admin";
  id: string;
  email: string;
  name: string;
}

export default function AdminPage() {
  const [user, setUser] = useState<PageUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/admin?method=me");
        if (!res.ok) {
          setError("You must be signed in as an admin to access this page.");
          setLoading(false);
          return;
        }
        const data = await res.json();
        if (!data.isAdmin) {
          setError("You do not have admin privileges.");
          setLoading(false);
          return;
        }
        setUser(data.user);
        setLoading(false);
      } catch {
        setError("Failed to load your admin session.");
        setLoading(false);
      }
    }
    checkAuth();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-900 text-white flex items-center justify-center">
        <p className="text-gray-400">Loading admin console...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-900 text-white flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-red-400">{error}</p>
          <a
            href="/"
            className="inline-block px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-500"
          >
            Return to Dashboard
          </a>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return <AdminConsole user={user} />;
}
