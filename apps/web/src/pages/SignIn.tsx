import { buttonClass } from "../ui.tsx";

export function SignIn() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold text-indigo-600">Calo</h1>
        <p className="mt-2 text-sm text-gray-600">
          Your Canvas deadlines in Google Calendar, Apple Calendar and Notion Calendar.
        </p>
        {/* A navigation, not a fetch: the API sends the browser on to Google. */}
        <a href="/api/auth/google" className={`${buttonClass()} mt-6 w-full justify-center`}>
          Sign in with Google
        </a>
        <p className="mt-4 text-xs text-gray-400">
          Calo only learns your email address from Google.
        </p>
      </div>
    </div>
  );
}
