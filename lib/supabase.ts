// lib/supabase.ts
// One shared Supabase connection for the whole app.
// Pages import `supabase` from here; nobody creates their own.

import { createClient } from "@supabase/supabase-js";

// Next.js copies NEXT_PUBLIC_ values from .env.local into the app when it starts.
// They must be written out in full like this (not built from pieces), or Next.js can't find them.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Fail loudly with a clear message instead of a confusing error later.
if (!url || !publishableKey) {
  throw new Error(
    "Supabase settings missing: check NEXT_PUBLIC_SUPABASE_URL and " +
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, then restart `npm run dev`."
  );
}

// createClient keeps the teacher logged in (saved in the browser) and renews the
// login automatically. Every request carries the teacher's identity, so the
// row-level security rules we write in Step 3 decide what each role may see.
export const supabase = createClient(url, publishableKey);