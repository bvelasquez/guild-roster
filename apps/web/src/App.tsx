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
  eventType?: "node_war" | "siege_war" | "custom";
  timezone?: string;
  prepAtUtc: string;
  startAtUtc: string;
  endAtUtc?: string;
  durationMinutes?: number;
  meetupServer?: string;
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

type GuildRole = "master" | "officer" | "member";

type MyMembershipPayload = {
  data: {
    guildId: string;
    role: GuildRole;
  };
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

const BDO_CLASS_OPTIONS = [
  "Archer",
  "Berserker",
  "Corsair",
  "Dark Knight",
  "Deadeye",
  "Dosa",
  "Drakania",
  "Guardian",
  "Hashashin",
  "Kunoichi",
  "Lahn",
  "Maegu",
  "Maehwa",
  "Musa",
  "Mystic",
  "Ninja",
  "Nova",
  "Ranger",
  "Sage",
  "Scholar",
  "Seraph",
  "Shai",
  "Sorceress",
  "Striker",
  "Tamer",
  "Valkyrie",
  "Warrior",
  "Witch",
  "Wizard",
  "Woosa",
  "Wukong"
] as const;

const BDO_PRIMARY_SERVERS = [
  "Balenos 1",
  "Serendia 1",
  "Calpheon 1",
  "Mediah 1",
  "Valencia 1"
] as const;

const BDO_ADHOC_SERVERS = [
  ...BDO_PRIMARY_SERVERS,
  "Balenos 2",
  "Serendia 2",
  "Calpheon 2",
  "Mediah 2",
  "Valencia 2",
  "Balenos 3",
  "Serendia 3",
  "Calpheon 3",
  "Mediah 3",
  "Valencia 3"
] as const;

function formatRecurringDays(days?: number[]) {
  if (!Array.isArray(days) || days.length === 0) return "Not set";
  const dayLabels = days
    .slice()
    .sort((a, b) => a - b)
    .map((dayValue) => WEEKDAY_OPTIONS.find((option) => option.value === dayValue)?.label ?? String(dayValue));
  return dayLabels.join(", ");
}

function toDateInputValue(isoUtc: string, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(isoUtc));
}

function toTimeInputValue(isoUtc: string, timezone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(isoUtc));
}

function normalizeLocalTimeValue(value: string) {
  const matched = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!matched) return "00:00";
  const parsedHour = Number(matched[1]);
  const parsedMinute = Number(matched[2]);
  const hour = Number.isFinite(parsedHour) ? Math.min(Math.max(parsedHour, 0), 23) : 0;
  const minute = Number.isFinite(parsedMinute) ? Math.min(Math.max(parsedMinute, 0), 59) : 0;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function TimeSelectInput({
  value,
  onChange,
  ariaLabel
}: {
  value: string;
  onChange: (nextValue: string) => void;
  ariaLabel: string;
}) {
  const normalizedValue = normalizeLocalTimeValue(value);
  const [hour, minute] = normalizedValue.split(":");
  const hourOptions = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
  const minuteOptions = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));
  return (
    <div className="time-select-input" role="group" aria-label={ariaLabel}>
      <select
        value={hour}
        onChange={(event) => onChange(`${event.target.value}:${minute}`)}
        aria-label={`${ariaLabel} hour`}
      >
        {hourOptions.map((hourOption) => (
          <option key={hourOption} value={hourOption}>
            {hourOption}
          </option>
        ))}
      </select>
      <span className="time-select-separator" aria-hidden="true">
        :
      </span>
      <select
        value={minute}
        onChange={(event) => onChange(`${hour}:${event.target.value}`)}
        aria-label={`${ariaLabel} minute`}
      >
        {minuteOptions.map((minuteOption) => (
          <option key={minuteOption} value={minuteOption}>
            {minuteOption}
          </option>
        ))}
      </select>
    </div>
  );
}

function confirmDestructiveAction(message: string, detail?: string) {
  const detailLine = detail ? `\n\n${detail}` : "";
  return window.confirm(`${message}\n\nThis action cannot be undone.${detailLine}`);
}

function LoadingSpinner({ label }: { label: string }) {
  return (
    <div className="page-shell loading-shell" role="status" aria-live="polite" aria-label={label}>
      <div className="spinner" />
      <p className="muted">{label}</p>
    </div>
  );
}

function useGuildRole(guildId: string) {
  const [guildRoleByGuildId, setGuildRoleByGuildId] = useState<Record<string, GuildRole | null>>({});
  const [resolvedByGuildId, setResolvedByGuildId] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!guildId) return;
    let active = true;
    apiFetch<MyMembershipPayload>(`/guilds/${guildId}/my-membership`)
      .then((result) => {
        if (!active) return;
        setGuildRoleByGuildId((prev) => ({ ...prev, [guildId]: result.data.role }));
        setResolvedByGuildId((prev) => ({ ...prev, [guildId]: true }));
      })
      .catch(() => {
        if (!active) return;
        setGuildRoleByGuildId((prev) => ({ ...prev, [guildId]: null }));
        setResolvedByGuildId((prev) => ({ ...prev, [guildId]: true }));
      });
    return () => {
      active = false;
    };
  }, [guildId]);

  return {
    guildRole: guildId ? (guildRoleByGuildId[guildId] ?? null) : null,
    isRoleLoading: guildId ? resolvedByGuildId[guildId] !== true : false
  };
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
      <Route path="/login" element={<SignInPage user={user} />} />
      <Route path="/signup" element={<SignUpPage user={user} />} />
      <Route path="/guilds/discover" element={<DiscoverPage session={session} user={user} />} />
      <Route
        path="/guilds/create"
        element={
          user ? (
            (session?.guildIds?.length ?? 0) > 0 ? (
              <Navigate to={`/guilds/${session?.guildIds?.[0] ?? ""}/calendar`} replace />
            ) : (
              <CreateGuildPage
                session={session}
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
            )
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
        <Route
          path="/guilds/:guildId/roster/:userId"
          element={<RosterMemberDetailPage currentUserId={session?.userId ?? ""} />}
        />
        <Route path="/guilds/:guildId/approvals" element={<ApprovalsPage />} />
        <Route path="/guilds/:guildId/schedules" element={<SchedulesPage />} />
        <Route
          path="/settings/profile"
          element={
            <ProfilePage
              session={session}
              onLeaveGuild={(guildId) => {
                setSession((prev) => {
                  if (!prev) return prev;
                  return {
                    ...prev,
                    guildIds: prev.guildIds.filter((existingGuildId) => existingGuildId !== guildId)
                  };
                });
                void refreshSession();
              }}
            />
          }
        />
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
  const navigate = useNavigate();
  const guildId = session?.guildIds?.[0];
  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    navigate("/", { replace: true });
  }, [navigate]);
  return (
    <div className="page-shell landing-shell">
      <header className="public-nav">
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <div className="row wrap">
          <Link to="/guilds/discover">Find Your Guild</Link>
          <Link to={user ? (guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover") : "/login"}>
            {user ? "Dashboard" : "Sign In"}
          </Link>
          {user && <button onClick={() => void handleSignOut()}>Sign Out</button>}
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
          <Link
            className="button-link primary landing-primary-cta"
            to={user ? (guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover") : "/signup"}
          >
            {user ? "Go to Dashboard" : "Sign Up to Get Started"}
          </Link>
          <Link className="button-link" to="/guilds/discover">
            Find Your Guild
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

function SignInPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    if (!email.trim() || !password) {
      setError("Enter email and password to sign in.");
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(`Sign in failed: ${String(err)}`);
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
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <div className="row wrap">
          <Link to="/guilds/discover">Find Your Guild</Link>
        </div>
      </header>
      <div className="card login-card">
        <h1>Sign In</h1>
        <p className="muted">Existing users sign in and go directly to dashboard.</p>
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
        <button onClick={doEmailSignIn}>Sign In</button>
        <button className="save-button-primary" onClick={doDiscordSignIn}>
          Continue with Discord
        </button>
        <p className="muted tiny">
          Need an account? <Link to="/signup">Sign Up</Link>
        </p>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function SignUpPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [familyName, setFamilyName] = useState("");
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

  const doEmailSignUp = async () => {
    setError("");
    if (!email.trim() || !password) {
      setError("Enter email and password to create an account.");
      return;
    }
    if (!familyName.trim()) {
      setError("Family name is required for sign up.");
      return;
    }
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await apiFetch("/users/me/profile", {
          method: "PUT",
          body: JSON.stringify({
            familyName: familyName.trim()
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

  const doDiscordSignUp = async () => {
    setError("");
    try {
      await signInWithPopup(auth, discordProvider);
      if (!familyName.trim()) {
        return;
      }
      try {
        await apiFetch("/users/me/profile", {
          method: "PUT",
          body: JSON.stringify({
            familyName: familyName.trim()
          })
        });
      } catch (err) {
        await signOut(auth);
        setError(`Discord sign up failed: ${String(err)}`);
      }
    } catch (err) {
      setError(`Discord sign up failed: ${String(err)}`);
    }
  };

  return (
    <div className="page-shell login-shell">
      <header className="public-nav">
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <div className="row wrap">
          <Link to="/guilds/discover">Find Your Guild</Link>
          <Link to="/login">Sign In</Link>
        </div>
      </header>
      <div className="card login-card">
        <h1>Sign Up</h1>
        <p className="muted">Create your account first, then find your guild and apply.</p>
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" />
        <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="Family Name (required for email sign up)" />
        <button onClick={doEmailSignUp}>Create Account</button>
        <button className="save-button-primary" onClick={doDiscordSignUp}>
          Sign Up with Discord
        </button>
        <p className="muted tiny">
          Already have an account? <Link to="/login">Sign In</Link>
        </p>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function Shell({ user, session }: { user: User; session: SessionPayload["data"] | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const guildIdFromPath = useMemo(() => {
    const match = location.pathname.match(/^\/guilds\/([^/]+)/);
    return match?.[1] ?? "";
  }, [location.pathname]);
  const guildId = useMemo(
    () => guildIdFromPath || session?.guildIds?.[0] || "",
    [guildIdFromPath, session?.guildIds]
  );
  const sessionGuildIds = useMemo(() => session?.guildIds ?? [], [session?.guildIds]);
  const { guildRole } = useGuildRole(guildId);
  const canManageGuild = guildRole === "master" || guildRole === "officer";
  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    navigate("/", { replace: true });
  }, [navigate]);
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!guildIdFromPath) return;
    if (sessionGuildIds.includes(guildIdFromPath)) return;
    const fallbackGuildId = sessionGuildIds[0];
    if (fallbackGuildId) {
      navigate(`/guilds/${fallbackGuildId}/calendar`, { replace: true });
      return;
    }
    navigate("/guilds/discover", { replace: true });
  }, [guildIdFromPath, navigate, sessionGuildIds]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <span className="badge">{Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
        <span>{user.email}</span>
        <button
          className="mobile-menu-toggle"
          aria-label="Toggle navigation menu"
          aria-expanded={isMobileMenuOpen}
          onClick={() => setIsMobileMenuOpen((prev) => !prev)}
        >
          {isMobileMenuOpen ? "Close" : "Menu"}
        </button>
        <button onClick={() => void handleSignOut()}>Sign Out</button>
      </header>
      <nav className={`mobile-menu-panel${isMobileMenuOpen ? " open" : ""}`}>
        <Link to={guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover"}>Calendar</Link>
        <Link to={guildId ? `/guilds/${guildId}/roster` : "/guilds/discover"}>Roster</Link>
        {canManageGuild && <Link to={guildId ? `/guilds/${guildId}/approvals` : "/guilds/discover"}>Approvals</Link>}
        {canManageGuild && <Link to={guildId ? `/guilds/${guildId}/schedules` : "/guilds/discover"}>Schedules</Link>}
        <Link to="/settings/profile">Settings</Link>
        <Link to="/guilds/discover">Guild Directory</Link>
        <div className="menu-divider" aria-hidden="true" />
        <a
          className="nav-support-link"
          href="https://aitistra.com/external/nNO2h9rey63hMmBQyZFS/1407d05efdb342f3a575564fd6098a4e"
          target="_blank"
          rel="noreferrer"
        >
          Report bug / request feature
        </a>
      </nav>
      <div className="layout">
        <nav className="side-nav">
          <Link to={guildId ? `/guilds/${guildId}/calendar` : "/guilds/discover"}>Calendar</Link>
          <Link to={guildId ? `/guilds/${guildId}/roster` : "/guilds/discover"}>Roster</Link>
          {canManageGuild && <Link to={guildId ? `/guilds/${guildId}/approvals` : "/guilds/discover"}>Approvals</Link>}
          {canManageGuild && <Link to={guildId ? `/guilds/${guildId}/schedules` : "/guilds/discover"}>Schedules</Link>}
          <Link to="/settings/profile">Settings</Link>
          <Link to="/guilds/discover">Guild Directory</Link>
          <div className="menu-divider" aria-hidden="true" />
          <a
            className="nav-support-link"
            href="https://aitistra.com/external/nNO2h9rey63hMmBQyZFS/1407d05efdb342f3a575564fd6098a4e"
            target="_blank"
            rel="noreferrer"
          >
            Report bug / request feature
          </a>
        </nav>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function DiscoverPage({ session, user }: { session: SessionPayload["data"] | null; user: User | null }) {
  const navigate = useNavigate();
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

  const refreshMyApplications = useCallback(async () => {
    if (!user) return;
    const result = await apiFetch<{ data: GuildApplication[] }>("/users/me/applications");
    setMyApplications(result.data);
  }, [user]);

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
  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    navigate("/", { replace: true });
  }, [navigate]);

  return (
    <div className="page-shell discover-page">
      <header className="public-nav">
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <div className="row">
          {!user && <Link to="/login">Sign In</Link>}
          {session?.guildIds?.[0] && <Link to={`/guilds/${session.guildIds[0]}/calendar`}>Dashboard</Link>}
          {user && <button onClick={() => void handleSignOut()}>Sign Out</button>}
        </div>
      </header>
      <h2>Guild Directory</h2>
      <div className="row discover-search-row">
        <input placeholder="Search guilds" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Link to={user ? "/guilds/create" : "/signup"} className="button-link primary">
          {user ? "Create Guild" : "Sign Up"}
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
            const isRejected = myApplication?.status === "rejected";
            return (
              <article key={guild.id} className="card">
                <h3>{guild.name}</h3>
                <p>{guild.description || "No description yet."}</p>
                {myApplication && (
                  <p className="muted">Your application status: {applicationStatusLabel(myApplication.status)}</p>
                )}
                {!isInGuild && (
                  <div className="row discover-actions-row">
                    {hasPendingApplication ? (
                      <>
                        <button disabled>Application Pending</button>
                        <button
                          onClick={async () => {
                            if (!user || !myApplication?.id) return;
                            if (
                              !confirmDestructiveAction(
                                `Cancel your application to ${guild.name}?`,
                                "You will need to reapply if you change your mind."
                              )
                            ) {
                              return;
                            }
                            try {
                              await apiFetch(`/guilds/${guild.id}/applications/${myApplication.id}/withdraw`, {
                                method: "POST"
                              });
                              await refreshMyApplications();
                              setActionMessage(`Cancelled application for ${guild.name}.`);
                            } catch (err) {
                              setActionMessage(String(err));
                            }
                          }}
                        >
                          Cancel Application
                        </button>
                      </>
                    ) : isRejected ? (
                      <button disabled>Application Rejected</button>
                    ) : (
                      <>
                        <button
                          onClick={async () => {
                            if (!user) {
                              navigate("/signup");
                              return;
                            }
                            try {
                              await apiFetch(`/guilds/${guild.id}/apply`, { method: "POST" });
                              await refreshMyApplications();
                              setActionMessage(`Applied to ${guild.name}.`);
                            } catch (err) {
                              setActionMessage(String(err));
                            }
                          }}
                        >
                          Apply
                        </button>
                        <button
                          onClick={async () => {
                            if (!user) {
                              navigate("/signup");
                              return;
                            }
                            try {
                              await apiFetch(`/guilds/${guild.id}/join`, { method: "POST" });
                              await refreshMyApplications();
                              setActionMessage(`Join request sent to ${guild.name}.`);
                            } catch (err) {
                              setActionMessage(String(err));
                            }
                          }}
                        >
                          Join with Invite Convenience
                        </button>
                      </>
                    )}
                  </div>
                )}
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

function CreateGuildPage({
  session,
  onGuildCreated
}: {
  session: SessionPayload["data"] | null;
  onGuildCreated: (guildId: string) => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [discordUrl, setDiscordUrl] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const existingGuildId = session?.guildIds?.[0] ?? "";
  const isBlockedFromCreating = Boolean(existingGuildId);

  const submit = async () => {
    if (isBlockedFromCreating) {
      navigate(`/guilds/${existingGuildId}/calendar`, { replace: true });
      return;
    }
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
      } else if (message.includes("ALREADY_IN_GUILD")) {
        setError("You already belong to a guild. Leave your current guild before creating a new one.");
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
    <div className="page-shell create-guild-shell">
      <header className="public-nav">
        <Link className="app-brand app-brand-link" to="/">
          Guild Manager
        </Link>
        <div className="row wrap">
          <Link to="/guilds/discover">Guild Directory</Link>
          {existingGuildId && <Link to={`/guilds/${existingGuildId}/calendar`}>Dashboard</Link>}
        </div>
      </header>

      <article className="card create-guild-hero">
        <span className="eyebrow">Create Your Guild</span>
        <h2>Set up your guild workspace in one step.</h2>
        <p className="muted">
          Create scheduling, approvals, and roster management for your members. You can edit details later from settings.
        </p>
      </article>

      {isBlockedFromCreating ? (
        <article className="card">
          <h3>You already belong to a guild.</h3>
          <p className="muted">
            Leave your current guild first before creating a new guild. Guild masters must transfer or leave membership first.
          </p>
          <div className="row wrap">
            <Link className="button-link" to={`/guilds/${existingGuildId}/calendar`}>
              Back to Dashboard
            </Link>
            <Link className="button-link primary" to="/settings/profile">
              Open Settings
            </Link>
          </div>
        </article>
      ) : (
        <div className="card create-guild-form-card">
          <div className="create-guild-form-grid">
            <label>
              Guild Name
              <input placeholder="e.g. Night Ravens" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Description
              <textarea
                placeholder="What your guild focuses on and who should apply."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              Discord URL (optional)
              <input
                placeholder="https://discord.gg/yourguild"
                value={discordUrl}
                onChange={(e) => setDiscordUrl(e.target.value)}
              />
            </label>
          </div>
          <div className="row wrap">
            <button disabled={submitting || !name.trim()} onClick={submit}>
              {submitting ? "Creating..." : "Create and Continue"}
            </button>
            <Link className="button-link" to="/guilds/discover">
              Cancel
            </Link>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </div>
  );
}

function CalendarPage() {
  const { guildId = "" } = useParams();
  const [events, setEvents] = useState<WarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"calendar" | "list">(() => {
    if (typeof window === "undefined") return "calendar";
    return window.localStorage.getItem("guildmanager:calendar-view-mode") === "list" ? "list" : "calendar";
  });
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedMobileDayKey, setSelectedMobileDayKey] = useState("");
  const [myProfileCharacters, setMyProfileCharacters] = useState<CharacterProfile[]>([]);
  const [myAttendanceByEventId, setMyAttendanceByEventId] = useState<Record<string, AttendanceItem | null>>({});
  const [selectedCharacterByEventId, setSelectedCharacterByEventId] = useState<Record<string, string>>({});
  const [listRsvpMessageByEventId, setListRsvpMessageByEventId] = useState<Record<string, string>>({});
  const [savingRsvpEventId, setSavingRsvpEventId] = useState<string | null>(null);

  const toLocalIsoDay = useCallback((date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }, []);
  const todayKey = useMemo(() => toLocalIsoDay(new Date()), [toLocalIsoDay]);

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

  useEffect(() => {
    window.localStorage.setItem("guildmanager:calendar-view-mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    let active = true;
    if (events.length === 0) {
      setMyAttendanceByEventId({});
      setListRsvpMessageByEventId({});
      return () => {
        active = false;
      };
    }

    void (async () => {
      const profileResult = await apiFetch<{ data: UserProfile }>("/users/me/profile");
      if (!active) return;
      const characters = profileResult.data.characters ?? [];
      setMyProfileCharacters(characters);

      const attendancePairs = await Promise.all(
        events.map((event) =>
          apiFetch<{ data: AttendanceItem | null }>(`/guilds/${guildId}/events/${event.id}/attendance/me`)
            .then((result) => [event.id, result.data] as const)
            .catch(() => [event.id, null] as const)
        )
      );
      if (!active) return;

      const attendanceById = Object.fromEntries(attendancePairs);
      setMyAttendanceByEventId(attendanceById);
      setSelectedCharacterByEventId((prev) => {
        const next = { ...prev };
        events.forEach((event) => {
          if (!next[event.id]) {
            next[event.id] = attendanceById[event.id]?.characterName ?? characters[0]?.name ?? "";
          }
        });
        return next;
      });
    })();

    return () => {
      active = false;
    };
  }, [events, guildId]);

  const eventsByDay = useMemo(() => {
    return events.reduce<Record<string, WarEventItem[]>>((acc, event) => {
      const key = toLocalIsoDay(new Date(event.startAtUtc));
      if (!acc[key]) acc[key] = [];
      acc[key].push(event);
      return acc;
    }, {});
  }, [events, toLocalIsoDay]);
  const listEventGroups = useMemo(() => {
    const grouped = new Map<string, { date: Date; events: WarEventItem[] }>();
    events.forEach((event) => {
      const startDate = new Date(event.startAtUtc);
      const key = toLocalIsoDay(startDate);
      const existing = grouped.get(key);
      if (existing) {
        existing.events.push(event);
        return;
      }
      grouped.set(key, { date: startDate, events: [event] });
    });
    return Array.from(grouped.entries()).map(([key, value]) => ({
      key,
      date: value.date,
      events: value.events
    }));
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

  const selectedMobileCell = useMemo(() => {
    const selected = calendarCells.find((cell) => cell.key === selectedMobileDayKey && cell.inCurrentMonth);
    if (selected) return selected;
    return calendarCells.find((cell) => cell.inCurrentMonth) ?? null;
  }, [calendarCells, selectedMobileDayKey]);

  const setListAttendance = useCallback(
    async (eventId: string, status: "attending" | "tentative" | "not_attending") => {
      const selectedCharacterName = selectedCharacterByEventId[eventId] ?? "";
      if (status !== "not_attending" && !selectedCharacterName.trim()) {
        setListRsvpMessageByEventId((prev) => ({
          ...prev,
          [eventId]: "Select a character before saving RSVP."
        }));
        return;
      }

      setSavingRsvpEventId(eventId);
      setListRsvpMessageByEventId((prev) => ({ ...prev, [eventId]: "" }));
      try {
        await apiFetch(`/guilds/${guildId}/events/${eventId}/attendance`, {
          method: "POST",
          body: JSON.stringify({
            status,
            ...(status !== "not_attending" ? { characterName: selectedCharacterName } : {})
          })
        });
        const refreshed = await apiFetch<{ data: AttendanceItem | null }>(
          `/guilds/${guildId}/events/${eventId}/attendance/me`
        );
        setMyAttendanceByEventId((prev) => ({ ...prev, [eventId]: refreshed.data }));
        try {
          const eventsRefreshed = await apiFetch<{ data: WarEventItem[] }>(`/guilds/${guildId}/events`);
          setEvents(eventsRefreshed.data);
        } catch {
          // Keep local RSVP state even if event summary refresh fails.
        }
        setListRsvpMessageByEventId((prev) => ({
          ...prev,
          [eventId]: `Saved RSVP: ${status.replace("_", " ")}.`
        }));
      } catch (err) {
        setListRsvpMessageByEventId((prev) => ({ ...prev, [eventId]: String(err) }));
      } finally {
        setSavingRsvpEventId(null);
      }
    },
    [guildId, selectedCharacterByEventId]
  );

  if (loading) {
    return <LoadingSpinner label="Loading calendar..." />;
  }

  return (
    <div className="page-shell roster-page">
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
            <div className="row month-toolbar-actions">
              <button
                className="month-nav-button"
                onClick={() => {
                  const now = new Date();
                  setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedMobileDayKey(todayKey);
                }}
              >
                Today
              </button>
              <button
                className="month-nav-button"
                onClick={() => setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
              >
                Next
              </button>
            </div>
          </div>
          <div className="calendar-desktop">
            <div className="calendar-month-scroll">
              <div className="calendar-month-grid">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
                  <div key={label} className="calendar-header">
                    {label}
                  </div>
                ))}
                {calendarCells.map((cell) => (
                  <article
                    key={cell.key}
                    className={`calendar-cell${cell.inCurrentMonth ? "" : " calendar-cell-outside"}${
                      cell.key === todayKey ? " calendar-cell-today" : ""
                    }`}
                  >
                    <div className="calendar-day-number">{cell.date.getDate()}</div>
                    <div className="calendar-cell-events">
                      {cell.events.length > 0 ? (
                        cell.events.slice(0, 2).map((event) => (
                          <Link
                            key={event.id}
                            className="calendar-event-link"
                            to={`/guilds/${guildId}/events/${event.id}`}
                            aria-label={`Open event details for ${event.title}`}
                          >
                            <span className="calendar-event-title">{event.title}</span>
                            <span className="calendar-attendance-summary">
                              <span className="calendar-attendance-item attending">
                                Attending: {event.attendanceSummary?.attending ?? 0}
                              </span>
                              <span className="calendar-attendance-item tentative">
                                Tentative: {event.attendanceSummary?.tentative ?? 0}
                              </span>
                              <span className="calendar-attendance-item not_attending">
                                Not Attending: {event.attendanceSummary?.notAttending ?? 0}
                              </span>
                            </span>
                            {event.status === "cancelled" && <span className="status cancelled">cancelled</span>}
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
            </div>
          </div>
          <div className="calendar-mobile">
            <div className="calendar-mobile-weekdays">
              {["S", "M", "T", "W", "T", "F", "S"].map((label, idx) => (
                <span key={`${label}-${idx}`}>{label}</span>
              ))}
            </div>
            <div className="calendar-mobile-grid">
              {calendarCells.map((cell) => (
                <button
                  key={`mobile-${cell.key}`}
                  className={`calendar-mobile-day${cell.inCurrentMonth ? "" : " outside"}${
                    selectedMobileCell?.key === cell.key ? " selected" : ""
                  }${cell.key === todayKey ? " today" : ""}`}
                  onClick={() => setSelectedMobileDayKey(cell.key)}
                >
                  <span className="calendar-mobile-day-number">{cell.date.getDate()}</span>
                  {cell.events.length > 0 && <span className="calendar-mobile-day-count">{cell.events.length}</span>}
                </button>
              ))}
            </div>
            {selectedMobileCell && (
              <article className="card">
                <h3>
                  {selectedMobileCell.date.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric"
                  })}
                </h3>
                {selectedMobileCell.events.length > 0 ? (
                  <div className="list compact">
                    {selectedMobileCell.events.map((event) => (
                      <Link
                        key={`mobile-event-${event.id}`}
                        className="calendar-event-link"
                        to={`/guilds/${guildId}/events/${event.id}`}
                        aria-label={`Open event details for ${event.title}`}
                      >
                        <span className="calendar-event-title">{event.title}</span>
                        <span className="muted tiny">
                          {new Date(event.startAtUtc).toLocaleTimeString(undefined, {
                            hour: "numeric",
                            minute: "2-digit"
                          })}
                        </span>
                        <span className="calendar-attendance-summary">
                          <span className="calendar-attendance-item attending">
                            Attending: {event.attendanceSummary?.attending ?? 0}
                          </span>
                          <span className="calendar-attendance-item tentative">
                            Tentative: {event.attendanceSummary?.tentative ?? 0}
                          </span>
                          <span className="calendar-attendance-item not_attending">
                            Not Attending: {event.attendanceSummary?.notAttending ?? 0}
                          </span>
                        </span>
                        {event.status === "cancelled" && <span className="status cancelled">cancelled</span>}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No events for this day.</p>
                )}
              </article>
            )}
          </div>
        </>
      )}

      {events.length > 0 && viewMode === "list" && (
        <div className="list">
          {listEventGroups.map((group) => (
            <section key={group.key} className="list-day-group">
              <p className="muted">
                {group.date.toLocaleDateString(undefined, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric"
                })}
              </p>
              {group.events.map((event) => (
                <article className="card" key={event.id}>
                  <div className="row between">
                    <h3>{event.title}</h3>
                    {event.status === "cancelled" && <span className="status cancelled">cancelled</span>}
                  </div>
                  <p>
                    Prep:{" "}
                    {new Date(event.prepAtUtc).toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit"
                    })}{" "}
                    | Start:{" "}
                    {new Date(event.startAtUtc).toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit"
                    })}
                  </p>
                  <div className="calendar-attendance-summary">
                    <span className="calendar-attendance-item attending">
                      Attending: {event.attendanceSummary?.attending ?? 0}
                    </span>
                    <span className="calendar-attendance-item tentative">
                      Tentative: {event.attendanceSummary?.tentative ?? 0}
                    </span>
                    <span className="calendar-attendance-item not_attending">
                      Not Attending: {event.attendanceSummary?.notAttending ?? 0}
                    </span>
                  </div>
                  <div className="list-rsvp-panel">
                    <p className="muted tiny">
                      Your RSVP: <strong>{myAttendanceByEventId[event.id]?.status?.replace("_", " ") ?? "not set"}</strong>
                    </p>
                    {event.status === "scheduled" ? (
                      <>
                        <select
                          value={selectedCharacterByEventId[event.id] ?? ""}
                          onChange={(e) =>
                            setSelectedCharacterByEventId((prev) => ({
                              ...prev,
                              [event.id]: e.target.value
                            }))
                          }
                          aria-label={`RSVP character for ${event.title}`}
                        >
                          <option value="">Select character for this event</option>
                          {myProfileCharacters.map((character) => (
                            <option key={`${event.id}-${character.name}`} value={character.name}>
                              {character.name} ({character.classTag} | GS {character.gearScore})
                            </option>
                          ))}
                        </select>
                        <div className="row wrap list-rsvp-actions">
                          <button
                            className="rsvp-button attending"
                            disabled={savingRsvpEventId === event.id}
                            onClick={() => void setListAttendance(event.id, "attending")}
                          >
                            Attending
                          </button>
                          <button
                            className="rsvp-button tentative"
                            disabled={savingRsvpEventId === event.id}
                            onClick={() => void setListAttendance(event.id, "tentative")}
                          >
                            Tentative
                          </button>
                          <button
                            className="rsvp-button not_attending"
                            disabled={savingRsvpEventId === event.id}
                            onClick={() => void setListAttendance(event.id, "not_attending")}
                          >
                            Not Attending
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="muted tiny">RSVP is closed because this event is not in scheduled state.</p>
                    )}
                    {listRsvpMessageByEventId[event.id] && <p className="muted tiny">{listRsvpMessageByEventId[event.id]}</p>}
                  </div>
                  {event.description && <p className="muted">{event.description}</p>}
                  {event.status !== "scheduled" && (
                    <p className="muted">{event.cancellationReason || "Cancelled by leadership."}</p>
                  )}
                  <Link to={`/guilds/${guildId}/events/${event.id}`}>Open Event</Link>
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function EventDetailPage() {
  const { guildId = "", eventId = "" } = useParams();
  const { guildRole, isRoleLoading } = useGuildRole(guildId);
  const canManageEvents = guildRole === "master" || guildRole === "officer";
  const isGuildMaster = guildRole === "master";
  const [event, setEvent] = useState<WarEventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState("");
  const [myAttendance, setMyAttendance] = useState<AttendanceItem | null>(null);
  const [leaderAttendance, setLeaderAttendance] = useState<AttendanceItem[]>([]);
  const [myProfileCharacters, setMyProfileCharacters] = useState<CharacterProfile[]>([]);
  const [selectedCharacterName, setSelectedCharacterName] = useState("");
  const [eventDateLocal, setEventDateLocal] = useState("");
  const [prepTimeLocal, setPrepTimeLocal] = useState("");
  const [startTimeLocal, setStartTimeLocal] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [meetupServer, setMeetupServer] = useState("");
  const [savingEventConfig, setSavingEventConfig] = useState(false);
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
  const eventTimezone = event?.timezone || "America/Los_Angeles";
  const meetupServerOptions = useMemo(
    () => (event?.eventType === "custom" ? BDO_ADHOC_SERVERS : BDO_PRIMARY_SERVERS),
    [event?.eventType]
  );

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

    if (isRoleLoading || !isGuildMaster) {
      setLeaderAttendance([]);
      return;
    }

    try {
      const membershipResult = await apiFetch<MyMembershipPayload>(`/guilds/${guildId}/my-membership`);
      if (membershipResult.data.role !== "master") {
        setLeaderAttendance([]);
        return;
      }
      const leadershipResult = await apiFetch<{ data: AttendanceItem[] }>(
        `/guilds/${guildId}/events/${eventId}/attendance`
      );
      setLeaderAttendance(leadershipResult.data);
    } catch {
      // Leadership attendance can be unauthorized during role transitions; keep UI usable.
      setLeaderAttendance([]);
    }
  }, [eventId, guildId, isGuildMaster, isRoleLoading]);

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

  useEffect(() => {
    if (!event) return;
    setEventDateLocal(toDateInputValue(event.startAtUtc, eventTimezone));
    setPrepTimeLocal(toTimeInputValue(event.prepAtUtc, eventTimezone));
    setStartTimeLocal(toTimeInputValue(event.startAtUtc, eventTimezone));
    const inferredDuration = event.durationMinutes
      ? event.durationMinutes
      : event.endAtUtc
        ? Math.max(
            1,
            Math.round((new Date(event.endAtUtc).getTime() - new Date(event.startAtUtc).getTime()) / 60000)
          )
        : 60;
    setDurationMinutes(String(inferredDuration));
    setMeetupServer(event.meetupServer || "");
  }, [event, eventTimezone]);

  const setAttendance = async (status: "attending" | "tentative" | "not_attending") => {
    if (status !== "not_attending" && !selectedCharacterName.trim()) {
      setStatusMessage("Select a character before saving RSVP.");
      return;
    }
    try {
      await apiFetch(`/guilds/${guildId}/events/${eventId}/attendance`, {
        method: "POST",
        body: JSON.stringify({
          status,
          ...(status !== "not_attending" ? { characterName: selectedCharacterName } : {})
        })
      });
      await loadData();
      setStatusMessage(`Saved RSVP: ${status.replace("_", " ")}.`);
    } catch (err) {
      const message = String(err);
      if (message.includes("403") || message.toLowerCase().includes("not a guild member")) {
        setStatusMessage("You no longer have access to this guild event. Returning to your available guild.");
        return;
      }
      setStatusMessage(message);
    }
  };

  const saveEventConfiguration = async () => {
    if (!eventDateLocal || !prepTimeLocal || !startTimeLocal) {
      setStatusMessage("Date, prep time, and start time are required.");
      return;
    }
    const parsedDuration = Number(durationMinutes);
    if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
      setStatusMessage("Duration must be a positive number of minutes.");
      return;
    }

    try {
      setSavingEventConfig(true);
      setStatusMessage("");
      await apiFetch(`/guilds/${guildId}/events/${eventId}`, {
        method: "PUT",
        body: JSON.stringify({
          dateIso: eventDateLocal,
          prepTimeLocal,
          startTimeLocal,
          durationMinutes: parsedDuration,
          meetupServer: meetupServer || undefined
        })
      });
      await loadData();
      setStatusMessage("Event date/time and meetup server updated.");
    } catch (err) {
      setStatusMessage(String(err));
    } finally {
      setSavingEventConfig(false);
    }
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
        <div className="event-detail-meta">
          <p className="event-detail-date">
            <span className="event-meta-label">Date</span>
            <span>{localEventDateLabel}</span>
          </p>
          <p className="event-time-line prep">
            <span className="event-meta-label">Prep</span>
            <strong>{new Date(event.prepAtUtc).toLocaleString()}</strong>
          </p>
          <p className="event-time-line start">
            <span className="event-meta-label">Start</span>
            <strong>{new Date(event.startAtUtc).toLocaleString()}</strong>
          </p>
          <p className="event-time-line">
            <span className="event-meta-label">Duration</span>
            <strong>{event.durationMinutes ?? durationMinutes} minutes</strong>
          </p>
          <p className="event-time-line">
            <span className="event-meta-label">Meetup Server</span>
            <strong>{event.meetupServer || "Not set"}</strong>
          </p>
        </div>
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
          {canManageEvents && event.status === "scheduled" && (
            <button
              onClick={async () => {
                if (
                  !confirmDestructiveAction(
                    `Cancel "${event.title}"?`,
                    "All RSVP rows for this event will be removed."
                  )
                ) {
                  return;
                }
                await apiFetch(`/guilds/${guildId}/events/${eventId}/cancel`, {
                  method: "POST",
                  body: JSON.stringify({ reason: "Leadership cancelled this event." })
                });
                await loadData();
              }}
            >
              Cancel Event
            </button>
          )}
          {isGuildMaster && event.status === "cancelled" && (
            <button
              onClick={async () => {
                await apiFetch(`/guilds/${guildId}/events/${eventId}/uncancel`, {
                  method: "POST"
                });
                await loadData();
              }}
            >
              Uncancel Event
            </button>
          )}
        </div>
      </article>

      {canManageEvents && (
        <article className="card">
          <h3>Event Timing and Meetup</h3>
          <p className="muted tiny">
            Configure this specific event instance. Use different times and meetup server per day when needed.
          </p>
          <p className="muted tiny">Timezone: {eventTimezone}</p>
          <div className="event-config-grid schedule-time-grid">
            <label>
              Event Date
              <input
                type="text"
                inputMode="numeric"
                placeholder="YYYY-MM-DD"
                value={eventDateLocal}
                onChange={(e) => setEventDateLocal(e.target.value)}
                aria-label="Event Date"
              />
            </label>
            <label>
              Prep Time
              <TimeSelectInput value={prepTimeLocal} onChange={setPrepTimeLocal} ariaLabel="Prep Time" />
            </label>
            <label>
              Start Time
              <TimeSelectInput value={startTimeLocal} onChange={setStartTimeLocal} ariaLabel="Start Time" />
            </label>
            <label>
              Duration (minutes)
              <input
                type="number"
                min={1}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </label>
            <label>
              Meetup Server (optional)
              <select value={meetupServer} onChange={(e) => setMeetupServer(e.target.value)}>
                <option value="">No meetup server selected</option>
                {meetupServerOptions.map((server) => (
                  <option key={server} value={server}>
                    {server}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button disabled={savingEventConfig} onClick={() => void saveEventConfiguration()}>
            {savingEventConfig ? "Saving..." : "Save Event Settings"}
          </button>
        </article>
      )}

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
              <button className="rsvp-button attending" onClick={() => setAttendance("attending")}>
                Attending
              </button>
              <button className="rsvp-button tentative" onClick={() => setAttendance("tentative")}>
                Tentative
              </button>
              <button className="rsvp-button not_attending" onClick={() => setAttendance("not_attending")}>
                Not Attending
              </button>
            </div>
          </>
        ) : (
          <p className="muted">RSVP is closed because this event is not in scheduled state.</p>
        )}
        {statusMessage && <p className="muted">{statusMessage}</p>}
      </article>

      {isGuildMaster && (
        <article className="card">
          <h3>Leadership Attendance View</h3>
          <div className="row wrap">
            <span className="badge">Total Attending: {leadershipCounts.attending}</span>
            <span className="badge">Not Attending: {leadershipCounts.notAttending}</span>
            <span className="badge">Tentative: {leadershipCounts.tentative}</span>
          </div>
          {leaderAttendance.length > 0 ? (
            <div className="list compact roster-column-table">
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
            <p className="muted">No attendance records yet.</p>
          )}
        </article>
      )}
    </div>
  );
}

function RosterPage({ currentUserId }: { currentUserId: string }) {
  const { guildId = "" } = useParams();
  const [loading, setLoading] = useState(true);
  const [memberProfiles, setMemberProfiles] = useState<GuildMemberProfile[]>([]);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [showRolePermissions, setShowRolePermissions] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem("guildmanager:show-role-permissions") !== "false";
  });
  const getProfileCharacters = useCallback((profile: GuildMemberProfile): CharacterProfile[] => {
    return Array.isArray(profile.characters) ? profile.characters : [];
  }, []);
  const getProfileClassTags = useCallback(
    (profile: GuildMemberProfile): string[] =>
      Array.from(new Set(getProfileCharacters(profile).map((character) => character.classTag?.trim()).filter(Boolean)))
        .map((classTag) => String(classTag))
        .sort((a, b) => a.localeCompare(b)),
    [getProfileCharacters]
  );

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
  const guildMasterProfiles = useMemo(
    () => memberProfiles.filter((profile) => profile.role === "master"),
    [memberProfiles]
  );
  const officerProfiles = useMemo(
    () => memberProfiles.filter((profile) => profile.role === "officer"),
    [memberProfiles]
  );
  const memberRoleProfiles = useMemo(
    () => memberProfiles.filter((profile) => profile.role === "member"),
    [memberProfiles]
  );
  const orderedProfiles = useMemo(
    () => [...guildMasterProfiles, ...officerProfiles, ...memberRoleProfiles],
    [guildMasterProfiles, memberRoleProfiles, officerProfiles]
  );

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

  useEffect(() => {
    window.localStorage.setItem("guildmanager:show-role-permissions", showRolePermissions ? "true" : "false");
  }, [showRolePermissions]);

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
  const kickMember = useCallback(
    async (targetUserId: string) => {
      try {
        if (
          !confirmDestructiveAction(
            "Kick this member from the guild?",
            "They will lose guild access and must apply again to rejoin."
          )
        ) {
          return;
        }
        setUpdatingUserId(targetUserId);
        setStatusMessage("");
        await apiFetch(`/guilds/${guildId}/members/${targetUserId}/kick`, {
          method: "POST"
        });
        await refreshMemberProfiles();
        setStatusMessage("Member was removed from the guild.");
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
      <div className="row between wrap">
        <h2>Roster</h2>
        {!showRolePermissions && (
          <button
            className="help-toggle-button"
            onClick={() => setShowRolePermissions(true)}
            aria-label="Show role permissions help"
          >
            ?
          </button>
        )}
      </div>
      {showRolePermissions && (
        <article className="card">
          <div className="row between wrap">
            <h3>Role Permissions</h3>
            <button
              className="card-close-button"
              onClick={() => setShowRolePermissions(false)}
              aria-label="Hide role permissions help"
            >
              Close
            </button>
          </div>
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
      )}
      {memberProfiles.length === 0 ? (
        <EmptyState
          title="No roster profiles available yet."
          detail="Members can configure family and character builds from Settings."
          actionLabel="Open Settings"
          actionTo="/settings/profile"
        />
      ) : (
        <div className="list">
          <article className="card">
            <h3>Guild Roster</h3>
            <div className="roster-table-wrap">
              <table className="roster-table">
                <colgroup>
                  <col className="roster-col-name" />
                  <col className="roster-col-role" />
                  <col className="roster-col-chars" />
                  <col className="roster-col-classes" />
                  <col className="roster-col-actions" />
                </colgroup>
                <thead>
                  <tr className="muted tiny">
                    <th>Name</th>
                    <th>Role</th>
                    <th>Chars</th>
                    <th>Classes</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedProfiles.map((profile) => {
                    const classTags = getProfileClassTags(profile);
                    const characterCount = getProfileCharacters(profile).length;
                    const classSummary = classTags.length > 0 ? classTags.join(", ") : "No class profiles";
                    return (
                      <tr key={profile.userId}>
                        <td>
                          <Link className="roster-name-link" to={`/guilds/${guildId}/roster/${profile.userId}`}>
                            <strong>{formatRosterIdentity(profile)}</strong>
                          </Link>
                        </td>
                        <td>
                          <span className="badge">{formatRoleLabel(profile.role)}</span>
                        </td>
                        <td className="muted tiny">{characterCount}</td>
                        <td className="muted tiny roster-class-summary">{classSummary}</td>
                        <td>
                          <div className="row roster-row-actions roster-row-actions-inline roster-actions-cell">
                            {isGuildMaster && profile.userId !== currentUserId && profile.role !== "master" && (
                              <>
                                {profile.role === "member" && (
                                  <>
                                    <button
                                      className="roster-inline-action roster-action-button"
                                      disabled={updatingUserId === profile.userId}
                                      onClick={() => void updateMemberRole(profile.userId, "officer")}
                                      aria-label="Promote to Officer"
                                      title="Promote to Officer"
                                    >
                                      +
                                    </button>
                                    <button
                                      className="roster-inline-action roster-action-button"
                                      disabled={updatingUserId === profile.userId}
                                      onClick={() => void kickMember(profile.userId)}
                                      aria-label="Kick member"
                                      title="Kick member"
                                    >
                                      x
                                    </button>
                                  </>
                                )}
                                {profile.role === "officer" && (
                                  <button
                                    className="roster-inline-action roster-action-button"
                                    disabled={updatingUserId === profile.userId}
                                    onClick={() => void updateMemberRole(profile.userId, "member")}
                                    aria-label="Demote to Member"
                                    title="Demote to Member"
                                  >
                                    -
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      )}
      {statusMessage && <p className="muted">{statusMessage}</p>}
    </div>
  );
}

function RosterMemberDetailPage({ currentUserId }: { currentUserId: string }) {
  const { guildId = "", userId = "" } = useParams();
  const [loading, setLoading] = useState(true);
  const [memberProfiles, setMemberProfiles] = useState<GuildMemberProfile[]>([]);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const refreshMemberProfiles = useCallback(async () => {
    const memberProfilesResult = await apiFetch<{ data: GuildMemberProfile[] }>(`/guilds/${guildId}/member-profiles`);
    setMemberProfiles(memberProfilesResult.data);
  }, [guildId]);
  const getProfileCharacters = useCallback((profile: GuildMemberProfile): CharacterProfile[] => {
    return Array.isArray(profile.characters) ? profile.characters : [];
  }, []);
  const getProfileClassTags = useCallback(
    (profile: GuildMemberProfile): string[] =>
      Array.from(new Set(getProfileCharacters(profile).map((character) => character.classTag?.trim()).filter(Boolean)))
        .map((classTag) => String(classTag))
        .sort((a, b) => a.localeCompare(b)),
    [getProfileCharacters]
  );
  const formatRoleLabel = useCallback((role: GuildMemberProfile["role"]) => {
    if (role === "master") return "Guild Master";
    if (role === "officer") return "Officer";
    return "Member";
  }, []);
  const formatRosterIdentity = useCallback((profile?: { familyName?: string; displayName?: string }) => {
    const familyName = profile?.familyName?.trim();
    const displayName = profile?.displayName?.trim();
    if (familyName) return familyName;
    return displayName || "Unconfigured profile";
  }, []);
  const currentUserRole = useMemo(() => {
    return memberProfiles.find((profile) => profile.userId === currentUserId)?.role;
  }, [currentUserId, memberProfiles]);
  const isGuildMaster = currentUserRole === "master";
  const targetProfile = useMemo(
    () => memberProfiles.find((profile) => profile.userId === userId) ?? null,
    [memberProfiles, userId]
  );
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
  const kickMember = useCallback(
    async (targetUserId: string) => {
      try {
        if (
          !confirmDestructiveAction(
            "Kick this member from the guild?",
            "They will lose guild access and must apply again to rejoin."
          )
        ) {
          return;
        }
        setUpdatingUserId(targetUserId);
        setStatusMessage("");
        await apiFetch(`/guilds/${guildId}/members/${targetUserId}/kick`, {
          method: "POST"
        });
        await refreshMemberProfiles();
        setStatusMessage("Member was removed from the guild.");
      } catch (err) {
        setStatusMessage(String(err));
      } finally {
        setUpdatingUserId(null);
      }
    },
    [guildId, refreshMemberProfiles]
  );

  useEffect(() => {
    let active = true;
    void refreshMemberProfiles().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshMemberProfiles]);

  if (loading) {
    return <LoadingSpinner label="Loading player details..." />;
  }

  if (!targetProfile) {
    return (
      <div className="page-shell">
        <EmptyState
          title="Player not found."
          detail="This roster member could not be located for your current guild."
          actionLabel="Back to Roster"
          actionTo={`/guilds/${guildId}/roster`}
        />
      </div>
    );
  }

  const characters = getProfileCharacters(targetProfile);
  const classTags = getProfileClassTags(targetProfile);

  return (
    <div className="page-shell">
      <div className="row between wrap">
        <h2>Player Details</h2>
        <Link className="button-link" to={`/guilds/${guildId}/roster`}>
          Back to Roster
        </Link>
      </div>
      <article className="card">
        <h3>{formatRosterIdentity(targetProfile)}</h3>
        <p className="muted tiny">{targetProfile.userId}</p>
        <div className="row wrap roster-summary-meta">
          <span className="badge">{formatRoleLabel(targetProfile.role)}</span>
          <span className="badge">Characters: {characters.length}</span>
        </div>
        {classTags.length > 0 ? (
          <div className="row wrap class-pill-group">
            {classTags.map((classTag) => (
              <span className="class-pill" key={`detail-${targetProfile.userId}-${classTag}`}>
                {classTag}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted tiny">No class profiles configured yet.</p>
        )}
        {isGuildMaster && targetProfile.userId !== currentUserId && targetProfile.role !== "master" && (
          <div className="row wrap roster-row-actions">
            {targetProfile.role === "member" && (
              <>
                <button
                  className="roster-inline-action"
                  disabled={updatingUserId === targetProfile.userId}
                  onClick={() => void updateMemberRole(targetProfile.userId, "officer")}
                >
                  Promote to Officer
                </button>
                <button
                  className="roster-inline-action"
                  disabled={updatingUserId === targetProfile.userId}
                  onClick={() => void kickMember(targetProfile.userId)}
                >
                  Kick Member
                </button>
              </>
            )}
            {targetProfile.role === "officer" && (
              <button
                className="roster-inline-action"
                disabled={updatingUserId === targetProfile.userId}
                onClick={() => void updateMemberRole(targetProfile.userId, "member")}
              >
                Change to Member
              </button>
            )}
          </div>
        )}
      </article>
      <article className="card">
        <h3>Characters</h3>
        {characters.length > 0 ? (
          <div className="list compact">
            {characters.map((character) => (
              <article key={`${targetProfile.userId}-${character.name}`} className="card inset">
                <div className="row between wrap">
                  <strong>{character.name}</strong>
                  <span className="badge">{character.classTag || "Class not set"}</span>
                </div>
                <p className="muted tiny">Gear Score: {character.gearScore}</p>
                {character.garmothUrl ? (
                  <a href={character.garmothUrl} target="_blank" rel="noreferrer">
                    Character Sheet
                  </a>
                ) : (
                  <p className="muted tiny">No character sheet URL provided.</p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="muted">No characters configured in Settings yet.</p>
        )}
      </article>
      {statusMessage && <p className="muted">{statusMessage}</p>}
    </div>
  );
}

function ApprovalsPage() {
  const { guildId = "" } = useParams();
  const { guildRole, isRoleLoading } = useGuildRole(guildId);
  const canManageApprovals = guildRole === "master" || guildRole === "officer";
  const [applications, setApplications] = useState<GuildApplication[]>([]);
  const refresh = useCallback(
    () =>
      apiFetch<{ data: GuildApplication[] }>(`/guilds/${guildId}/applications`).then((r) =>
        setApplications(r.data)
      ),
    [guildId]
  );
  useEffect(() => {
    if (!canManageApprovals) return;
    refresh();
  }, [canManageApprovals, refresh]);

  const pendingApplications = useMemo(
    () => applications.filter((app) => app.status === "pending"),
    [applications]
  );
  const pastApplications = useMemo(
    () => applications.filter((app) => app.status !== "pending"),
    [applications]
  );

  if (isRoleLoading) {
    return <LoadingSpinner label="Checking approvals access..." />;
  }

  if (!canManageApprovals) {
    return (
      <div className="page-shell">
        <EmptyState
          title="Approvals are restricted."
          detail="Only guild master and officers can review member applications."
          actionLabel="Back to Calendar"
          actionTo={`/guilds/${guildId}/calendar`}
        />
      </div>
    );
  }

  return (
    <div className="page-shell">
      <h2>Approvals</h2>
      <div className="list">
        <article className="card">
          <h3>Pending Approvals</h3>
          <p className="muted tiny">Prioritized queue for officer and guild master review.</p>
          <div className="list compact">
            {pendingApplications.map((app) => (
              <article className="card inset" key={app.id}>
                <p>
                  <strong>{app.familyName?.trim() || app.displayName?.trim() || "Unconfigured family name"}</strong>
                </p>
                <p className="muted tiny">{app.userId}</p>
                <p className="muted tiny">Status: {app.status?.replace("_", " ") || "unknown"}</p>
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
                      if (
                        !confirmDestructiveAction(
                          "Reject this membership application?",
                          "The player will need to submit a new application to be reconsidered."
                        )
                      ) {
                        return;
                      }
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
            {pendingApplications.length === 0 && (
              <p className="muted tiny">No pending applications right now.</p>
            )}
          </div>
        </article>

        <article className="card">
          <h3>Past Decisions</h3>
          <p className="muted tiny">Previously approved, rejected, or withdrawn applications.</p>
          <div className="list compact">
            {pastApplications.map((app) => (
              <article className="card inset" key={`past-${app.id}`}>
                <p>
                  <strong>{app.familyName?.trim() || app.displayName?.trim() || "Unconfigured family name"}</strong>
                </p>
                <p className="muted tiny">{app.userId}</p>
                <p className="muted tiny">Status: {app.status?.replace("_", " ") || "unknown"}</p>
                {app.updatedAtUtc && <p className="muted tiny">Updated: {new Date(app.updatedAtUtc).toLocaleString()}</p>}
                {Array.isArray(app.characters) && app.characters.length > 0 ? (
                  <p className="muted tiny">
                    Primary: {app.characters[0].name} ({app.characters[0].classTag || "Class not set"} | GS{" "}
                    {app.characters[0].gearScore})
                  </p>
                ) : (
                  <p className="muted tiny">No character profile configured yet.</p>
                )}
              </article>
            ))}
            {pastApplications.length === 0 && <p className="muted tiny">No past approvals yet.</p>}
          </div>
        </article>

        {applications.length === 0 && (
          <EmptyState
            title="No applications yet."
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
  const { guildRole } = useGuildRole(guildId);
  const canManageSchedules = guildRole === "master" || guildRole === "officer";
  const [name, setName] = useState("T1 Node War");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<"node_war" | "siege_war" | "custom">("node_war");
  const [scheduleType, setScheduleType] = useState<"recurring" | "one_off">("recurring");
  const [selectedDays, setSelectedDays] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [oneOffDate, setOneOffDate] = useState("");
  const [prepTimeLocal, setPrepTimeLocal] = useState("17:30");
  const [startTimeLocal, setStartTimeLocal] = useState("18:00");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(null);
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
    setEventType("node_war");
    setScheduleType("recurring");
    setSelectedDays([0, 1, 2, 3, 4, 5]);
    setOneOffDate("");
    setPrepTimeLocal("17:30");
    setStartTimeLocal("18:00");
    setDurationMinutes("60");
    setEditingScheduleId(null);
  };

  return (
    <div className="page-shell">
      <h2>Schedules</h2>
      {canManageSchedules ? (
        <div className="card">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Schedule Name" />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional event description (prep goals, strategy notes, attendance expectations)"
          />
          <select value={eventType} onChange={(e) => setEventType(e.target.value as "node_war" | "siege_war" | "custom")}>
            <option value="node_war">Node War</option>
            <option value="siege_war">Siege War</option>
            <option value="custom">Custom Event</option>
          </select>
          <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value as "recurring" | "one_off")}>
            <option value="recurring">Recurring</option>
            <option value="one_off">One Off</option>
          </select>
          <div className="event-config-grid">
            <label>
              Prep Time
              <TimeSelectInput value={prepTimeLocal} onChange={setPrepTimeLocal} ariaLabel="Prep Time" />
            </label>
            <label>
              Start Time
              <TimeSelectInput value={startTimeLocal} onChange={setStartTimeLocal} ariaLabel="Start Time" />
            </label>
            <label>
              Duration (minutes)
              <input
                type="number"
                min={1}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </label>
          </div>
          {scheduleType === "recurring" ? (
            <div className="weekday-picker" role="group" aria-label="Recurring days">
              {WEEKDAY_OPTIONS.map((dayOption) => (
                <label key={dayOption.value} className="weekday-option">
                  <input
                    type="checkbox"
                    checked={selectedDays.includes(dayOption.value)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedDays((current) => Array.from(new Set([...current, dayOption.value])));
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
                setStatusMessage("");
                const parsedDuration = Number(durationMinutes);
                if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
                  setStatusMessage("Duration must be a positive number of minutes.");
                  return;
                }
                setSaving(true);
                const payload = {
                  name,
                  description: description.trim() || undefined,
                  scheduleType,
                  eventType,
                  timezone: "America/Los_Angeles",
                  prepTimeLocal,
                  startTimeLocal,
                  durationMinutes: parsedDuration,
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
      ) : (
        <article className="card">
          <h3>Schedule management restricted</h3>
          <p className="muted">Only guild master and officers can create or edit schedules.</p>
        </article>
      )}
      <div className="list">
        {schedules.map((schedule) => (
          <article key={schedule.id} className="card">
            <h3>{schedule.name}</h3>
            <p>{schedule.scheduleType}</p>
            <p className="muted tiny">Event Type: {(schedule.eventType || "node_war").replace("_", " ")}</p>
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
            <p className="muted tiny">
              Time: Prep {schedule.prepTimeLocal || "17:30"} | Start {schedule.startTimeLocal || "18:00"} | Duration{" "}
              {schedule.durationMinutes ?? 60}m
            </p>
            {canManageSchedules && (
              <div className="row wrap">
                <button
                  disabled={deletingScheduleId === schedule.id}
                  onClick={() => {
                    setEditingScheduleId(schedule.id);
                    setName(schedule.name);
                    setDescription(schedule.description ?? "");
                    setEventType(schedule.eventType ?? "node_war");
                    setScheduleType(schedule.scheduleType);
                    setSelectedDays(
                      Array.isArray(schedule.recurringDays) && schedule.recurringDays.length > 0
                        ? schedule.recurringDays
                        : [0, 1, 2, 3, 4, 5]
                    );
                    setOneOffDate(schedule.oneOffDate ?? "");
                    setPrepTimeLocal(schedule.prepTimeLocal ?? "17:30");
                    setStartTimeLocal(schedule.startTimeLocal ?? "18:00");
                    setDurationMinutes(String(schedule.durationMinutes ?? 60));
                    setStatusMessage("Editing schedule. Save to apply updates.");
                  }}
                >
                  Edit and Save
                </button>
                <button
                  disabled={deletingScheduleId === schedule.id}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Delete this schedule and all future generated events? Past events stay for history."
                      )
                    ) {
                      return;
                    }
                    try {
                      setStatusMessage("");
                      setDeletingScheduleId(schedule.id);
                      const result = await apiFetch<{
                        data: { ok: boolean; deletedFutureEvents: number; deletedAttendanceRows: number };
                      }>(`/guilds/${guildId}/schedules/${schedule.id}`, {
                        method: "DELETE"
                      });
                      await refresh();
                      if (editingScheduleId === schedule.id) {
                        resetForm();
                      }
                      setStatusMessage(
                        `Schedule deleted. Removed ${result.data.deletedFutureEvents} future events and ${result.data.deletedAttendanceRows} RSVP rows.`
                      );
                    } catch (err) {
                      setStatusMessage(String(err));
                    } finally {
                      setDeletingScheduleId(null);
                    }
                  }}
                >
                  {deletingScheduleId === schedule.id ? "Deleting..." : "Delete Schedule"}
                </button>
              </div>
            )}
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

function ProfilePage({
  session,
  onLeaveGuild
}: {
  session: SessionPayload["data"] | null;
  onLeaveGuild: (guildId: string) => void;
}) {
  const [discordUserId, setDiscordUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [characters, setCharacters] = useState<CharacterProfile[]>([]);
  const [profileMessage, setProfileMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isLeavingGuild, setIsLeavingGuild] = useState(false);
  const navigate = useNavigate();
  const guildIdMatch = window.location.pathname.match(/\/guilds\/([^/]+)/)?.[1];
  const activeGuildId = session?.guildIds?.[0] ?? guildIdMatch ?? "";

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
              (character) => !character.name || !character.classTag
            );
            if (hasIncompleteCharacter) {
              setProfileMessage("Each character row must include a character name and selected class.");
              return;
            }
            const hasUnsupportedClass = normalizedCharacters.some(
              (character) => !BDO_CLASS_OPTIONS.includes(character.classTag as (typeof BDO_CLASS_OPTIONS)[number])
            );
            if (hasUnsupportedClass) {
              setProfileMessage("Please choose a valid Black Desert class for each character.");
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
                  <select
                    value={character.classTag}
                    onChange={(e) =>
                      setCharacters((prev) =>
                        prev.map((candidate, candidateIndex) =>
                          candidateIndex === index ? { ...candidate, classTag: e.target.value } : candidate
                        )
                      )
                    }
                    aria-label="Black Desert class"
                  >
                    <option value="">Select BDO Class</option>
                    {character.classTag &&
                      !BDO_CLASS_OPTIONS.includes(character.classTag as (typeof BDO_CLASS_OPTIONS)[number]) && (
                        <option value={character.classTag}>{character.classTag} (legacy)</option>
                      )}
                    {BDO_CLASS_OPTIONS.map((className) => (
                      <option key={className} value={className}>
                        {className}
                      </option>
                    ))}
                  </select>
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
                  <button
                    onClick={() => {
                      if (
                        !confirmDestructiveAction(
                          `Delete character "${character.name || `#${index + 1}`}"?`,
                          "This removes the character from your profile."
                        )
                      ) {
                        return;
                      }
                      setCharacters((prev) => prev.filter((_, candidateIndex) => candidateIndex !== index));
                    }}
                  >
                    Delete Character
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        {profileMessage && <p className="muted">{profileMessage}</p>}
        {activeGuildId && (
          <button
            disabled={isLeavingGuild}
            onClick={async () => {
              if (
                !confirmDestructiveAction(
                  "Leave your current guild?",
                  "You will lose guild access and need approval to join another guild."
                )
              ) {
                return;
              }
              setIsLeavingGuild(true);
              setProfileMessage("");
              try {
                await apiFetch(`/guilds/${activeGuildId}/leave`, { method: "POST" });
                onLeaveGuild(activeGuildId);
                setProfileMessage("You left your guild. You can now apply to another guild.");
                navigate("/guilds/discover", { replace: true });
              } catch (err) {
                setProfileMessage(String(err));
              } finally {
                setIsLeavingGuild(false);
              }
            }}
          >
            {isLeavingGuild ? "Leaving Guild..." : "Leave Guild"}
          </button>
        )}
        <button
          onClick={async () => {
            await signOut(auth);
            navigate("/", { replace: true });
          }}
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}

export default App;
