"use client";

// app/login/page.tsx
// Email + password login with Supabase Auth. The page and its checks are ours.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/auth";
import { homePath, loginErrorMessage } from "@/lib/roles";

export default function LoginPage() {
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
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6">
      <h1 className="text-2xl font-bold">DropoutRadar</h1>
      <p className="mt-1 text-sm opacity-70">Teachers log in to see their students.</p>

      <form onSubmit={logIn} className="mt-6 flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-gray-400 px-3 py-2 text-base"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-md border border-gray-400 px-3 py-2 text-base"
          />
        </label>

        {message && (
          <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
    </main>
  );
}