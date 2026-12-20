# Fajr Leaderboard — original design notes

> **This is the design record written before and during the first build, for the first masjid.**
> It explains why things work the way they do. For setting up and using the app, follow the
> [guides](../README.md#set-it-up-at-your-masjid) instead. Where this page differs from them, the
> guides are current. Known differences:
> - The kiosk PC runs **Ubuntu 24.04 with Chromium**, not Windows with Edge (§1, §9, §10). See
>   [hardware](hardware.md) for tested parts.
> - The admin **Cards** page (PDF/CSV for card printing, card images) in §3 and §8 was not built.
>   Cards come from the registration email; see [hardware → QR cards](hardware.md#qr-cards).
> - The sheet's menu is called **Fajr Leaderboard** (was "Fajr Stars").

A lightweight, local web app that encourages kids to pray in the masjid. Kids scan a QR code when they arrive for a prayer; the system awards points and shows a weekly leaderboard on a public screen.

Status: **all decisions made.** Built so far: Milestones 1–5 (kiosk, scoring, admin pages, Google registration script, sync), plus the kiosk PC setup (Ubuntu, Dell Wyse 5070).

---

## 1. Hardware & setup

| Item | Choice |
| --- | --- |
| Computer | Used mini PC, Windows (see minimum specs in §10) |
| Screen | ~24" monitor, mounted in **portrait** |
| Scanner | USB **hands-free 2D QR scanner on a stand** (reads cards and phone screens; kid just holds the code up) |
| Network | Masjid wifi (has internet) |

- **Everything runs on the mini PC.** No email account or password is stored on it.
- Internet is used only to keep the clock correct and to pull new registrations (§3). If internet drops, scanning and the leaderboard keep working.
- On power-up, the PC opens the leaderboard full screen automatically (kiosk mode). No keyboard or mouse needed at the kiosk.
- Admins use the admin pages from their own phone or laptop on the masjid wifi (e.g. `http://<mini-pc-address>`).

## 2. Users

- **Kids**: boys and girls, expected 50–100. They only scan.
- **Parents** (or older kids): register through an online form.
- **Admin**: one shared PIN. **The admin does not register or add kids.** Kids enter the system only through the form.

## 3. Registration, QR codes & sync

### Registration (online, outside the mini PC)

- Parents fill in a **Google Form**, and each answer becomes a row in a **Google Sheet**.
- **Form fields:**
  - Kid first name
  - Kid last name
  - Date of birth
  - Gender
  - Parent name
  - Parent email
  - Consent checkbox
- A small **Google Apps Script** attached to the sheet runs on every new sign-up. It:
  - assigns the next ID (e.g. `FL-0042`),
  - creates the QR code,
  - **emails the parent** the kid's ID and QR code.
- **Nobody 18 or older can register.** The script doesn't assign an ID to a kid aged 18+ and emails the parent that the program is for under-18s. Sync ignores any such row.
- **Same kid registered again** (same name + date of birth): no new ID. The existing card is resent to the parent email on file, and the Log notes it if the form had a different email.
- New kids go to a **Kids** tab in the sheet (the list the PC syncs). Every action is listed in a **Log** tab.
- Emails come from a Google account made for the masjid, with **reply-to** set to the masjid's Outlook address, so parents' replies land in Outlook. Parents can use any email address.
- The **QR code holds only the ID**, no name or personal data.
- Emails are sent by the Google side. The mini PC never sends email.
- Most registration is expected to happen **before launch**.

### Sync to the mini PC

- The mini PC **pulls** the registration list from the sheet:
  - automatically, every 15 minutes,
  - and on demand with a **"Sync now"** button on the admin page.
- Access uses a **read-only secret key**. It can only fetch the list and can't change anything or send email.
- Why pull rather than push: the mini PC asks Google, so no router ports are opened at the masjid.

| Change in the sheet | Result on the mini PC |
| --- | --- |
| New row | Kid added |
| Edited row | Kid updated, matched by ID (never duplicated) |
| Deleted row | Kid **deactivated**: hidden from boards, scans rejected, history kept |
| Row with a missing or repeated ID | Skipped and shown as a problem on the admin page |
| Sheet comes back empty | Nothing changes (protects against a broken sheet wiping the boards) |

- If internet is down, sync waits and retries.
- **Fallback:** the admin can upload a CSV export of the sheet by hand.
- A kid who scans before their registration has synced sees "Card not recognized — see the admin".

### Cards

- The QR code from the email works on a phone screen straight away.
- **Plastic cards:** give a CSV (ID + name) to a card-printing shop, which prints a different QR code on each card. Or the app produces a print-ready PDF of cards.
- The admin page can also download one kid's card image. To resend a card by email: "Resend card" in the sheet's Fajr Leaderboard menu.
- **Lost card**: reprint the same QR code, or use the emailed copy.
- Card sharing between kids is **not** prevented in v1.

## 4. Prayers & scan windows

- Prayers: **Fajr, Dhuhr, Asr, Maghrib, Isha**, plus **Jumu'ah**, which replaces Dhuhr on Fridays.
- Admin **types in each prayer time manually** and updates it when it changes.
- Per prayer, the admin sets:
  - **Counted on/off**
  - **Points**: Fajr = 20, others = 10.
  - **Window**: minutes before and after the entered time. Default 15 before / 15 after.
- **Jumu'ah**:
  - There are several Jumu'ah prayers, so it has one fixed window with a start and end time, **11:45–2:15 by default** and editable.
  - It's worth **10 points** and counts once, whichever Jumu'ah the kid attends.
- The system won't let the admin save windows that overlap.

### Scan rules

| Situation | Result |
| --- | --- |
| Valid code, inside a counted window, first scan | Points recorded, popup shown, board updates |
| Same code again in the same window | Ignored: no points, no popup |
| Scan outside any window | Message: "No prayer window right now" |
| Unknown or deactivated code | Message: "Card not recognized — see the admin" |

- Every scan inside a window earns the same points, whether early or late.

## 5. Points, week, streaks

- Points are **automatic only**. No manual adding or removing.
- **Week runs Saturday 00:00 → Friday 23:59.** Weekly points reset at Friday midnight.
- No targets.

### Fajr streak

- The streak counts **Fajr prayers in a row** (consecutive days with a Fajr scan).
- It **continues across weeks**. Only points reset weekly.
- It breaks when a Fajr window ends without a scan from that kid.
- If the admin turns Fajr "off" for some days, the streak **pauses** and doesn't break.
- It's **shown from 3 days** on, as a flame + number next to the name.
- The flame changes colour at milestones:

| Days | Flame |
| --- | --- |
| 3+ | orange |
| 7+ | blue |
| 14+ | purple |
| 30+ | gold |

- It's a badge only for now. The design keeps room to add streak bonus points later.

## 6. Age groups

- Age is calculated from **date of birth**, so groups update automatically.
- There are two boards: **7–11** (kids **under 7 included**) and **12–17**.
- Nobody 18+ is registered (§3).
- A registered kid who **turns 18 is deactivated automatically**: hidden from boards, scans rejected, history kept.

## 7. Kiosk screen (portrait)

Top to bottom:

```
┌───────────────────────────────┐
│           BANNER              │  admin-uploaded image
├───────────────────────────────┤
│    THIS WEEK'S LEADERBOARD    │
│ ┌─────────────┬─────────────┐ │
│ │ Ages up to  │ Ages 12–17  │ │  two boards side by side
│ │ 11, top 10  │  top 10     │ │
│ └─────────────┴─────────────┘ │
├───────────────────────────────┤
│ 42 kids · 186 prayers · 46 h  │  stats bar (this week)
├───────────────────────────────┤
│        SCAN POPUP AREA        │
└───────────────────────────────┘
```

### Leaderboard row

```
 🥇  Ahmed K.   🔥12   180 pts  ▲2
```

- **Rank**: medals for 1–3, numbers for 4–10.
- **Name**: first name + last initial.
- **Fajr streak flame**: shown at 3+ days, coloured by milestone.
- **Weekly points**: these set the rank.
- **Arrow**: shown only when the kid moved up.
  - **▲n**: positions gained compared to their rank at the **start of today**.
  - **NEW**: the kid's first points this week.
  - Nothing is shown for no change or a drop. There are no down arrows.
- **Ties**: equal points are listed **alphabetically**.
- **Highlight**: after a scan, that kid's row glows in a bright colour for about 5 seconds, then fades.

### Scan popup

- Shows: **"Ahmed K. +20 POINTS · Fajr · #3 this week · 🔥12"**
- If the kid isn't in the top 10, the popup still shows their rank (e.g. "#14 this week").
- It stays up for a medium duration, about 4 seconds, and the time is adjustable.
- If several kids scan quickly, the popups **queue** instead of overlapping.
- No sound.

### Stats bar (this week)

- **Kids** who attended at least once.
- **Total prayers** recorded.
- **Hours in the masjid** = prayers × 15 min.

### Look & feel

- Bright, colourful, playful design aimed at kids; readable from a distance.
- English only.

### Night dimming

- The screen dims during configurable hours.
- A scan during dim hours **brightens the screen** while the popup shows, then dims again.

## 8. Admin pages (PIN-protected)

1. **Kids**
   - View and search the registered kids (read-only; changes are made in the Google Sheet).
   - See sync status, last sync time and possible duplicates.
   - **Sync now** button.
   - **Upload CSV** fallback.
   - **Sync settings**: enter or change the sheet's sync link and secret key, with a **Test connection** button. This makes it easy to point the system at a test sheet and switch to the real one later.
2. **Cards**
   - Export a print-ready PDF of cards, or a CSV for a print shop.
   - Download one kid's card image.
3. **Prayers**
   - Set times, windows, points and counted on/off for each prayer.
   - Jumu'ah has its own start and end times.
4. **Display**
   - Upload the banner image.
   - Set night dimming hours.
   - Set popup duration.
   - **Screen rotation**: none (Windows already shows portrait), 90° clockwise, or 90° counter-clockwise. Use this when the monitor is mounted on its side but Windows still runs it in landscape.
5. **History**
   - Previous weeks: each week's top 10 per age group, plus totals.
   - Attendance per kid.
6. **Data**
   - **Export CSV**: kids and all scans, for analysis in Excel.
   - **Download backup**: one file with everything.
   - **Restore from backup**: for when the PC is replaced.

- Wrong PIN attempts are rate-limited, and the admin session logs out after inactivity.
- Gender is stored but not used on boards.

## 9. Proposed technical approach (for review)

- A small local server on the mini PC with a single-file database (SQLite). There's nothing to install for admins.
- The kiosk screen is a full-screen browser page that starts automatically at boot (Microsoft Edge kiosk mode).
- The scanner acts like a keyboard. The kiosk page listens for scans, so no input box or mouse is needed.
- The Google side is the Form, the Sheet and an Apps Script that assigns IDs, emails QR codes and serves the read-only list to the mini PC.
- The mini PC should get a fixed address on the masjid wifi so admins can always find the admin page.

## 10. Hardware minimums (purchase parked for now)

| Item | Minimum |
| --- | --- |
| CPU | Intel **8th gen or newer** (e.g. i5-8400T / 8500T / 9500T) |
| RAM | 8 GB |
| Storage | 128 GB SSD or larger (not eMMC) |
| Windows | 10/11 Pro preferred; Home works |
| Network | Wifi (built in or USB dongle); ethernet if available |
| Video | HDMI or DisplayPort, 1080p |
| USB | 1 free port for the scanner |
| BIOS | "Power on after AC loss" |

Good used models:
- Lenovo ThinkCentre **M720q / M920q**
- Dell OptiPlex **3060 / 5060 / 7060** Micro
- HP EliteDesk/ProDesk **600/800 G4** Mini

Monitor: 24" with a VESA mount or a stand that rotates to portrait.

## 11. Not in v1 (parked)

- Monthly leaderboard
- "Most improved"
- Taraweeh and Ramadan points
- Streak bonus points
- Manual points
- Admin registration of kids
- Parent phone
- Email from the mini PC
- Digital wallet
- Photos
- Card-sharing prevention
- Sound
- Next-prayer countdown
- **Automatic off-device backup** of points and scan history. Today a backup is only made when an admin clicks Download backup (or before a restore); kids' details are safe in the Google Sheet, but points and streaks live only on the mini PC. Idea: a nightly copy sent off the PC (e.g. to the central Google account), keeping about 30 days.

## 12. Open items

None. Screen orientation decided: **portrait** (mockup in [`images/kiosk-mockups.html`](images/kiosk-mockups.html)).
