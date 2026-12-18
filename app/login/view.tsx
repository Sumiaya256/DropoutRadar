"use client";

// app/login/view.tsx
// Email + password login with Supabase Auth, in a simple card (Google-style). The page and its checks are ours.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { IconRadar } from "@tabler/icons-react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/auth";
import { homePath, loginErrorMessage } from "@/lib/roles";

const input =
  "w-full rounded-md border border-[#8a8378] bg-white px-3.5 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

export function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function logIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stop the browser reloading the page
    setBusy(true);
    setMessage("");

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setMessage(loginErrorMessage(error));
      setBusy(false);
      return;
    }

    const me = await getMe();
    if (!me) {
      // A real login, but not linked to any teacher: don't let it in.
      await supabase.auth.signOut();
      setMessage("This login is not linked to a teacher at this school. Ask the Head Teacher.");
      setBusy(false);
      return;
    }

    router.replace(homePath(me.role));
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-side px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white px-7 py-9 shadow-sm md:px-10">
        <div className="flex items-center gap-2 text-brand">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
            <IconRadar size={22} stroke={1.75} aria-hidden />
          </span>
          <span className="font-serif text-lg text-ink">DropoutRadar</span>
        </div>

        <h1 className="mt-6 text-3xl">Sign in</h1>
        <p className="mt-1 text-muted">Use your school account</p>

        <form onSubmit={logIn} className="mt-7 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Email</span>
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={input}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
          </label>

          {message && (
            <p role="alert" className="rounded-md bg-red-bg px-3 py-2 text-sm text-red">
              {message}
            </p>
          )}

          <p className="text-sm text-muted">Forgot your password? Ask your Head Teacher.</p>

          <div className="mt-2 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-brand px-6 py-2.5 font-medium text-white hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
