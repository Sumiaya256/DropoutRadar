"use client";

// components/app-shell.tsx
// The frame around every page: sidebar on a laptop, top bar + menu on a phone.
// It also loads who is logged in (once) and shares it with every page through useMe().
// Logged-out visitors are sent to /login. (That is only convenience: the real protection
// is row-level security in the database.)

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  IconAlertTriangle,
  IconChartBar,
  IconEdit,
  IconFileSpreadsheet,
  IconKey,
  IconLogout,
  IconMenu2,
  IconPhone,
  IconRadar,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/auth";
import { roleLabel, type Me, type Role } from "@/lib/roles";
import { myClasses, type ClassInfo } from "@/lib/db";
import { fetchNames, forgetAll } from "@/lib/class-cache";
import { Loading, Notice } from "./ui";

type Session = { me: Me; classes: ClassInfo[]; reload: () => void };
const SessionContext = createContext<Session | null>(null);

// Every page inside the shell can call useSession(): the teacher is always known there.
export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside AppShell");
  return s;
}

type NavItem = { href: string; label: string; Icon: typeof IconRadar; roles: Role[] };

const NAV: NavItem[] = [
  { href: "/risk", label: "Risk list", Icon: IconAlertTriangle, roles: ["head", "class"] },
  { href: "/students", label: "Students", Icon: IconUsers, roles: ["subject"] },
  { href: "/entry", label: "Weekly entry", Icon: IconEdit, roles: ["head", "class", "subject"] },
  { href: "/import", label: "Excel import", Icon: IconFileSpreadsheet, roles: ["class", "subject"] },
  { href: "/follow-up", label: "Follow-up", Icon: IconPhone, roles: ["head", "class"] },
  { href: "/access", label: "Access requests", Icon: IconKey, roles: ["head", "class", "subject"] },
  { href: "/dashboard", label: "Dashboard", Icon: IconChartBar, roles: ["head", "class", "subject"] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Omit<Session, "reload"> | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "out" | "error">("loading");
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const onLogin = pathname === "/login";

  const load = useCallback(async () => {
    try {
      const me = await getMe();
      if (!me) {
        setSession(null);
        setState("out");
        return;
      }
      const classes = await myClasses(me);
      setSession({ me, classes });
      setState("ready");
      fetchNames().catch(() => {}); // ready for the student page; it asks again if this fails
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  }, []);

  useEffect(() => {
    // Load once, then again when a different person logs in, or someone logs out (also in another tab).
    let userId: string | null | undefined;
    const first = setTimeout(load, 0);
    const { data } = supabase.auth.onAuthStateChange((event, authSession) => {
      const next = authSession?.user.id ?? null;
      if (event === "INITIAL_SESSION") {
        userId = next;
        return;
      }
      if ((event === "SIGNED_IN" || event === "SIGNED_OUT") && next !== userId) {
        userId = next;
        forgetAll(); // another person may see different rows
        // Back to "loading" at once, so a page change right after logging in waits for the new login
        setState("loading");
        setTimeout(load, 0);
      }
    });
    return () => {
      clearTimeout(first);
      data.subscription.unsubscribe();
    };
  }, [load]);

  useEffect(() => {
    if (state === "out" && !onLogin) router.replace("/login");
  }, [state, onLogin, router]);

  // Close the phone menu after moving to another page
  useEffect(() => {
    const t = setTimeout(() => setMenuOpen(false), 0);
    return () => clearTimeout(t);
  }, [pathname]);

  if (onLogin) return <>{children}</>;
  if (state === "error") {
    return (
      <main className="mx-auto w-full max-w-lg p-6">
        <Notice tone="error">Could not load your account: {error}. Check the internet connection and reload.</Notice>
      </main>
    );
  }
  if (state !== "ready" || !session) return <Loading />;

  const { me } = session;
  const items = NAV.filter((n) => n.roles.includes(me.role));

  async function logOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {items.map(({ href, label, Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm ${
              active ? "bg-line font-medium text-ink" : "text-muted hover:bg-line/60 hover:text-ink"
            }`}
          >
            <Icon size={18} stroke={1.75} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );

  const who = (
    <div className="border-t border-line pt-3 text-xs text-muted">
      <p className="text-sm font-medium text-ink">{me.name}</p>
      <p>{roleLabel(me)}</p>
      <button type="button" onClick={logOut} className="mt-2 flex items-center gap-2 rounded-md py-1 text-sm hover:text-ink">
        <IconLogout size={18} stroke={1.75} aria-hidden />
        Log out
      </button>
    </div>
  );

  return (
    <SessionContext.Provider value={{ ...session, reload: load }}>
      <div className="flex min-h-full flex-1">
        {/* Laptop: sidebar */}
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col justify-between border-r border-line bg-side p-4 md:flex">
          <div>
            <Link href="/" className="mb-6 flex items-center gap-2 font-serif text-lg">
              <IconRadar size={22} stroke={1.75} aria-hidden />
              DropoutRadar
            </Link>
            {nav}
          </div>
          {who}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phone: top bar with a menu button */}
          <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-side px-4 py-3 md:hidden">
            <Link href="/" className="flex items-center gap-2 font-serif text-base">
              <IconRadar size={20} stroke={1.75} aria-hidden />
              DropoutRadar
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="rounded-md p-1"
            >
              {menuOpen ? <IconX size={22} aria-hidden /> : <IconMenu2 size={22} aria-hidden />}
            </button>
          </header>
          {menuOpen && (
            <div className="border-b border-line bg-side p-4 md:hidden">
              {nav}
              <div className="mt-3">{who}</div>
            </div>
          )}

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 md:px-8 md:py-7">{children}</main>
        </div>
      </div>
    </SessionContext.Provider>
  );
}
