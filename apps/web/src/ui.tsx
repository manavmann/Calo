import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

// The few building blocks every page shares, so they all look the same.

/**
 * The page's heading, and its document title. Focusable from script only, so
 * Layout can move focus here when the page changes.
 */
export function PageTitle({ children }: { children: string }) {
  useEffect(() => {
    document.title = `${children} · Calo`;
  }, [children]);
  return (
    <h1 tabIndex={-1} className="text-2xl font-semibold text-gray-900">
      {children}
    </h1>
  );
}

export function Loading() {
  return <p className="text-sm text-gray-500">Loading…</p>;
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      {title && <h2 className="mb-3 text-lg font-medium text-gray-900">{title}</h2>}
      {children}
    </section>
  );
}

const BUTTON_STYLES = {
  primary: "bg-indigo-600 text-white hover:bg-indigo-700",
  secondary: "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50",
  danger: "border border-red-200 bg-white text-red-600 hover:bg-red-50",
};

export function buttonClass(variant: keyof typeof BUTTON_STYLES = "primary"): string {
  return `inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 aria-disabled:opacity-50 ${BUTTON_STYLES[variant]}`;
}

export function Button({
  variant,
  ...props
}: { variant?: keyof typeof BUTTON_STYLES } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={buttonClass(variant)} {...props} />;
}

/** An error, announced by screen readers as soon as it appears. */
export function ErrorText({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-2 text-sm text-red-600">
      {children}
    </p>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">{children}</ol>;
}

/** "5 minutes ago", "in 2 days". */
export function relativeTime(iso: string): string {
  const seconds = (Date.parse(iso) - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ] as const) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return "just now";
}
