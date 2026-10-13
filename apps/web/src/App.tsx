import { useEffect, useState } from "react";
import { api, ApiError, type Me } from "./api.ts";
import { Layout } from "./Layout.tsx";
import { Apple } from "./pages/Apple.tsx";
import { Canvas } from "./pages/Canvas.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { Google } from "./pages/Google.tsx";
import { Notion } from "./pages/Notion.tsx";
import { Privacy } from "./pages/Privacy.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { usePath } from "./router.tsx";
import { PageTitle } from "./ui.tsx";

const PAGES: Record<string, () => React.JSX.Element> = {
  "/": Dashboard,
  "/canvas": Canvas,
  "/google": Google,
  "/apple": Apple,
  "/notion": Notion,
};

export function App() {
  // undefined while checking the session, null when signed out.
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const path = usePath();

  useEffect(() => {
    api<Me>("/api/me")
      .then(setMe)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) setMe(null);
        else throw err;
      });
  }, []);

  // Public: the Chrome Web Store links here, so it can't wait for a session.
  if (path === "/privacy") return <Privacy />;
  if (me === undefined) return null;
  if (me === null) return <SignIn />;

  const Page = PAGES[path] ?? NotFound;
  return (
    <Layout email={me.email}>
      <Page />
    </Layout>
  );
}

function NotFound() {
  return (
    <>
      <PageTitle>Page not found</PageTitle>
      <p className="text-gray-600">There's no page here.</p>
    </>
  );
}
