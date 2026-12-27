
"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import ProjectChat from "@/components/ProjectChat";
import ProjectWorkspace from "@/components/ProjectWorkspace";
import { supabase } from "@/lib/supabase";
import BookingDetails from "@/components/BookingDetails";
import ClientReports from "@/components/ClientReports";
import { bookingsInPeriod, groupBookingClients, indiaDate, type Booking, type ReportPeriod } from "@/lib/booking-reports";

type Section = "overview" | "enquiries" | "clients" | "projects" | "client reports";

type Enquiry = Booking;

async function fetchAllEnquiries() {
  const items: Enquiry[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await supabase.from("project_enquiries")
      .select("id,user_id,full_name,email,phone,business_name,service,preferred_contact,status,project_description,preferred_booking_at,created_at")
      .order("created_at", { ascending: false }).order("id")
      .range(offset, offset + 999);
    if (result.error) return { data: null, error: result.error };
    items.push(...result.data);
    if (result.data.length < 1000) return { data: items, error: null };
  }
}

type Client = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
};

type Project = {
  id: string;
  title: string;
  description: string;
  status: string;
  client_id: string | null;
  created_at: string;
};

const enquiryStatuses = [
  "new",
  "contacted",
  "in_progress",
  "closed",
];

const projectStatuses = [
  "planning",
  "in_progress",
  "review",
  "completed",
];

const navigation: { id: Section; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "enquiries", label: "Enquiries" },
  { id: "clients", label: "Clients" },
  { id: "client reports", label: "Client Reports" },
  { id: "projects", label: "Projects" },
];

function formatStatus(status: string) {
  return status.replace(/_/g, " ");
}

function Status({
  value,
}: {
  value: string;
}) {
  return (
    <span className="inline-block rounded-full bg-[#332028] px-3 py-1 text-xs capitalize text-[#ff8198]">
      {formatStatus(value)}
    </span>
  );
}

export default function AdminDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<Section>("overview");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>("month");
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  const [projectTitle, setProjectTitle] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectClient, setProjectClient] = useState("");

  const loadData = useCallback(async () => {
    const [e, c, p] = await Promise.all([
      fetchAllEnquiries(),
      supabase.rpc("admin_client_contacts"),
      supabase
        .from("client_projects")
        .select("id,title,description,status,client_id,created_at")
        .order("created_at", { ascending: false }),
    ]);

    const error = e.error || c.error || p.error;

    if (error) {
      setMessage(error.message);
      return;
    }

    setEnquiries(e.data ?? []);
    setClients(c.data ?? []);
    setProjects(p.data ?? []);
    setMessage("");
  }, []);

  const verifyAdmin = useCallback(async () => {
    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    const currentUser = authError ? null : authData.user;
    setUser(currentUser);

    if (!currentUser) {
      setAuthorized(false);
      setEnquiries([]);
      setClients([]);
      setProjects([]);
      setChecking(false);
      return;
    }

    const { data, error } =
      await supabase.rpc("is_afterhours_admin");

    const isAdmin = !error && data === true;
    setAuthorized(isAdmin);
    setChecking(false);

    if (isAdmin) {
      await loadData();
    } else {
      if (error) setMessage(error.message);
      setEnquiries([]);
      setClients([]);
      setProjects([]);
    }
  }, [loadData]);

  useEffect(() => {
    const start = () => {
      void verifyAdmin();
    };

    start();

    const { data: listener } =
      supabase.auth.onAuthStateChange(() => {
        setChecking(true);
        // Avoid awaiting Supabase requests inside the auth callback.
        setTimeout(() => void verifyAdmin(), 0);
      });

    return () => listener.subscription.unsubscribe();
  }, [verifyAdmin]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setMessage("");

    const { error } =
      await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

    setPassword("");
    setBusy(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    await verifyAdmin();
  }

  async function signOut() {
    setBusy(true);
    const { error } = await supabase.auth.signOut();
    setBusy(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setAuthorized(false);
    setUser(null);
    setEnquiries([]);
    setClients([]);
    setProjects([]);
  }

  async function updateEnquiry(id: string, status: string) {
    setMessage("");

    const { error } = await supabase
      .from("project_enquiries")
      .update({ status })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
    } else {
      await loadData();
    }
  }

  async function deleteClient(client: Client) {
    if (deletingClientId || client.id === user?.id) return;
    if (!window.confirm(`Delete client ${client.full_name || client.email || client.id}?\n\nTheir login will be removed and access revoked. Projects, enquiries and message history will be retained. Administrator accounts cannot be deleted here.`)) return;
    setDeletingClientId(client.id);
    setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("delete-client", { body: { clientId: client.id } });
      if (error) {
        let detail = error.message;
        if (error.context instanceof Response) {
          const response = await error.context.json().catch(() => null);
          if (typeof response?.error === "string") detail = response.error;
        }
        throw new Error(detail);
      }
      if (!data?.success) throw new Error(data?.error || "Unable to delete client.");
      await loadData();
      if (data.warning) setMessage(data.warning);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to delete client.");
    } finally {
      setDeletingClientId(null);
    }
  }

  async function updateProject(id: string, status: string) {
    setMessage("");

    const { error } = await supabase
      .from("client_projects")
      .update({ status })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
    } else {
      await loadData();
    }
  }

  async function createProject(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (projectTitle.trim().length < 2) {
      setMessage("Enter a valid project title.");
      return;
    }

    setBusy(true);
    setMessage("");

    const { error } = await supabase
      .from("client_projects")
      .insert({
        title: projectTitle.trim(),
        description: projectDescription.trim(),
        client_id: projectClient || null,
        status: "planning",
      });

    setBusy(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setProjectTitle("");
    setProjectDescription("");
    setProjectClient("");
    await loadData();
  }

  const filteredEnquiries = enquiries.filter((item) =>
    [
      item.full_name,
      item.email,
      item.phone,
      item.business_name,
      item.preferred_contact,
      item.project_description,
      item.service,
      item.status,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const newLeads = enquiries.filter(
    (item) => item.status === "new"
  ).length;

  const activeProjects = projects.filter(
    (item) =>
      item.status === "planning" ||
      item.status === "in_progress" ||
      item.status === "review"
  ).length;
  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-[#ff0033]">Checking access...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center p-5">
        <form
          onSubmit={signIn}
          className="panel reveal w-full max-w-md space-y-5 p-8"
        >
          <p className="text-xs font-bold tracking-[3px] text-[#ff0033]">
            AFTER HOURS / PRIVATE ACCESS
          </p>
          <h1 className="text-3xl font-black">
            Command Center.
          </h1>
          <p className="text-sm text-[#aaa]">
            Sign in with your authorized team account.
          </p>

          <input
            className="field"
            type="email"
            aria-label="Email address"
            autoComplete="username"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            className="field"
            type="password"
            aria-label="Password"
            autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button
            className="primary-button w-full"
            disabled={busy}
          >
            {busy ? "SIGNING IN..." : "SIGN IN"}
          </button>

          {message && (
            <p role="alert" className="text-sm text-[#ff8198]">
              {message}
            </p>
          )}
        </form>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center p-5">
        <div className="panel max-w-md space-y-5 p-8 text-center">
          <h1 className="text-2xl font-black">
            Access restricted
          </h1>
          <p className="text-sm text-[#aaa]">
            This account is not authorized to manage
            After Hours agency data.
          </p>
          {message && (
            <p role="alert" className="text-sm text-[#ff8198]">
              {message}
            </p>
          )}
          <button className="primary-button" onClick={signOut} disabled={busy}>
            SIGN OUT
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen lg:flex">
      {/* SIDEBAR */}
      <aside className="border-b border-[#303030] bg-[#111] p-5 lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
        <div className="mb-8">
          <h2 className="text-xl font-black tracking-wide">
            AFTER HOURS<span className="text-[#ff0033]">.</span>
          </h2>
          <p className="mt-2 text-[10px] tracking-[2px] text-[#999]">
            AGENCY COMMAND CENTER
          </p>
        </div>

        <nav className="flex gap-2 overflow-x-auto lg:flex-col">
          {navigation.map((item) => (
            <button
              key={item.id}
              className={`nav-item shrink-0 ${
                section === item.id ? "active" : ""
              }`}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          onClick={signOut}
          disabled={busy}
          className="mt-8 text-sm font-bold text-[#ff8198]"
        >
          Sign Out
        </button>
      </aside>

      {/* MAIN */}
      <main className="min-w-0 flex-1 p-5 md:p-9">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold tracking-[2px] text-[#ff0033]">
              AFTER HOURS / ADMIN
            </p>
            <h1 className="text-3xl font-black capitalize md:text-4xl">
              {section === "overview"
                ? "Command Center."
                : section}
            </h1>
            <p className="mt-2 text-sm text-[#aaa]">
              Manage your agency operations.
            </p>
          </div>

          <button
            onClick={loadData}
            className="secondary-button text-sm"
          >
            Refresh Data
          </button>
        </header>

        {message && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-[#7a3040] bg-[#29151b] p-4 text-sm text-[#ff8198]"
          >
            {message}
          </div>
        )}

        {section === "overview" && (
          <div className="reveal space-y-7">
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {[
                ["Total Enquiries", enquiries.length],
                ["New Leads", newLeads],
                ["Active Projects", activeProjects],
                ["Clients", clients.length],
              ].map(([label, value]) => (
                <div key={label} className="panel p-5">
                  <p className="text-xs text-[#aaa]">{label}</p>
                  <p className="mt-4 text-4xl font-black">{value}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {(["week", "month", "year"] as const).map((period) => {
                const bookings = bookingsInPeriod(enquiries, indiaDate(new Date()), period);
                return (
                  <button key={period} type="button" className="panel p-5 text-left" onClick={() => { setReportPeriod(period); setSection("client reports"); }}>
                    <p className="text-sm capitalize text-[#aaa]">Clients this {period}</p>
                    <p className="mt-3 text-3xl font-black">{groupBookingClients(bookings).length}</p>
                    <p className="mt-2 text-xs text-[#aaa]">{bookings.length} bookings submitted · IST</p>
                  </button>
                );
              })}
            </div>

            <div className="panel p-5">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-xl font-bold">
                  Recent Enquiries
                </h2>
                <button
                  className="text-sm text-[#ff647f]"
                  onClick={() => setSection("enquiries")}
                >
                  View All
                </button>
              </div>

              {enquiries.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 border-t border-[#303030] py-4"
                >
                  <div>
                    <p className="font-bold">{item.full_name}</p>
                    <p className="mt-1 text-xs text-[#aaa]">
                      {item.service} · {item.email}
                    </p>
                  </div>
                  <Status value={item.status} />
                </div>
              ))}

              {enquiries.length === 0 && (
                <p className="text-sm text-[#aaa]">
                  No enquiries found.
                </p>
              )}
            </div>
          </div>
        )}

        {section === "enquiries" && (
          <div className="panel reveal p-5">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-xl font-bold">
                Client Enquiries
              </h2>

              <input
                className="field max-w-sm"
                aria-label="Search enquiries"
                placeholder="Search enquiries..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Business / Contact</th>
                    <th>Preferred Booking (IST)</th>
                    <th>Project Details</th>
                    <th>Received</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEnquiries.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <p className="font-bold">{item.full_name}</p>
                        <p className="mt-1 text-[#aaa]">{item.email}</p>
                        <p className="mt-1 text-[#aaa]">
                          {item.phone ? <a href={`tel:${item.phone}`}>{item.phone}</a> : "Phone not provided"}
                        </p>
                      </td>
                      <td>{item.service}</td>
                      <td className="whitespace-normal">
                        <p>{item.business_name || "Business not provided"}</p>
                        <p className="mt-2 text-xs text-[#aaa]">Contact by: {item.preferred_contact || "Not provided"}</p>
                      </td>
                      <td>
                        {item.preferred_booking_at ? (
                          <>
                            <p>{new Date(item.preferred_booking_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}</p>
                            <p className="mt-1">{new Date(item.preferred_booking_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST</p>
                          </>
                        ) : "Not provided"}
                      </td>
                      <td className="max-w-xs whitespace-normal">
                        {item.project_description}
                        <details className="mt-3">
                          <summary className="cursor-pointer text-xs font-bold text-[#ff647f]">VIEW ALL BOOKING DETAILS</summary>
                          <div className="mt-4 min-w-64"><BookingDetails booking={item} /></div>
                        </details>
                      </td>
                      <td>
                        {new Date(item.created_at).toLocaleDateString()}
                      </td>
                      <td>
                        <select
                          className="field min-w-36 capitalize"
                          aria-label={`Enquiry status for ${item.full_name}`}
                          value={item.status}
                          onChange={(e) =>
                            updateEnquiry(item.id, e.target.value)
                          }
                        >
                          {enquiryStatuses.map((status) => (
                            <option key={status} value={status}>
                              {formatStatus(status)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredEnquiries.length === 0 && (
              <p className="py-8 text-center text-sm text-[#aaa]">
                No matching enquiries.
              </p>
            )}
          </div>
        )}

        {section === "clients" && (
          <div className="panel reveal p-5">
            <h2 className="mb-5 text-xl font-bold">
              Registered Clients
            </h2>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Client Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Client ID</th>
                    <th>Assigned Projects</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => (
                    <tr key={client.id}>
                      <td className="font-bold">
                        {client.full_name || "Unnamed client"}
                      </td>
                      <td className="font-mono text-xs text-[#aaa]">
                        {client.email ? <a href={`mailto:${client.email}`}>{client.email}</a> : "Not provided"}
                      </td>
                      <td>
                        {client.phone ? <a href={`tel:${client.phone}`}>{client.phone}</a> : "Not provided"}
                      </td>
                      <td className="font-mono text-xs text-[#aaa]">
                        {client.id}
                      </td>
                      <td>
                        {projects.filter(
                          (project) => project.client_id === client.id
                        ).length}
                      </td>
                      <td>
                        <button type="button" className="text-sm font-bold text-[#ff8198] disabled:opacity-40"
                          disabled={deletingClientId !== null || client.id === user.id}
                          onClick={() => void deleteClient(client)}
                          aria-label={`Delete client ${client.full_name || client.email || client.id}`}>
                          {deletingClientId === client.id ? "DELETING..." : "DELETE CLIENT"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {clients.length === 0 && (
              <p className="py-8 text-sm text-[#aaa]">
                No client profiles found.
              </p>
            )}
          </div>
        )}

        {section === "client reports" && <ClientReports bookings={enquiries} initialPeriod={reportPeriod} />}

        {section === "projects" && (
          <div className="reveal space-y-6">
            <form
              onSubmit={createProject}
              className="panel space-y-4 p-5"
            >
              <h2 className="text-xl font-bold">
                Create Client Project
              </h2>

              <input
                className="field"
                placeholder="Project title"
                aria-label="Project title"
                minLength={2}
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                maxLength={150}
                required
              />

              <textarea
                className="field min-h-28"
                placeholder="Project description"
                aria-label="Project description"
                value={projectDescription}
                onChange={(e) =>
                  setProjectDescription(e.target.value)
                }
              />

              <select
                className="field"
                value={projectClient}
                aria-label="Assign project to client"
                onChange={(e) => setProjectClient(e.target.value)}
              >
                <option value="">No client assigned</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.full_name || client.id}
                  </option>
                ))}
              </select>

              <button className="primary-button" disabled={busy}>
                CREATE PROJECT
              </button>
            </form>

            <div className="panel p-5">
              <h2 className="mb-5 text-xl font-bold">
                Project Pipeline
              </h2>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {projects.map((project) => {
                  const client = clients.find((item) => item.id === project.client_id);
                  const clientName = client?.full_name?.trim() || client?.email || (project.client_id ? "Client unavailable" : "Unassigned");
                  return (
                  <div
                    key={project.id}
                    className="rounded-xl border border-[#333] bg-[#222] p-5"
                  >
                    <p className="text-xs text-[#ff647f]">
                      CLIENT PROJECT
                    </p>
                    <h3 className="mt-3 text-lg font-bold">
                      {project.title}
                    </h3>
                    <p className="mt-2 text-sm text-[#aaa]">
                      {project.description || "No description"}
                    </p>
                    <p className="mt-3 break-words text-sm font-bold text-white">
                      Client: {clientName}
                    </p>
                    {client?.full_name?.trim() && client.email && (
                      <p className="mt-1 break-all text-xs text-[#aaa]">{client.email}</p>
                    )}

                    <select
                      className="field mt-5 capitalize"
                      aria-label={`Project status for ${project.title}`}
                      value={project.status}
                      onChange={(e) =>
                        updateProject(project.id, e.target.value)
                      }
                    >
                      {projectStatuses.map((status) => (
                        <option key={status} value={status}>
                          {formatStatus(status)}
                        </option>
                      ))}
                    </select>
                    <details className="mt-5">
                      <summary className="cursor-pointer text-sm font-bold text-[#ff647f]">
                        MANAGE MILESTONES &amp; FILES
                      </summary>
                      <ProjectWorkspace projectId={project.id} />
                    </details>
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm font-bold text-[#ff647f]">
                        OPEN CHAT · {clientName}
                      </summary>
                      <ProjectChat key={project.id} projectId={project.id}
                        clientId={project.client_id} clientName={clientName} projectTitle={project.title} />
                    </details>
                  </div>
                  );
                })}
              </div>

              {projects.length === 0 && (
                <p className="text-sm text-[#aaa]">
                  No client projects yet.
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
