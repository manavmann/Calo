import { useEffect, useRef, type ReactNode } from "react";
import { api } from "./api.ts";
import { Link, usePath } from "./router.tsx";

const NAV = [
  { to: "/", label: "Dashboard" },
  { to: "/canvas", label: "Canvas" },
  { to: "/google", label: "Google Calendar" },
  { to: "/apple", label: "Apple Calendar" },
  { to: "/notion", label: "Notion Calendar" },
];

export function Layout({ email, children }: { email: string; children: ReactNode }) {
  const path = usePath();

  // A new page replaces the content without a page load, so nothing would
  // tell a screen reader it changed, and focus would stay on the link. Moving
  // focus to the new page's heading does both. Only when the path changes:
  // the first page is a real page load. Compared with the path last shown,
  // rather than a first-render flag, because StrictMode runs effects twice.
  const shownPath = useRef(path);
  useEffect(() => {
    if (shownPath.current === path) return;
    shownPath.current = path;
    document.querySelector<HTMLElement>("main h1")?.focus();
  }, [path]);

  async function signOut() {
    await api("/api/logout", { method: "POST" });
    // A full load, so nothing from the signed-in session stays in memory.
    window.location.assign("/");
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link to="/" className="text-lg font-semibold text-indigo-600">
            Calo
          </Link>
          <div className="flex min-w-0 items-center gap-3 text-sm text-gray-500">
            <span className="break-all">{email}</span>
            <button type="button" onClick={signOut} className="text-gray-700 hover:text-gray-900">
              Sign out
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-3xl flex-wrap gap-x-4 px-4 text-sm">
          {NAV.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              aria-current={path === to ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 py-2 ${
                path === to
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-3xl px-4 pb-8 text-sm text-gray-500">
        {/* A page load: the policy is a page of its own, outside this layout. */}
        <a href="/privacy" className="underline">
          Privacy policy
        </a>
      </footer>
    </div>
  );
}
