# Calo privacy policy

Last updated: December 9, 2026

This policy covers the Calo browser extension and the Calo service it sends
data to. It says exactly what the extension reads, what it keeps, and what
it sends.

## What the extension reads

- **Your Canvas profile, once when you pair it, and again only if your feed
  URL stops working.** The extension asks `canvas.sfu.ca` for your profile
  (`/api/v1/users/self/profile`) using the Canvas session you're already
  signed in with, and reads one field from it: your calendar feed URL. This is
  the only request that carries your Canvas cookies.
- **Your Canvas calendar feed, on every sync.** The extension downloads the
  feed from that URL, without cookies, and reads its deadlines and events
  in the browser.

It reads nothing else: no other Canvas pages, no other websites, and not your
browsing history. Its only host permission is `https://canvas.sfu.ca/*`.

## What the extension keeps

In your browser's extension storage (`chrome.storage.local`), and nowhere else:

- your Canvas calendar feed URL,
- the device token Calo gave it when you paired it,
- the email address of the Calo account it's paired with, to show you,
- when it last synced, and how many items that added, changed or removed.

## What the extension sends to Calo

- **When you pair it:** the pairing code you pasted.
- **On every sync** (hourly, and when you choose Sync now): your device token,
  and for each deadline or event in your feed its Canvas id, whether it's an
  assignment or an event, its title, its course code, its link on
  canvas.sfu.ca, its start and end time, and whether it's all day. It also
  sends the date range the feed covers, and the ids of any items it couldn't
  tell apart.

It never sends Calo your feed URL, your Canvas cookies, your Canvas password,
or anything else from Canvas.

## What Calo does with it

Calo stores your deadlines and events so it can put them on the calendars you
connect: a "Calo" calendar it creates in your Google account, and a private
feed URL for Apple Calendar or any other calendar app. Notion Calendar shows
them through Google Calendar. Calo doesn't sell this data, share it with
anyone else, or use it for anything but your calendars.

Calo also keeps the email address and Google account id you sign in with, and
if you connect Google Calendar, an encrypted token that lets it manage only the
calendar it created. Tokens and secrets are stored encrypted (AES-256-GCM) or
as one-way hashes.

## Removing your data

Removing the extension deletes everything it kept in your browser. Pairing a
new extension, or connecting Canvas another way, makes the old device token
stop working. Disconnecting Google Calendar in Calo deletes the Calo calendar
from your Google account and revokes Calo's access. To have Calo delete your
account and everything stored with it, contact us below.

## Contact

Questions or deletion requests: open an issue at
<https://github.com/manavmann/Calo/issues>.
