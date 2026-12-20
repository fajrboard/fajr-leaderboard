# How scoring works

## Scanning

A kid holds their QR card (on paper, plastic or a phone) up to the scanner when they come for a prayer.

| Situation | What happens |
| --- | --- |
| Registered card, inside a prayer's window, first scan | Points recorded, celebration pop-up, the board updates |
| Same card again in the same window | Ignored: no points, no pop-up |
| Outside every window | "No prayer window right now" |
| Unknown or deactivated card | "Card not recognized — see the admin" |

Each prayer's **window** opens some minutes before the time the admin entered and closes some
minutes after (15 and 15 by default). Early or late inside the window earns the same points.

## Points

| Prayer | Points (default) |
| --- | --- |
| Fajr | 20 |
| Dhuhr, Asr, Maghrib, Isha | 10 |
| Jumu'ah (replaces Dhuhr on Fridays) | 10 |

The admin can change the points and switch prayers off. Points are only earned by scanning; there
is no way to add or remove points by hand, so the board is fair.

**The week runs Saturday 00:00 to Friday 23:59.** Weekly points reset at Friday midnight; past weeks
stay in the admin page's **History**.

## The leaderboard

- **Two boards by age**: **11 & under** and **12–17**, top 10 each. Age comes from the date of birth,
  so kids move to the older board on their 12th birthday by themselves.
- **Names** show as first name and last initial, e.g. "Yusuf A.".
- **Rank** by weekly points; equal points are listed alphabetically. Medals for 1–3.
- **▲2** means the kid moved up 2 places since the start of today. **NEW** means their first points
  this week. Drops are never shown.
- After a scan, the kid's row glows for a few seconds, and a pop-up shows their points, the prayer,
  their rank this week (even if they're not in the top 10) and their streak. Pop-ups queue up if
  several kids scan quickly.
- **Stats bar** (this week): kids who came at least once, prayers recorded, and hours in the masjid
  (prayers × 15 minutes).

## Fajr streak

- The number of **Fajr prayers in a row**, on consecutive days. It continues across weeks.
- It breaks when a Fajr window ends without a scan from that kid.
- If the admin switches Fajr off for some days, streaks pause instead of breaking.
- Shown from 3 days as a flame, which changes colour as it grows:

| Days | Flame |
| --- | --- |
| 3+ | orange |
| 7+ | blue |
| 14+ | purple |
| 30+ | gold |

## Who can take part

- **Under 18 only.** The registration script gives no ID to anyone 18 or older, and kids who turn 18
  are deactivated automatically (their history is kept).
- **One card per kid.** Registering the same child again (same name and date of birth) resends the
  existing card instead of making a new one.
- Card sharing between kids isn't prevented. In practice, the kids keep each other honest.
