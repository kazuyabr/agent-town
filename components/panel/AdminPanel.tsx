"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import { useCity } from "@/lib/CityProvider";
import { isAdmin } from "@/lib/auth-client";
import PhaserGame from "@/components/game/PhaserGame";
import { OfficeScene } from "@/components/game/scenes/OfficeScene";

interface Company {
  id: string;
  name: string;
  slug: string;
  description: string;
}

interface Room {
  id: string;
  name: string;
  companyId: string;
  type: "meeting" | "conference" | "consultation";
  capacity: number;
  configured: boolean;
}

interface SalesRecord {
  id: string;
  ceoId: string;
  amount: number;
  status: "pending" | "completed" | "cancelled";
  createdAt: string;
}

interface Capability {
  id: string;
  name: "browser" | "terminal" | "desk" | "meeting" | "ceo" | "funcionario" | "subagent" | "worker";
  assigned: boolean;
  agentId?: string;
}

export interface AdminPanelProps {
  user: {
    role: "user" | "admin";
    id: string;
    email: string;
    name: string;
  };
}

export default function AdminPanel({ user }: AdminPanelProps) {
  const { slug, setSelectedTownId } = useCity();
  const [isAdminUser] = React.useState(() => isAdmin(user));
  
  if (!isAdminUser) {
    return null;
  }

  const [selectedTab, setSelectedTab] = React.useState<"companies" | "rooms" | "sales" | "video-calls" | "capabilities">("companies");
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [rooms, setRooms] = React.useState<Room[]>([]);
  const [sales, setSales] = React.useState<SalesRecord[]>([]);
  const [capabilities, setCapabilities] = React.useState<Capability[]>([]);

  // Load data on mount
  useEffect(() => {
    fetchCompanies();
    fetchRooms();
    fetchSales();
    fetchCapabilities();
  }, [setSelectedTownId]);

  async function fetchCompanies() {
    try {
      const res = await fetch(`/api/admin/companies?slug=${slug}`);
      const data = await res.json();
      setCompanies(data.companies || []);
    } catch (err) {
      console.error("Failed to fetch companies:", err);
    }
  }

  async function fetchRooms() {
    try {
      const res = await fetch(`/api/admin/rooms?slug=${slug}`);
      const data = await res.json();
      setRooms(data.rooms || []);
    } catch (err) {
      console.error("Failed to fetch rooms:", err);
    }
  }

  async function fetchSales() {
    try {
      const res = await fetch(`/api/admin/sales?slug=${slug}`);
      const data = await res.json();
      setSales(data.sales || []);
    } catch (err) {
      console.error("Failed to fetch sales:", err);
    }
  }

  async function fetchCapabilities() {
    try {
      const res = await fetch(`/api/admin/capabilities?slug=${slug}`);
      const data = await res.json();
      setCapabilities(data.capabilities || []);
    } catch (err) {
      console.error("Failed to fetch capabilities:", err);
    }
  }

  // Company actions
  const handleCreateCompany = async (name: string, slug: string) => {
    try {
      await fetch("/api/admin/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug }),
      });
      fetchCompanies();
    } catch (err) {
      console.error("Failed to create company:", err);
    }
  };

  const handleDeleteCompany = async (companyId: string) => {
    try {
      await fetch(`/api/admin/companies/${companyId}`, {
        method: "DELETE",
      });
      fetchCompanies();
    } catch (err) {
      console.error("Failed to delete company:", err);
    }
  };

  // Room actions
  const handleCreateRoom = async (name: string, companyId: string, type: Room["type"] | string, capacity: number) => {
    try {
      const roomType = (["meeting", "conference", "consultation", "workspace", "office"].includes(type) ? type : "workspace") as Room["type"];
      await fetch("/api/admin/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, companyId, type: roomType, capacity }),
      });
      fetchRooms();
    } catch (err) {
      console.error("Failed to create room:", err);
    }
  };

  const handleToggleRoomConfig = async (roomId: string, configured: boolean) => {
    try {
      await fetch(`/api/admin/rooms/${roomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configured }),
      });
      fetchRooms();
    } catch (err) {
      console.error("Failed to update room config:", err);
    }
  };

  // Sales actions
  const handleCreateSale = async (ceoId: string, amount: number) => {
    try {
      await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ceoId, amount }),
      });
      fetchSales();
    } catch (err) {
      console.error("Failed to create sale:", err);
    }
  };

  // Capability actions
  const handleAssignCapability = async (capabilityName: Capability["name"], agentId: string) => {
    try {
      await fetch("/api/admin/capabilities/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capability: capabilityName, agentId }),
      });
      fetchCapabilities();
    } catch (err) {
      console.error("Failed to assign capability:", err);
    }
  };

  return (
    <div className="admin-panel min-h-screen bg-gray-900 text-white p-6">
      <header className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold">Admin Panel</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-400">
            Town: {slug || "main"}
          </span>
          <button
            onClick={() => setSelectedTownId?.(prompt("New town slug") || slug)}
            className="px-3 py-1 bg-blue-600 text-white text-sm rounded"
          >
            Change Town
          </button>
        </div>
      </header>

      <nav className="flex mb-4 border-b border-gray-800">
        <button
          onClick={() => setSelectedTab("companies")}
          className={selectedTab === "companies" ? "bg-gray-700 text-white" : "text-gray-300 hover:text-white"}
        >
          Companies
        </button>
        <button
          onClick={() => setSelectedTab("rooms")}
          className={selectedTab === "rooms" ? "bg-gray-700 text-white" : "text-gray-300 hover:text-white"}
        >
          Rooms
        </button>
        <button
          onClick={() => setSelectedTab("sales")}
          className={selectedTab === "sales" ? "bg-gray-700 text-white" : "text-gray-300 hover:text-white"}
        >
          Sales
        </button>
        <button
          onClick={() => setSelectedTab("video-calls")}
          className={selectedTab === "video-calls" ? "bg-gray-700 text-white" : "text-gray-300 hover:text-white"}
        >
          Video Calls
        </button>
        <button
          onClick={() => setSelectedTab("capabilities")}
          className={selectedTab === "capabilities" ? "bg-gray-700 text-white" : "text-gray-300 hover:text-white"}
        >
          Capabilities
        </button>
      </nav>

      <main className="mt-6 space-y-4">
        {/* Companies Tab */}
        {selectedTab === "companies" && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Companies</h2>
            
            <div className="bg-gray-800 p-4 rounded border border-gray-700">
              <h3 className="text-sm font-medium mb-3">Create New Company</h3>
              <input
                id="new-company-name"
                type="text"
                placeholder="Company name"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              />
              <input
                id="new-company-slug"
                type="text"
                placeholder="Slug (lowercase, no spaces)"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-4"
              />
              <button
                onClick={() => {
                  const name = (document.getElementById("new-company-name") as HTMLInputElement).value;
                  const slug = (document.getElementById("new-company-slug") as HTMLInputElement).value;
                  if (name && slug) handleCreateCompany(name, slug);
                }}
                className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
              >
                Create Company
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {companies.map((company) => (
                <div
                  key={company.id}
                  className="bg-gray-800 p-4 rounded border border-gray-700 hover:border-blue-500 transition-colors"
                >
                  <h3 className="text-sm font-medium mb-1">{company.name}</h3>
                  <p className="text-xs text-gray-400 capitalize">{company.slug}</p>
                  <p className="text-xs text-gray-500">{company.description}</p>
                  <button
                    onClick={() => handleDeleteCompany(company.id)}
                    className="text-red-400 text-sm hover:text-red-300 mt-2"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rooms Tab */}
        {selectedTab === "rooms" && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Rooms</h2>
            
            <div className="bg-gray-800 p-4 rounded border border-gray-700">
              <h3 className="text-sm font-medium mb-3">Create New Room</h3>
              <select
                id="new-room-type"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              >
                <option value="meeting">Meeting</option>
                <option value="conference">Conference</option>
                <option value="consultation">Consultation</option>
              </select>
              <input
                id="new-room-name"
                type="text"
                placeholder="Room name"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              />
              <input
                id="new-room-capacity"
                type="number"
                placeholder="Capacity"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              />
              <button
                onClick={() => {
                  const type = (document.getElementById("new-room-type") as HTMLSelectElement).value;
                  const name = (document.getElementById("new-room-name") as HTMLInputElement).value;
                  const capacity = (document.getElementById("new-room-capacity") as HTMLInputElement).valueAsNumber;
                  if (name && type) handleCreateRoom(name, "", type, Number.isFinite(capacity) ? capacity : 1);
                }}
                className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
              >
                Create Room
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="bg-gray-800 p-4 rounded border border-gray-700 hover:border-green-500 transition-colors"
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="text-sm font-medium">{room.name}</h3>
                    <span
                      className={`text-xs rounded px-2 ${room.configured ? "bg-green-500 text-white" : "bg-yellow-500 text-white"}`}
                    >
                      ${room.configured ? "Configured" : "Not Configured"}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Type: {room.type} | Capacity: {room.capacity} | Company: ${room.companyId}
                  </p>
                  <button
                    onClick={() => handleToggleRoomConfig(room.id, !room.configured)}
                    className="mt-2 text-blue-400 text-sm hover:text-blue-300"
                  >
                    Toggle Configuration
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sales Tab */}
        {selectedTab === "sales" && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Sales</h2>
            
            <div className="bg-gray-800 p-4 rounded border border-gray-700">
              <h3 className="text-sm font-medium mb-3">Create New Sale</h3>
              <select
                id="new-sale-ceo"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              >
                <option value="">Select CEO</option>
                {/* CEOs would be populated from the system */}
              </select>
              <input
                id="new-sale-amount"
                type="number"
                placeholder="Amount"
                className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 mb-3"
              />
              <button
                onClick={() => {
                  const amount = (document.getElementById("new-sale-amount") as HTMLInputElement).valueAsNumber;
                  const ceoId = (document.getElementById("new-sale-ceo") as HTMLSelectElement).value;
                  if (amount && ceoId) handleCreateSale(ceoId, amount);
                }}
                className="w-full bg-gray-700 text-white px-4 py-2 rounded hover:bg-gray-600"
              >
                Create Sale
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full bg-gray-800 rounded">
                <thead>
                  <tr className="border-b border-gray-700">
                    <th className="text-left p-2 text-sm font-medium">Sale</th>
                    <th className="text-left p-2 text-sm font-medium">CEO</th>
                    <th className="text-left p-2 text-sm font-medium">Amount</th>
                    <th className="text-left p-2 text-sm font-medium">Status</th>
                    <th className="text-left p-2 text-sm font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale.id} className="border-b border-gray-700">
                      <td className="p-2 text-xs">{sale.id.substring(0, 8)}...</td>
                      <td className="p-2 text-xs text-gray-400">{sale.ceoId}</td>
                      <td className="p-2 text-xs">${sale.amount}</td>
                      <td className="p-2 text-xs">
                        <span
                          className={`px-2 rounded ${sale.status === "completed" ? "bg-green-500 text-white" : sale.status === "pending" ? "bg-yellow-500 text-white" : "bg-red-500 text-white"}`}
                        >
                          {sale.status}
                        </span>
                      </td>
                      <td className="p-2 text-xs text-gray-400">{sale.createdAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Video Calls Tab */}
        {selectedTab === "video-calls" && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Video Calls</h2>
            
            <div className="bg-gray-800 p-4 rounded border border-gray-700">
              <h3 className="text-sm font-medium mb-3">Video Call Integration</h3>
              <p className="text-xs text-gray-400 mb-3">
                Rooms can be configured for video calls using the SkyOffice pattern.
                When a room is configured, agents can initiate video conferences.
              </p>
              <button
                onClick={() => window.alert("Video call integration placeholder - would integrate with SkyOffice API")}
                className="w-full bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-500"
              >
                Initiate Video Call
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms
                .filter((room) => room.configured)
                .map((room) => (
                  <div
                    key={room.id}
                    className="bg-gray-800 p-4 rounded border border-gray-700"
                  >
                    <h3 className="text-sm font-medium mb-2">{room.name}</h3>
                    <p className="text-xs text-gray-400">
                      Type: {room.type} | Capacity: {room.capacity}
                    </p>
                    <button
                      onClick={() =>
                        window.alert(
                          `Video call initiated for room: ${room.name} (SkyOffice pattern)`
                        )
                      }
                      className="mt-2 text-green-400 text-sm hover:text-green-300"
                    >
                      Start Call
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Capabilities Tab */}
        {selectedTab === "capabilities" && (
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Capabilities</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {capabilities.map((cap) => (
                <div
                  key={cap.id}
                  className="bg-gray-800 p-4 rounded border border-gray-700"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">{cap.name}</span>
                    <span
                      className={`text-xs rounded px-2 ${cap.assigned ? "bg-green-500 text-white" : "bg-gray-600 text-white"}`}
                    >
                      ${cap.assigned ? "Assigned" : "Free"}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Agent: {cap.agentId || "Unassigned"}
                  </p>
                  {!cap.assigned && (
                    <button
                      onClick={() => {
                        const agentId = prompt("Agent ID to assign");
                        if (agentId) handleAssignCapability(cap.name, agentId);
                      }}
                      className="mt-2 text-yellow-400 text-sm hover:text-yellow-300"
                    >
                      Assign
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="bg-gray-800 p-4 rounded border border-gray-700">
              <h3 className="text-sm font-medium mb-3">Available Capabilities</h3>
              <p className="text-xs text-gray-400">
                Capability types: browser, terminal, desk, meeting, ceo, funcionario, subagent, worker
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}