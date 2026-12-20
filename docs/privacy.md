# Kids' privacy

This project handles children's personal details, so each masjid that runs it is responsible for
them. This page lists what is stored and where, to help you explain it to parents and follow your
local rules. It is not legal advice.

## What is stored, and where

| Data | Google Sheet (masjid's Google account) | Kiosk PC (in the masjid) |
| --- | --- | --- |
| Child's first and last name | ✓ | ✓ |
| Date of birth | ✓ | ✓ (to work out the age group) |
| Gender | ✓ | ✓ (stored, not shown or used) |
| Parent's name and email | ✓ | ✓ |
| Scans (which prayer, when) | | ✓ |
| Points and streaks | | ✓ (worked out from the scans) |

- **On the screen:** only the first name and last initial (e.g. "Yusuf A."), points and streak.
- **The QR code** holds only the ID (e.g. `FL-0042`), nothing personal.
- **Extra screens** (`/board/`) never receive the IDs, so a phone on the wifi can't read them.
- **The kiosk PC never sends email** and holds no email password. It only *reads* the list from the
  sheet, with a secret key.
- **Nothing is sent anywhere else.** There is no analytics, no tracking and no outside server. The
  only outside services are Google (the form, sheet and emails) and, if you choose, Tailscale for
  remote access.

## Who can see it

- **The Google account** that owns the sheet: anyone who can sign in to it sees everything. Use an
  account made for the masjid, with a strong password and 2-step verification, and share access with
  as few people as possible.
- **The admin pages:** anyone with the PIN sees the kids list (names, ages, points) and can download
  the kids CSV, which includes dates of birth and parents' names and emails. Change the PIN when
  volunteers change.
- **Backup files and CSV downloads** from the admin page contain everything, including parents' emails. Store them
  privately (e.g. the masjid's Google Drive), not in a shared chat.

## Consent

The registration form has a required consent box. The default wording is:

> I am the child's parent or guardian. I agree that [masjid] may keep my child's name and date of
> birth for [program], and show my child's first name and last initial on the leaderboard screen in
> the masjid.

Adjust it in the form if your masjid needs different wording (for example to mention photos at
events, or how long you keep the data).

## Removing a child's data

1. Delete the child's row in the **Kids** tab of the sheet. At the next sync, the kiosk hides them
   from the boards and rejects their card. Their past scans stay in the PC's database for the
   history, without being shown.
2. To remove everything, also delete their answer in the **Form Responses** tab and the line in the
   **Log** tab.

To clear all data at the end of a program, restore the kiosk from an empty backup or reinstall
Ubuntu, and delete the sheet and form.
