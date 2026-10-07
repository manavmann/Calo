import { useEffect, useState } from "react";
import { api, ApiError, type Me } from "./api.ts";
import { Layout } from "./Layout.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { usePath } from "./router.tsx";

const PAGES: Record<string, () => React.JSX.Element> = {
  "/": Dashboard,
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
  return <p className="text-gray-600">There's no page here.</p>;
}
