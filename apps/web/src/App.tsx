import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams
} from "react-router-dom";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User
} from "firebase/auth";
import { apiFetch } from "./lib/api";
import { auth, discordProvider } from "./lib/firebase";

type SessionPayload = {
  data: {
    userId: string;
    email: string;
    guildIds: string[];
  };
};

type Guild = {
  id: string;
  name: string;
  description?: string;
  timezone: string;
  inviteCode: string;
};

type WarEventItem = {
  id: string;
  title: string;
  status: "scheduled" | "cancelled";
  prepAtUtc: string;
  startAtUtc: string;
  cancellationReason?: string;
  description?: string;
  attendanceSummary?: {
    attending: number;
    tentative: number;
    notAttending: number;
  };
};

type GuildApplication = {
  id: string;
  guildId: string;
  userId: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  source?: "search" | "invite";
  updatedAtUtc?: string;
  displayName?: string;
  familyName?: string;
  characters?: CharacterProfile[];
};

type ScheduleItem = {
  id: string;
  name: string;
  scheduleType: "recurring" | "one_off";
  description?: string;
  eventType?: "node_war" | "siege_war" | "custom";
  timezone?: string;
  prepTimeLocal?: string;
  startTimeLocal?: string;
  durationMinutes?: number;
  recurringDays?: number[];
  oneOffDate?: string;
  active?: boolean;
};

type AttendanceItem = {
  id: string;
  userId: string;
  displayName?: string;
  familyName?: string;
  characterName?: string;
  characters?: CharacterProfile[];
  status: "attending" | "tentative" | "not_attending";
  updatedAtUtc: string;
};

type CharacterProfile = {
  name: string;
  classTag: string;
  gearScore: number;
  garmothUrl?: string;
};

type UserProfile = {
  displayName: string;
  familyName: string;
  discordUserId?: string;
  characters: CharacterProfile[];
};

type GuildMemberProfile = {
  userId: string;
  role: "master" | "officer" | "member";
  displayName: string;
  familyName: string;
  characters: CharacterProfile[];
};

const WEEKDAY_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 0, label: "Sunday" }
];

function formatRecurringDays(days?: number[]) {
  if (!Array.isArray(days) || days.length === 0) return "Not set";
  const dayLabels = days
    .slice()
    .sort((a, b) => a - b)
    .map((dayValue) => WEEKDAY_OPTIONS.find((option) => option.value === dayValue)?.label ?? String(dayValue));
  return dayLabels.join(", ");
}

function formatAttendanceSummary(event: WarEventItem) {
  const summary = event.attendanceSummary;
  if (!summary) {
    return "Attending: 0 | Tentative: 0 | Not Attending: 0";
  }
  return `Attending: ${summary.attending} | Tentative: ${summary.tentative} | Not Attending: ${summary.notAttending}`;
}

function formatAttendanceSummaryCompact(event: WarEventItem) {
  const summary = event.attendanceSummary;
  if (!summary) {
    return "A: 0, T: 0, N: 0";
  }
  return `A: ${summary.attending}, T: ${summary.tentative}, N: ${summary.notAttending}`;
}

function LoadingSpinner({ label }: { label: string }) {
  return (
    <div className="page-shell loading-shell" role="status" aria-live="polite" aria-label={label}>
      <div className="spinner" />
      <p className="muted">{label}</p>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

function AppRoutes() {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<SessionPayload["data"] | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    const result = await apiFetch<SessionPayload>("/auth/session");
    setSession(result.data);
    return result.data;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setSession(null);
        setLoading(false);
        return;
      }
      try {
        await refreshSession();
      } catch {
        setSession(null);
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [refreshSession]);

  useEffect(() => {
    const handleAuthRequired = () => {
      void signOut(auth);
    };
    window.addEventListener("guildmanager:auth-required", handleAuthRequired);
    return () => window.removeEventListener("guildmanager:auth-required", handleAuthRequired);
  }, []);

  if (loading) return <LoadingSpinner label="Loading your workspace..." />;

  return (
    <Routes>
      <Route path="/" element={<LandingPage user={user} session={session} />} />
      <Route path="/login" element={<LoginPage user={user} />} />
      <Route path="/guilds/discover" element={<DiscoverPage session={session} user={user} />} />
      <Route
        path="/guilds/create"
        element={
          user ? (
            <CreateGuildPage
              onGuildCreated={(guildId) => {
                setSession((prev) => {
                  const current = prev?.guildIds ?? [];
                  if (current.includes(guildId)) return prev;
                  return {
                    ...(prev ?? { userId: user.uid, email: user.email ?? "", guildIds: [] }),
                    guildIds: [...current, guildId]
                  };
                });
                void refreshSession();
              }}
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        element={
          user ? (
            <Shell user={user} session={session} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      >
        <Route path="/guilds/:guildId/calendar" element={<CalendarPage />} />
        <Route path="/guilds/:guildId/events/:eventId" element={<EventDetailPage />} />
        <Route path="/guilds/:guildId/roster" element={<RosterPage currentUserId={session?.userId ?? ""} />} />
        <Route path="/guilds/:guildId/approvals" element={<ApprovalsPage />} />
        <Route path="/guilds/:guildId/schedules" element={<SchedulesPage />} />
        <Route path="/settings/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function EmptyState({
  title,
  detail,
  actionLabel,
  actionTo
}: {
  title: string;
  detail: string;
  actionLabel: string;
  actionTo: string;
}) {
  return (
    <article className="card empty-state">
      <h3>{title}</h3>
      <p className="muted">{detail}</p>
      <Link className="button-link primary" to={actionTo}>
        {actionLabel}
      </Link>
    </article>
  );
}

function LandingPage({
  user,
  session
}: {
  user: User | null;
  session: SessionPayload["data"] | null;
}) {
  const guildId = session?.guildIds?.[0];
  return (
    <div className="page-shell landing-shell">
      <header className="public-nav">
        <strong className="app-brand">Guild Manager</strong>
        <div className="row wrap">
          <Link to="/guilds/discover">Find Guild</Link>
          <Link to={user ? "/guilds/create" : "/login"}>{user ? "Create Guild" : "Sign In"}</Link>
          {user && <Link to={guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover"}>Dashboard</Link>}
          {user && <button onClick={() => void signOut(auth)}>Sign Out</button>}
        </div>
      </header>

      <section className="card hero marketing-hero landing-hero">
        <span className="eyebrow">BDO Guild Operations</span>
        <h1>Run your guild from one clean workspace.</h1>
        <p>
          Manage schedules, approvals, and attendance with role-based permissions so leaders and members always know what
          to do next.
        </p>
        <div className="row cta-row wrap">
          <Link className="button-link primary" to={user ? "/guilds/create" : "/login"}>
            {user ? "Create Guild Workspace" : "Sign In to Get Started"}
          </Link>
          <Link className="button-link" to="/guilds/discover">
            Browse Guilds
          </Link>
        </div>
      </section>

      <section className="landing-grid">
        <article className="card">
          <h3>Guild Master</h3>
          <p className="muted">Approve applicants, assign officer access, and oversee roster operations.</p>
        </article>
        <article className="card">
          <h3>Officer</h3>
          <p className="muted">Manage schedules and approvals while keeping attendance plans organized.</p>
        </article>
        <article className="card">
          <h3>Member</h3>
          <p className="muted">Set profile details once, then RSVP quickly for every event.</p>
        </article>
      </section>
    </div>
  );
}

function LoginPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");
  const [signUpEmail, setSignUpEmail] = useState("");
  const [signUpPassword, setSignUpPassword] = useState("");
  const [signUpFamilyName, setSignUpFamilyName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;
    void apiFetch<SessionPayload>("/auth/session")
      .then((result) => {
        if (!active) return;
        const guildId = result.data.guildIds?.[0];
        navigate(guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover", { replace: true });
      })
      .catch(() => {
        if (active) navigate("/guilds/discover", { replace: true });
      });
    return () => {
      active = false;
    };
  }, [navigate, user]);

  const doEmailSignIn = async () => {
    setError("");
    if (!signInEmail.trim() || !signInPassword) {
      setError("Enter email and password to sign in.");
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, signInEmail.trim(), signInPassword);
    } catch (err) {
      setError(`Sign in failed: ${String(err)}`);
    }
  };

  const doEmailSignUp = async () => {
    setError("");
    if (!signUpEmail.trim() || !signUpPassword) {
      setError("Enter email and password to create an account.");
      return;
    }
    if (!signUpFamilyName.trim()) {
      setError("Family name is required for sign up.");
      return;
    }
    try {
      await createUserWithEmailAndPassword(auth, signUpEmail.trim(), signUpPassword);
      try {
        await apiFetch("/users/me/profile", {
          method: "PUT",
          body: JSON.stringify({
            familyName: signUpFamilyName.trim()
          })
        });
      } catch (err) {
        await signOut(auth);
        setError(`Sign up failed: ${String(err)}`);
      }
    } catch (err) {
      setError(`Sign up failed: ${String(err)}`);
    }
  };

  const doDiscordSignIn = async () => {
    setError("");
    try {
      await signInWithPopup(auth, discordProvider);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="page-shell login-shell">
      <header className="public-nav">
        <strong className="app-brand">Guild Manager</strong>
        <div className="row wrap">
          <Link to="/">Home</Link>
          <Link to="/guilds/discover">Find Guilds</Link>
        </div>
      </header>
      <div className="card login-card">
        <h1>Welcome to Guild Manager</h1>
        <p className="muted">Use Sign In for existing accounts. Use Sign Up to create a new account with family name.</p>
        <div className="auth-columns">
          <section className="card inset auth-panel">
            <h2>Sign In</h2>
            <input value={signInEmail} onChange={(e) => setSignInEmail(e.target.value)} placeholder="Email" />
            <input
              type="password"
              value={signInPassword}
              onChange={(e) => setSignInPassword(e.target.value)}
              placeholder="Password"
            />
            <button onClick={doEmailSignIn}>Sign In</button>
            <p className="muted tiny">Existing users go straight to dashboard after sign in.</p>
            <button className="save-button-primary" onClick={doDiscordSignIn}>
              Continue with Discord
            </button>
          </section>
          <section className="card inset auth-panel">
            <h2>Sign Up</h2>
            <input value={signUpEmail} onChange={(e) => setSignUpEmail(e.target.value)} placeholder="Email" />
            <input
              type="password"
              value={signUpPassword}
              onChange={(e) => setSignUpPassword(e.target.value)}
              placeholder="Password"
            />
            <input
              value={signUpFamilyName}
              onChange={(e) => setSignUpFamilyName(e.target.value)}
              placeholder="Family Name (required)"
            />
            <button onClick={doEmailSignUp}>Create Account</button>
            <p className="muted tiny">Family name is required so guild masters can identify you in approvals.</p>
          </section>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function Shell({ user, session }: { user: User; session: SessionPayload["data"] | null }) {
  const location = useLocation();
  const guildIdFromPath = useMemo(() => {
    const match = location.pathname.match(/^\/guilds\/([^/]+)/);
    return match?.[1] ?? "";
  }, [location.pathname]);
  const guildId = useMemo(
    () => guildIdFromPath || session?.guildIds?.[0] || "",
    [guildIdFromPath, session?.guildIds]
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <strong className="app-brand">Guild Manager</strong>
        <span className="badge">{Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
        <span>{user.email}</span>
        <button onClick={() => void signOut(auth)}>Sign Out</button>
      </header>
      <div className="layout">
        <nav className="side-nav">
          <Link to={guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover"}>Calendar</Link>
          <Link to={guildId ? `/guilds/${guildId}/roster` : "/guilds/discover"}>Roster</Link>
          <Link to={guildId ? `/guilds/${guildId}/approvals` : "/guilds/discover"}>Approvals</Link>
          <Link to={guildId ? `/guilds/${guildId}/schedules` : "/guilds/discover"}>Schedules</Link>
          <Link to="/settings/profile">Settings</Link>
          <Link to="/guilds/discover">Guild Directory</Link>
        </nav>
        <main className="content">
          <Outlet />
        </main>
      </div>
      <footer className="mobile-nav">
        <Link to={guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover"}>Calendar</Link>
        <Link to={guildId ? `/guilds/${guildId}/roster` : "/guilds/discover"}>Roster</Link>
        <Link to="/settings/profile">More</Link>
      </footer>
    </div>
  );
}

function DiscoverPage({ session, user }: { session: SessionPayload["data"] | null; user: User | null }) {
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [myApplications, setMyApplications] = useState<GuildApplication[]>([]);
  const [query, setQuery] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const isInGuild = (session?.guildIds?.length ?? 0) > 0;

  useEffect(() => {
    apiFetch<{ data: Guild[] }>(`/guilds/search?q=${encodeURIComponent(query)}`)
      .then((result) => setGuilds(result.data))
      .catch(() => setGuilds([]));
  }, [query]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ data: GuildApplication[] }>("/users/me/applications")
      .then((result) => setMyApplications(result.data))
      .catch(() => setMyApplications([]));
  }, [user]);

  const applicationStatusLabel = useCallback((status?: GuildApplication["status"]) => {
    if (!status) return "";
    if (status === "pending") return "Pending approval";
    if (status === "approved") return "Approved";
    if (status === "rejected") return "Rejected";
    return "Withdrawn";
  }, []);

  return (
    <div className="page-shell">
      <header className="public-nav">
        <strong className="app-brand">Guild Manager</strong>
        <div className="row">
          <Link to="/">Home</Link>
          {!user && <Link to="/login">Login</Link>}
          {session?.guildIds?.[0] && <Link to={`/guilds/${session.guildIds[0]}/calendar`}>Dashboard</Link>}
          {user && <button onClick={() => void signOut(auth)}>Sign Out</button>}
        </div>
      </header>
      <h2>Guild Directory</h2>
      <div className="row">
        <input placeholder="Search guilds" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Link to={user ? "/guilds/create" : "/login"} className="button-link primary">
          {user ? "Create Guild" : "Login"}
        </Link>
      </div>
      {!user && <p className="muted">Search is public. Login is required before applying or joining a guild.</p>}
      {user && isInGuild && (
        <p className="muted">You can only belong to one guild at a time. Leave your current guild in Settings before applying.</p>
      )}
      {actionMessage && <p className="muted">{actionMessage}</p>}
      <div className="list">
        {guilds.map((guild) => (
          (() => {
            const myApplication = myApplications.find((application) => application.guildId === guild.id);
            const hasPendingApplication = myApplication?.status === "pending";
            return (
              <article key={guild.id} className="card">
                <h3>{guild.name}</h3>
                <p>{guild.description || "No description yet."}</p>
                {myApplication && (
                  <p className="muted">Your application status: {applicationStatusLabel(myApplication.status)}</p>
                )}
                <div className="row">
                  <button
                    disabled={!user || isInGuild || hasPendingApplication}
                    onClick={async () => {
                      if (!user || isInGuild || hasPendingApplication) return;
                      try {
                        await apiFetch(`/guilds/${guild.id}/apply`, { method: "POST" });
                        setMyApplications((previous) => [
                          ...previous.filter((application) => application.guildId !== guild.id),
                          {
                            id: `pending-${guild.id}`,
                            guildId: guild.id,
                            userId: user.uid,
                            status: "pending",
                            source: "search",
                            updatedAtUtc: new Date().toISOString()
                          }
                        ]);
                        setActionMessage(`Applied to ${guild.name}.`);
                      } catch (err) {
                        setActionMessage(String(err));
                      }
                    }}
                  >
                    {hasPendingApplication ? "Application Pending" : "Apply"}
                  </button>
                  <button
                    disabled={!user || isInGuild || hasPendingApplication}
                    onClick={async () => {
                      if (!user || isInGuild || hasPendingApplication) return;
                      try {
                        await apiFetch(`/guilds/${guild.id}/join`, { method: "POST" });
                        setMyApplications((previous) => [
                          ...previous.filter((application) => application.guildId !== guild.id),
                          {
                            id: `pending-${guild.id}`,
                            guildId: guild.id,
                            userId: user.uid,
                            status: "pending",
                            source: "invite",
                            updatedAtUtc: new Date().toISOString()
                          }
                        ]);
                        setActionMessage(`Join request sent to ${guild.name}.`);
                      } catch (err) {
                        setActionMessage(String(err));
                      }
                    }}
                  >
                    {hasPendingApplication ? "Application Pending" : "Join with Invite Convenience"}
                  </button>
                </div>
              </article>
            );
          })()
        ))}
        {guilds.length === 0 && (
          <EmptyState
            title={query ? "No guilds match this search yet." : "No guilds listed yet."}
            detail="Try a broader search or create the first guild for your team."
            actionLabel={user ? "Create Guild" : "Sign In to Create Guild"}
            actionTo={user ? "/guilds/create" : "/login"}
          />
        )}
      </div>
    </div>
  );
}

function CreateGuildPage({ onGuildCreated }: { onGuildCreated: (guildId: string) => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [discordUrl, setDiscordUrl] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError("");
    setSubmitting(true);
    try {
      const result = await apiFetch<{ data: { id: string } }>("/guilds", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          discordUrl: discordUrl.trim() || undefined,
          timezone: "America/Los_Angeles",
          prepOffsetMinutes: -30
        })
      });
      onGuildCreated(result.data.id);
      navigate(`/guilds/${result.data.id}/calendar`);
    } catch (err) {
      const message = String(err);
      if (message.includes("AUTH_REQUIRED")) {
        setError("Your session expired. Please log in again.");
        navigate("/login");
      } else if (message.includes("Invalid url")) {
        setError("Discord URL must be a valid URL (or leave it blank).");
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-shell narrow">
      <h2>Create Guild</h2>
      <div className="card">
        <input placeholder="Guild Name" value={name} onChange={(e) => setName(e.target.value)} />
        <textarea
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <input
          placeholder="Discord URL"
          value={discordUrl}
          onChange={(e) => setDiscordUrl(e.target.value)}
        />
        <button disabled={submitting || !name.trim()} onClick={submit}>
          {submitting ? "Creating..." : "Create and Continue"}
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function CalendarPage() {
  const { guildId = "" } = useParams();
  const [events, setEvents] = useState<WarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const toLocalIsoDay = useCallback((date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<{ data: WarEventItem[] }>(`/guilds/${guildId}/events`)
      .then((r) => {
        if (!active) return;
        setEvents(r.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [guildId]);

  const eventsByDay = useMemo(() => {
    return events.reduce<Record<string, WarEventItem[]>>((acc, event) => {
      const key = toLocalIsoDay(new Date(event.startAtUtc));
      if (!acc[key]) acc[key] = [];
      acc[key].push(event);
      return acc;
    }, {});
  }, [events, toLocalIsoDay]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const start = new Date(firstOfMonth);
    start.setDate(1 - firstOfMonth.getDay());
    return Array.from({ length: 42 }, (_, idx) => {
      const day = new Date(start);
      day.setDate(start.getDate() + idx);
      const key = toLocalIsoDay(day);
      const inCurrentMonth = day.getMonth() === monthCursor.getMonth();
      return { date: day, key, inCurrentMonth, events: eventsByDay[key] ?? [] };
    });
  }, [eventsByDay, monthCursor, toLocalIsoDay]);

  if (loading) {
    return <LoadingSpinner label="Loading calendar..." />;
  }

  return (
    <div className="page-shell">
      <div className="row between wrap">
        <h2>Calendar</h2>
        <div className="row view-toggle">
          <button
            className={viewMode === "calendar" ? "button-active" : ""}
            onClick={() => setViewMode("calendar")}
          >
            Calendar View
          </button>
          <button className={viewMode === "list" ? "button-active" : ""} onClick={() => setViewMode("list")}>
            List View
          </button>
        </div>
      </div>

      {events.length === 0 && (
        <EmptyState
          title="No upcoming events yet."
          detail="Create a schedule to automatically generate your first war events."
          actionLabel="Create Schedule"
          actionTo={`/guilds/${guildId}/schedules`}
        />
      )}

      {events.length > 0 && viewMode === "calendar" && (
        <>
          <div className="card month-toolbar">
            <button
              className="month-nav-button"
              onClick={() => setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
            >
              Previous
            </button>
            <h3 className="month-title">
              {monthCursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </h3>
            <button
              className="month-nav-button"
              onClick={() => setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
            >
              Next
            </button>
          </div>
          <div className="calendar-month-grid">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
              <div key={label} className="calendar-header">
                {label}
              </div>
            ))}
            {calendarCells.map((cell) => (
              <article
                key={cell.key}
                className={`calendar-cell${cell.inCurrentMonth ? "" : " calendar-cell-outside"}`}
              >
                <div className="calendar-day-number">{cell.date.getDate()}</div>
                <div className="calendar-cell-events">
                  {cell.events.length > 0 ? (
                    cell.events.slice(0, 2).map((event) => (
                      <Link key={event.id} className="calendar-event-link" to={`/guilds/${guildId}/events/${event.id}`}>
                        <span className="calendar-event-title">{event.title}</span>
                        <span className="muted tiny">{formatAttendanceSummaryCompact(event)}</span>
                        <span className={`status ${event.status}`}>{event.status}</span>
                      </Link>
                    ))
                  ) : (
                    <p className="muted tiny">No events</p>
                  )}
                  {cell.events.length > 2 && <p className="muted tiny">+{cell.events.length - 2} more</p>}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {events.length > 0 && viewMode === "list" && (
        <div className="list">
          {events.map((event) => (
            <article className="card" key={event.id}>
              <div className="row between">
                <h3>{event.title}</h3>
                <span className={`status ${event.status}`}>{event.status}</span>
              </div>
              <p>
                Prep: {new Date(event.prepAtUtc).toLocaleString()} | Start: {new Date(event.startAtUtc).toLocaleString()}
              </p>
              <p className="muted">{formatAttendanceSummary(event)}</p>
              {event.description && <p className="muted">{event.description}</p>}
              {event.status !== "scheduled" && (
                <p className="muted">{event.cancellationReason || "Cancelled by leadership."}</p>
              )}
              <Link to={`/guilds/${guildId}/events/${event.id}`}>Open Event</Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function EventDetailPage() {
  const { guildId = "", eventId = "" } = useParams();
  const [event, setEvent] = useState<WarEventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState("");
  const [myAttendance, setMyAttendance] = useState<AttendanceItem | null>(null);
  const [leaderAttendance, setLeaderAttendance] = useState<AttendanceItem[]>([]);
  const [myProfileCharacters, setMyProfileCharacters] = useState<CharacterProfile[]>([]);
  const [selectedCharacterName, setSelectedCharacterName] = useState("");
  const localEventDateLabel = useMemo(() => {
    if (!event) return "";
    return new Date(event.startAtUtc).toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }, [event]);

  const formatAttendancePerson = useCallback((entry: AttendanceItem) => {
    const displayName = entry.displayName?.trim();
    const familyName = entry.familyName?.trim();
    const attendanceCharacterName = entry.characterName?.trim();
    if (familyName && attendanceCharacterName) return `${familyName} (${attendanceCharacterName})`;
    if (familyName) return familyName;
    if (displayName) return displayName;
    if (attendanceCharacterName) return attendanceCharacterName;
    return entry.userId;
  }, []);

  const formatLeadershipBuild = useCallback((entry: AttendanceItem) => {
    const attendanceCharacterName = entry.characterName?.trim();
    if (!attendanceCharacterName) {
      return "No character selected for this RSVP.";
    }

    const matchingCharacter = (entry.characters ?? []).find(
      (character) => character.name.trim() === attendanceCharacterName
    );

    if (!matchingCharacter) {
      return `${attendanceCharacterName} - class and GS unavailable.`;
    }

    const classLabel = matchingCharacter.classTag?.trim() || "Class not set";
    return `${attendanceCharacterName} - ${classLabel} | GS ${matchingCharacter.gearScore}`;
  }, []);

  const leadershipCounts = useMemo(() => {
    return leaderAttendance.reduce(
      (acc, entry) => {
        if (entry.status === "attending") acc.attending += 1;
        if (entry.status === "not_attending") acc.notAttending += 1;
        if (entry.status === "tentative") acc.tentative += 1;
        return acc;
      },
      { attending: 0, notAttending: 0, tentative: 0 }
    );
  }, [leaderAttendance]);

  const loadData = useCallback(async () => {
    const [eventsResult, myAttendanceResult, myProfileResult] = await Promise.all([
      apiFetch<{ data: WarEventItem[] }>(`/guilds/${guildId}/events`),
      apiFetch<{ data: AttendanceItem | null }>(`/guilds/${guildId}/events/${eventId}/attendance/me`),
      apiFetch<{ data: UserProfile }>("/users/me/profile")
    ]);
    setEvent(eventsResult.data.find((item) => item.id === eventId) ?? null);
    setMyAttendance(myAttendanceResult.data);
    const characters = myProfileResult.data.characters ?? [];
    setMyProfileCharacters(characters);
    setSelectedCharacterName(
      myAttendanceResult.data?.characterName ??
        characters[0]?.name ??
        ""
    );

    try {
      const leadershipResult = await apiFetch<{ data: AttendanceItem[] }>(
        `/guilds/${guildId}/events/${eventId}/attendance`
      );
      setLeaderAttendance(leadershipResult.data);
    } catch {
      setLeaderAttendance([]);
    }
  }, [eventId, guildId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadData();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const setAttendance = async (status: "attending" | "tentative" | "not_attending") => {
    if (status !== "not_attending" && !selectedCharacterName.trim()) {
      setStatusMessage("Select a character before saving RSVP.");
      return;
    }
    await apiFetch(`/guilds/${guildId}/events/${eventId}/attendance`, {
      method: "POST",
      body: JSON.stringify({
        status,
        ...(status !== "not_attending" ? { characterName: selectedCharacterName } : {})
      })
    });
    await loadData();
    setStatusMessage(`Saved RSVP: ${status.replace("_", " ")}.`);
  };

  if (loading) {
    return <LoadingSpinner label="Loading event details..." />;
  }

  if (!event) {
    return (
      <div className="page-shell">
        <EmptyState
          title="Event not found."
          detail="This event may have been removed or is outside your current event window."
          actionLabel="Back to Calendar"
          actionTo={`/guilds/${guildId}/calendar`}
        />
      </div>
    );
  }

  return (
    <div className="page-shell">
      <h2>Event Detail</h2>
      <article className="card">
        <div className="row between wrap">
          <h3>{event.title}</h3>
          <span className={`status ${event.status}`}>{event.status}</span>
        </div>
        <p>
          Date: {localEventDateLabel}
        </p>
        <p>
          Prep: {new Date(event.prepAtUtc).toLocaleString()} | Start: {new Date(event.startAtUtc).toLocaleString()}
        </p>
        {event.description ? (
          <p className="muted">{event.description}</p>
        ) : (
          <p className="muted">No description provided for this event.</p>
        )}
        {event.status !== "scheduled" && (
          <p className="muted">{event.cancellationReason || "Cancelled by leadership."}</p>
        )}
        <div className="row wrap">
          <Link className="button-link" to={`/guilds/${guildId}/calendar`}>
            Back to Calendar
          </Link>
          <button
            onClick={async () => {
              await apiFetch(`/guilds/${guildId}/events/${eventId}/cancel`, {
                method: "POST",
                body: JSON.stringify({ reason: "Leadership cancelled this event." })
              });
              await loadData();
            }}
          >
            Cancel Event
          </button>
        </div>
      </article>

      <article className="card">
        <h3>Attendance Input</h3>
        <p className="muted">
          Your current RSVP: <strong>{myAttendance?.status?.replace("_", " ") ?? "not set"}</strong>
        </p>
        {myAttendance?.characterName && <p className="muted">Current character: {myAttendance.characterName}</p>}
        {event.status === "scheduled" ? (
          <>
            <select
              value={selectedCharacterName}
              onChange={(e) => setSelectedCharacterName(e.target.value)}
              aria-label="RSVP character"
            >
              <option value="">Select character for this event</option>
              {myProfileCharacters.map((character) => (
                <option key={character.name} value={character.name}>
                  {character.name} ({character.classTag} | GS {character.gearScore})
                </option>
              ))}
            </select>
            <div className="row wrap">
              <button onClick={() => setAttendance("attending")}>Attending</button>
              <button onClick={() => setAttendance("tentative")}>Tentative</button>
              <button onClick={() => setAttendance("not_attending")}>Not Attending</button>
            </div>
          </>
        ) : (
          <p className="muted">RSVP is closed because this event is not in scheduled state.</p>
        )}
        {statusMessage && <p className="muted">{statusMessage}</p>}
      </article>

      <article className="card">
        <h3>Leadership Attendance View</h3>
        <div className="row wrap">
          <span className="badge">Total Attending: {leadershipCounts.attending}</span>
          <span className="badge">Not Attending: {leadershipCounts.notAttending}</span>
          <span className="badge">Tentative: {leadershipCounts.tentative}</span>
        </div>
        {leaderAttendance.length > 0 ? (
          <div className="list compact">
            {leaderAttendance.map((entry) => (
              <div className="row between wrap" key={entry.id}>
                <div>
                  <span>{formatAttendancePerson(entry)}</span>
                  <p className="muted tiny">{formatLeadershipBuild(entry)}</p>
                </div>
                <span className={`status ${entry.status}`}>
                  {entry.status.replace("_", " ")}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Visible for guild leader role. No attendance records yet, or access is restricted.</p>
        )}
      </article>
    </div>
  );
}

function RosterPage({ currentUserId }: { currentUserId: string }) {
  const { guildId = "" } = useParams();
  const [loading, setLoading] = useState(true);
  const [memberProfiles, setMemberProfiles] = useState<GuildMemberProfile[]>([]);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const getProfileCharacters = useCallback((profile: GuildMemberProfile): CharacterProfile[] => {
    return Array.isArray(profile.characters) ? profile.characters : [];
  }, []);

  const refreshMemberProfiles = useCallback(async () => {
    const memberProfilesResult = await apiFetch<{ data: GuildMemberProfile[] }>(`/guilds/${guildId}/member-profiles`);
    setMemberProfiles(memberProfilesResult.data);
  }, [guildId]);

  const formatRosterIdentity = useCallback((profile?: { familyName?: string; displayName?: string }) => {
    const familyName = profile?.familyName?.trim();
    const displayName = profile?.displayName?.trim();
    if (familyName) return familyName;
    return displayName || "Unconfigured profile";
  }, []);

  const formatRoleLabel = useCallback((role: GuildMemberProfile["role"]) => {
    if (role === "master") return "Guild Master";
    if (role === "officer") return "Officer";
    return "Member";
  }, []);

  const currentUserRole = useMemo(() => {
    return memberProfiles.find((profile) => profile.userId === currentUserId)?.role;
  }, [currentUserId, memberProfiles]);
  const isGuildMaster = currentUserRole === "master";

  useEffect(() => {
    let active = true;
    void refreshMemberProfiles()
      .then(() => {
        if (!active) return;
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshMemberProfiles]);

  const updateMemberRole = useCallback(
    async (targetUserId: string, targetRole: "member" | "officer") => {
      try {
        setUpdatingUserId(targetUserId);
        setStatusMessage("");
        await apiFetch(`/guilds/${guildId}/members/${targetUserId}/role`, {
          method: "PUT",
          body: JSON.stringify({ role: targetRole })
        });
        await refreshMemberProfiles();
        setStatusMessage(
          targetRole === "officer"
            ? "Member promoted to Officer permissions."
            : "Officer changed to Member permissions."
        );
      } catch (err) {
        setStatusMessage(String(err));
      } finally {
        setUpdatingUserId(null);
      }
    },
    [guildId, refreshMemberProfiles]
  );

  if (loading) {
    return <LoadingSpinner label="Loading roster..." />;
  }

  return (
    <div className="page-shell">
      <h2>Roster</h2>
      <article className="card">
        <h3>Role Permissions</h3>
        <p className="muted">Guild permissions are separated by role for safer operations.</p>
        <ul>
          <li>Guild Master: full access, including role management, member kick, approvals, and schedules.</li>
          <li>Officer: approve/reject applicants and create/update schedules.</li>
          <li>Member: manage own RSVP and personal profile settings.</li>
        </ul>
        <p className="muted">Your role: {currentUserRole ? formatRoleLabel(currentUserRole) : "Not detected"}</p>
        {!isGuildMaster && (
          <p className="muted tiny">Only Guild Master can change a member between Officer and Member roles.</p>
        )}
      </article>
      <div className="list">
        {memberProfiles.map((profile) => (
          <article key={profile.userId} className="card">
            <div className="row between wrap">
              <strong>{formatRosterIdentity(profile)}</strong>
              <span className="badge">{formatRoleLabel(profile.role)}</span>
            </div>
            {isGuildMaster && profile.userId !== currentUserId && profile.role !== "master" && (
              <div className="row wrap">
                {profile.role !== "officer" && (
                  <button
                    disabled={updatingUserId === profile.userId}
                    onClick={() => void updateMemberRole(profile.userId, "officer")}
                  >
                    Promote to Officer
                  </button>
                )}
                {profile.role !== "member" && (
                  <button
                    disabled={updatingUserId === profile.userId}
                    onClick={() => void updateMemberRole(profile.userId, "member")}
                  >
                    Change to Member
                  </button>
                )}
              </div>
            )}
            {getProfileCharacters(profile).length > 0 ? (
              <div className="list compact">
                {getProfileCharacters(profile).map((character) => (
                  <div key={`${profile.userId}-${character.name}`} className="row between wrap card inset">
                    <span>
                      {character.name}: {character.classTag || "Class not set"}
                    </span>
                    {character.garmothUrl && (
                      <a href={character.garmothUrl} target="_blank" rel="noreferrer">
                        Character Sheet
                      </a>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No classes configured in Settings yet.</p>
            )}
          </article>
        ))}
        {memberProfiles.length === 0 && (
          <EmptyState
            title="No roster profiles available yet."
            detail="Members can configure family and character builds from Settings."
            actionLabel="Open Settings"
            actionTo="/settings/profile"
          />
        )}
      </div>
      {statusMessage && <p className="muted">{statusMessage}</p>}
    </div>
  );
}

function ApprovalsPage() {
  const { guildId = "" } = useParams();
  const [applications, setApplications] = useState<GuildApplication[]>([]);
  const refresh = useCallback(
    () =>
      apiFetch<{ data: GuildApplication[] }>(`/guilds/${guildId}/applications`).then((r) =>
        setApplications(r.data)
      ),
    [guildId]
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <div className="page-shell">
      <h2>Approvals</h2>
      <div className="list">
        {applications.map((app) => (
          <article className="card" key={app.id}>
            <p>
              <strong>{app.familyName?.trim() || app.displayName?.trim() || "Unconfigured family name"}</strong>
            </p>
            <p className="muted tiny">{app.userId}</p>
            {Array.isArray(app.characters) && app.characters.length > 0 ? (
              <p className="muted tiny">
                Primary: {app.characters[0].name} ({app.characters[0].classTag || "Class not set"} | GS{" "}
                {app.characters[0].gearScore})
              </p>
            ) : (
              <p className="muted tiny">No character profile configured yet.</p>
            )}
            <div className="row">
              <button
                onClick={async () => {
                  await apiFetch(`/guilds/${guildId}/members/${app.id}/approval`, {
                    method: "POST",
                    body: JSON.stringify({ action: "approve" })
                  });
                  await refresh();
                }}
              >
                Approve
              </button>
              <button
                onClick={async () => {
                  await apiFetch(`/guilds/${guildId}/members/${app.id}/approval`, {
                    method: "POST",
                    body: JSON.stringify({ action: "reject" })
                  });
                  await refresh();
                }}
              >
                Reject
              </button>
            </div>
          </article>
        ))}
        {applications.length === 0 && (
          <EmptyState
            title="No pending applications."
            detail="New applicants will appear here for officer and leader review."
            actionLabel="Open Guild Directory"
            actionTo="/guilds/discover"
          />
        )}
      </div>
    </div>
  );
}

function SchedulesPage() {
  const { guildId = "" } = useParams();
  const [name, setName] = useState("T1 Node War");
  const [description, setDescription] = useState("");
  const [scheduleType, setScheduleType] = useState<"recurring" | "one_off">("recurring");
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [oneOffDate, setOneOffDate] = useState("");
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const refresh = useCallback(
    () =>
      apiFetch<{ data: ScheduleItem[] }>(`/guilds/${guildId}/schedules`).then((r) =>
        setSchedules(r.data)
      ),
    [guildId]
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  const resetForm = () => {
    setName("T1 Node War");
    setDescription("");
    setScheduleType("recurring");
    setSelectedDays([1, 2, 3, 4, 5]);
    setOneOffDate("");
    setEditingScheduleId(null);
  };

  return (
    <div className="page-shell">
      <h2>Schedules</h2>
      <div className="card">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Schedule Name" />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional event description (prep goals, strategy notes, attendance expectations)"
        />
        <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value as "recurring" | "one_off")}>
          <option value="recurring">Recurring</option>
          <option value="one_off">One Off</option>
        </select>
        {scheduleType === "recurring" ? (
          <div className="weekday-picker" role="group" aria-label="Recurring days">
            {WEEKDAY_OPTIONS.map((dayOption) => (
              <label key={dayOption.value} className="weekday-option">
                <input
                  type="checkbox"
                  checked={selectedDays.includes(dayOption.value)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedDays((current) => [...new Set([...current, dayOption.value])]);
                      return;
                    }
                    setSelectedDays((current) => current.filter((value) => value !== dayOption.value));
                  }}
                />
                <span>{dayOption.label}</span>
              </label>
            ))}
          </div>
        ) : (
          <input value={oneOffDate} onChange={(e) => setOneOffDate(e.target.value)} placeholder="YYYY-MM-DD" />
        )}
        <button
          disabled={saving || !name.trim() || (scheduleType === "recurring" && selectedDays.length === 0)}
          onClick={async () => {
            try {
              setSaving(true);
              setStatusMessage("");
              const payload = {
                name,
                description: description.trim() || undefined,
                scheduleType,
                eventType: name.toLowerCase().includes("siege") ? "siege_war" : "node_war",
                timezone: "America/Los_Angeles",
                prepTimeLocal: "17:30",
                startTimeLocal: "18:00",
                durationMinutes: 60,
                recurringDays:
                  scheduleType === "recurring"
                    ? selectedDays.slice().sort((a, b) => a - b)
                    : undefined,
                oneOffDate: scheduleType === "one_off" ? oneOffDate : undefined,
                active: true
              };
              if (editingScheduleId) {
                await apiFetch(`/guilds/${guildId}/schedules/${editingScheduleId}`, {
                  method: "PUT",
                  body: JSON.stringify(payload)
                });
                setStatusMessage("Schedule updated and future events regenerated.");
              } else {
                await apiFetch(`/guilds/${guildId}/schedules`, {
                  method: "POST",
                  body: JSON.stringify(payload)
                });
                setStatusMessage("Schedule created.");
              }
              await refresh();
              resetForm();
            } catch (err) {
              setStatusMessage(String(err));
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving..." : editingScheduleId ? "Save Schedule Changes" : "Create Schedule"}
        </button>
        {editingScheduleId && (
          <button
            onClick={() => {
              resetForm();
              setStatusMessage("Edit cancelled.");
            }}
          >
            Cancel Edit
          </button>
        )}
        {statusMessage && <p className="muted">{statusMessage}</p>}
      </div>
      <div className="list">
        {schedules.map((schedule) => (
          <article key={schedule.id} className="card">
            <h3>{schedule.name}</h3>
            <p>{schedule.scheduleType}</p>
            {schedule.description ? (
              <p className="muted">{schedule.description}</p>
            ) : (
              <p className="muted">No description added yet.</p>
            )}
            {schedule.scheduleType === "recurring" && (
              <p className="muted">
                Days:{" "}
                {formatRecurringDays(schedule.recurringDays)}
              </p>
            )}
            {schedule.scheduleType === "one_off" && (
              <p className="muted">Date: {schedule.oneOffDate || "Not set"}</p>
            )}
            <div className="row wrap">
              <button
                onClick={() => {
                  setEditingScheduleId(schedule.id);
                  setName(schedule.name);
                  setDescription(schedule.description ?? "");
                  setScheduleType(schedule.scheduleType);
                  setSelectedDays(
                    Array.isArray(schedule.recurringDays) && schedule.recurringDays.length > 0
                      ? schedule.recurringDays
                      : [1, 2, 3, 4, 5]
                  );
                  setOneOffDate(schedule.oneOffDate ?? "");
                  setStatusMessage("Editing schedule. Save to apply updates.");
                }}
              >
                Edit and Save
              </button>
            </div>
          </article>
        ))}
        {schedules.length === 0 && (
          <EmptyState
            title="No schedules created yet."
            detail="Set up a recurring or one-off schedule to generate upcoming war events."
            actionLabel="Create First Schedule"
            actionTo={`/guilds/${guildId}/schedules`}
          />
        )}
      </div>
    </div>
  );
}

function ProfilePage() {
  const [discordUserId, setDiscordUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [characters, setCharacters] = useState<CharacterProfile[]>([]);
  const [profileMessage, setProfileMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const navigate = useNavigate();
  const guildIdMatch = window.location.pathname.match(/\/guilds\/([^/]+)/)?.[1];

  useEffect(() => {
    apiFetch<{ data: UserProfile }>("/users/me/profile")
      .then((result) => {
        setDisplayName(result.data.displayName ?? "");
        setFamilyName(result.data.familyName ?? "");
        setDiscordUserId(result.data.discordUserId ?? "");
        setCharacters(result.data.characters ?? []);
      })
      .catch(() => {
        setDisplayName("");
        setFamilyName("");
        setDiscordUserId("");
        setCharacters([]);
      });
  }, []);

  return (
    <div className="page-shell narrow">
      <h2>Profile and Settings</h2>
      <div className="card">
        <input
          value={discordUserId}
          onChange={(e) => setDiscordUserId(e.target.value)}
          placeholder="Discord User ID"
        />
        <button
          className="save-button-primary"
          disabled={isSaving}
          onClick={async () => {
            const normalizedCharacters = characters.map((character) => ({
              name: character.name.trim(),
              classTag: character.classTag.trim(),
              gearScore: Number(character.gearScore) || 0,
              garmothUrl: character.garmothUrl?.trim() || undefined
            }));
            const hasIncompleteCharacter = normalizedCharacters.some(
              (character) => !character.name
            );
            if (hasIncompleteCharacter) {
              setProfileMessage("Each character row must include at least a character name.");
              return;
            }
            setIsSaving(true);
            setProfileMessage("");
            try {
              await apiFetch("/users/me/profile", {
                method: "PUT",
                body: JSON.stringify({
                  displayName: displayName.trim(),
                  familyName: familyName.trim(),
                  discordUserId: discordUserId.trim(),
                  characters: normalizedCharacters
                })
              });
              setCharacters(normalizedCharacters);
              setProfileMessage("All profile settings saved.");
            } catch (err) {
              setProfileMessage(String(err));
            } finally {
              setIsSaving(false);
            }
          }}
        >
          {isSaving ? "Saving..." : "Save All Settings"}
        </button>
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Display Name" />
        <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="Family Name" />
        <div className="card inset">
          <div className="row between wrap">
            <h3>Characters</h3>
            <button
              onClick={() =>
                setCharacters((prev) => [...prev, { name: "", classTag: "", gearScore: 700 }])
              }
            >
              Add Character
            </button>
          </div>
          {characters.length === 0 ? (
            <p className="muted">Add at least one character so RSVP can track who attends each event.</p>
          ) : (
            <div className="list compact">
              {characters.map((character, index) => (
                <div className="card inset" key={`character-row-${index}`}>
                  <input
                    value={character.name}
                    onChange={(e) =>
                      setCharacters((prev) =>
                        prev.map((candidate, candidateIndex) =>
                          candidateIndex === index ? { ...candidate, name: e.target.value } : candidate
                        )
                      )
                    }
                    placeholder="Character Name"
                  />
                  <input
                    value={character.classTag}
                    onChange={(e) =>
                      setCharacters((prev) =>
                        prev.map((candidate, candidateIndex) =>
                          candidateIndex === index ? { ...candidate, classTag: e.target.value } : candidate
                        )
                      )
                    }
                    placeholder="Class"
                  />
                  <input
                    type="number"
                    value={character.gearScore}
                    onChange={(e) =>
                      setCharacters((prev) =>
                        prev.map((candidate, candidateIndex) =>
                          candidateIndex === index
                            ? { ...candidate, gearScore: Number(e.target.value) || 0 }
                            : candidate
                        )
                      )
                    }
                    placeholder="Gear Score"
                  />
                  <input
                    value={character.garmothUrl ?? ""}
                    onChange={(e) =>
                      setCharacters((prev) =>
                        prev.map((candidate, candidateIndex) =>
                          candidateIndex === index ? { ...candidate, garmothUrl: e.target.value } : candidate
                        )
                      )
                    }
                    placeholder="Garmoth URL"
                  />
                  <button onClick={() => setCharacters((prev) => prev.filter((_, candidateIndex) => candidateIndex !== index))}>
                    Delete Character
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        {profileMessage && <p className="muted">{profileMessage}</p>}
        {guildIdMatch && (
          <button
            onClick={async () => {
              await apiFetch(`/guilds/${guildIdMatch}/leave`, { method: "POST" });
              navigate("/guilds/discover");
            }}
          >
            Leave Guild
          </button>
        )}
        <button onClick={() => signOut(auth)}>Sign Out</button>
      </div>
    </div>
  );
}

export default App;
