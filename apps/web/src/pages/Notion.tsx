import { useApi, type GoogleConnection } from "../api.ts";
import { Link } from "../router.tsx";
import { Card, ErrorText, Loading, PageTitle, Steps } from "../ui.tsx";

// Notion Calendar has no API of its own for this: it shows the calendars of
// the Google accounts added to it, so Calo's Google calendar is how it gets there.
export function Notion() {
  const { data, error } = useApi<GoogleConnection>("/api/google");

  if (error || !data) {
    return (
      <>
        <PageTitle>Notion Calendar</PageTitle>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </>
    );
  }

  return (
    <>
      <PageTitle>Notion Calendar</PageTitle>
      <Card>
        <p className="text-sm text-gray-600">
          Notion Calendar shows the calendars in the Google accounts you add to it. Once Google
          Calendar is connected, your Canvas deadlines reach Notion Calendar through it; there's
          nothing else to connect.
        </p>
        {data.connected && !data.needsReconnect ? (
          <p className="mt-3 text-sm text-green-700">Google Calendar is connected.</p>
        ) : (
          <p className="mt-3 text-sm text-gray-700">
            First,{" "}
            <Link to="/google" className="text-indigo-600 hover:underline">
              connect Google Calendar
            </Link>
            .
          </p>
        )}
      </Card>
      <Card title="Show Calo in Notion Calendar">
        <Steps>
          <li>Open Notion Calendar, then Settings, then Calendars.</li>
          <li>Add the Google account you connected to Calo, if it isn't there already.</li>
          <li>Under that account, make sure the calendar named “Calo” is turned on.</li>
        </Steps>
      </Card>
    </>
  );
}
