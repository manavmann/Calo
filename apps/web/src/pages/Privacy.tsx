import type { ReactNode } from "react";
import { PageTitle } from "../ui.tsx";

// Public, signed in or not: the Chrome Web Store links here. Covers exactly
// what the extension reads, keeps and sends, and what Calo does with it.
export function Privacy() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-gray-700">
      <a href="/" className="text-lg font-semibold text-indigo-600">
        Calo
      </a>
      <PageTitle>Privacy policy</PageTitle>
      <p className="text-sm text-gray-500">Last updated: December 10, 2026</p>
      <p>
        This policy covers the Calo browser extension and the Calo service it sends data to. It says
        exactly what the extension reads, what it keeps, and what it sends.
      </p>

      <Section title="What the extension reads">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Your Canvas profile, once when you pair it, and again only if your feed URL stops
            working.</strong>{" "}
            The extension asks canvas.sfu.ca for your profile (<code>/api/v1/users/self/profile</code>)
            using the Canvas session you're already signed in with, and reads one field from it: your
            calendar feed URL. This is the only request that carries your Canvas cookies.
          </li>
          <li>
            <strong>Your Canvas calendar feed, on every sync.</strong> The extension downloads the feed
            from that URL, without cookies, and reads its deadlines and events in the browser.
          </li>
        </ul>
        <p>
          It reads nothing else: no other Canvas pages, no other websites, and not your browsing
          history. Its only host permission is <code>https://canvas.sfu.ca/*</code>.
        </p>
      </Section>

      <Section title="What the extension keeps">
        <p>In your browser's extension storage, and nowhere else:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>your Canvas calendar feed URL,</li>
          <li>the device token Calo gave it when you paired it,</li>
          <li>the email address of the Calo account it's paired with, to show you,</li>
          <li>when it last synced, and how many items that added, changed or removed.</li>
        </ul>
      </Section>

      <Section title="What the extension sends to Calo">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>When you pair it:</strong> the pairing code you pasted.
          </li>
          <li>
            <strong>On every sync</strong> (hourly, and when you choose Sync now): your device token,
            and for each deadline or event in your feed its Canvas id, whether it's an assignment or
            an event, its title, its course code, its link on canvas.sfu.ca, its start and end time,
            and whether it's all day. It also sends the date range the feed covers, and the ids of
            any items it couldn't tell apart.
          </li>
        </ul>
        <p>
          It never sends Calo your feed URL, your Canvas cookies, your Canvas password, or anything
          else from Canvas.
        </p>
      </Section>

      <Section title="What Calo does with it">
        <p>
          Calo stores your deadlines and events so it can put them on the calendars you connect: a
          "Calo" calendar it creates in your Google account, and a private feed URL for Apple
          Calendar or any other calendar app. Notion Calendar shows them through Google Calendar.
          Calo doesn't sell this data, share it with anyone else, or use it for anything but your
          calendars.
        </p>
        <p>
          Calo also keeps the email address and Google account id you sign in with, and if you
          connect Google Calendar, an encrypted token that lets it manage only the calendar it
          created. Tokens and secrets are stored encrypted (AES-256-GCM) or as one-way hashes.
        </p>
      </Section>

      <Section title="Removing your data">
        <p>
          Removing the extension deletes everything it kept in your browser. Pairing a new
          extension, or connecting Canvas another way, makes the old device token stop working.
          Disconnecting Google Calendar in Calo deletes the Calo calendar from your Google account
          and revokes Calo's access. To have Calo delete your account and everything stored with it,
          contact us below.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions or deletion requests: open an issue at{" "}
          <a href="https://github.com/manavmann/Calo/issues" className="text-indigo-600 underline">
            github.com/manavmann/Calo/issues
          </a>
          .
        </p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium text-gray-900">{title}</h2>
      {children}
    </section>
  );
}
