import { useEffect } from "react";
import { buttonClass } from "../ui.tsx";

// What /api/auth/google/callback reports in ?error=.
const ERRORS: Record<string, string> = {
  expired: "That sign-in attempt expired. Try again.",
  cancelled: "You weren't signed in.",
  unverified: "Google hasn't verified that account's email address, so Calo can't use it.",
  google: "Google returned an error. Try again.",
};

export function SignIn() {
  const error = new URLSearchParams(window.location.search).get("error");
  useEffect(() => {
    document.title = "Sign in · Calo";
  }, []);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold text-indigo-600">Calo</h1>
        <p className="mt-2 text-sm text-gray-600">
          Your Canvas deadlines in Google Calendar, Apple Calendar and Notion Calendar.
        </p>
        {error && (
          <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
            {ERRORS[error] ?? ERRORS.google}
          </p>
        )}
        {/* A navigation, not a fetch: the API sends the browser on to Google. */}
        <a href="/api/auth/google" className={`${buttonClass()} mt-6 w-full justify-center`}>
          Sign in with Google
        </a>
        <p className="mt-4 text-xs text-gray-500">
          Calo only learns your email address from Google.{" "}
          <a href="/privacy" className="underline">
            Privacy policy
          </a>
        </p>
      </div>
    </div>
  );
}
