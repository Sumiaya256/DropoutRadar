// lib/roles.ts
// Pure rules about roles: no database, so they can be tested on their own.

export type Role = "head" | "class" | "subject";

export type Me = {
  staffId: string;
  name: string;
  role: Role;
  classes: string[]; // classes this person is Class Teacher of, e.g. ["8-A"]
  subjects: string[]; // subjects this person teaches, e.g. ["English"]
};

// "8" and "A" become "8-A"
export function classLabel(level: number, section: string): string {
  return `${level}-${section}`;
}

// Head Teacher wins over Class Teacher; Class Teacher wins over Subject Teacher.
export function decideRole(isHeadTeacher: boolean, managedClasses: string[]): Role {
  if (isHeadTeacher) return "head";
  if (managedClasses.length > 0) return "class";
  return "subject";
}

// What the top bar shows next to the name
export function roleLabel(me: Pick<Me, "role" | "classes" | "subjects">): string {
  if (me.role === "head") return "Head Teacher";
  if (me.role === "class") return `Class Teacher · ${me.classes.join(", ")}`;
  return me.subjects.length > 0
    ? `Subject Teacher · ${me.subjects.join(", ")}`
    : "Subject Teacher";
}

// The first page after logging in
export function homePath(role: Role): string {
  return role === "subject" ? "/entry" : "/risk";
}

// A clear message instead of Supabase's technical one
export function loginErrorMessage(error: { code?: string; name?: string; status?: number }): string {
  if (error.code === "invalid_credentials") return "Wrong email or password. Check both and try again.";
  if (error.code === "email_not_confirmed") return "This account is not confirmed yet. Ask the Head Teacher.";
  if (error.name === "AuthRetryableFetchError" || error.status === 0) {
    return "Could not reach the server. Check the internet connection and try again.";
  }
  return "Could not log in. Please try again.";
}