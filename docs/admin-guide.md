# Admin guide

For the masjid volunteers who run the leaderboard. Everything is done from a phone or laptop on the
masjid wifi, at **http://fajr-board.local/admin/** (your PC's name), or the PC's address, e.g.
`http://192.168.1.50/admin/`. Sign in with the admin PIN.

Kids are **never added here**: they come only from the registration form and sheet
([registration](registration.md)). To change a name or remove a kid, edit the sheet.

## First-time setup

### Prayer times

**Prayers** tab. For each prayer:

- **Time**: type the prayer time (the iqamah time works best). Update it when the times change.
- **Window**: minutes before and after the time when a scan counts. Default 15 before and 15 after.
- **Points**: Fajr 20, the others 10 by default.
- **On/off**: a prayer that is switched off earns no points. If Fajr is off for some days, Fajr
  streaks pause instead of breaking.
- **Jumu'ah** replaces Dhuhr on Fridays and has a fixed start and end time instead (default
  11:45–14:15), so it works with several Jumu'ah prayers. It counts once.

Windows can't overlap; the page tells you if they do.

### Banner

**Display → Banner**: upload a picture (best 2072 × 600 pixels, PNG or JPG, up to 5 MB), or use the
text banner with a title (e.g. the masjid's name) and a second line (e.g. the program's name).

### Screen rotation

**Display → Screen rotation**: if the monitor is mounted on its side but the picture shows sideways,
turn it 90° here. If it's upside down, pick the other direction. (You can also rotate the screen in
Ubuntu's **Settings → Displays**.)

### Night dimming and pop-ups

**Display**: the screen dims during the hours you choose (default 22:30–04:30). Scans still work;
the screen brightens while the pop-up shows. You can also set how long each scan pop-up stays up.

### Connect the registration sheet

**Kids → Sync settings**: paste the **sync link** and **sync key** from the sheet's
**Fajr Leaderboard → Show sync link & key** menu ([registration, step 5](registration.md#5-turn-on-the-sync-link-for-the-leaderboard-pc)).
Click **Test connection**, then **Save**. The kids list fills in.

After that the PC fetches the list **every 15 minutes** by itself. **Sync now** fetches it straight
away, for example right after a family registers at the door. The line under **Registration sync**
shows when it last synced and what changed.

Kids are matched by their ID. If you tested with a test sheet and then switch to the real one, the
points of the test kids pass to the real kids with the same IDs: switch before launch, or restore a
backup made before testing.

**No internet?** In the sheet, open the Kids tab, **File → Download → Comma-separated values (.csv)**,
and upload that file under **Kids**. It works the same as a sync.

## Everyday use

| Task | Where |
| --- | --- |
| Change prayer times | **Prayers** |
| See who is registered, their points and streaks | **Kids** (searchable) |
| A kid says their card doesn't work | **Kids**: are they listed and active? If they registered minutes ago, click **Sync now**. |
| Change a kid's name or remove a kid | In the Google Sheet (Kids tab), then **Sync now** |
| Resend a lost card | In the Google Sheet: **Fajr Leaderboard → Resend card for the selected kid** |
| See previous weeks' winners | **History** (top 10 per age group, per week) |
| Export to Excel | **Data → Export for Excel** (kids, or every scan) |
| Change the PIN | **Settings → Change PIN** |

## Backups

**Data → Download backup** saves one file with everything: kids, scans, prayer times, settings and
the PIN. **Do this regularly** (for example monthly) and keep the file somewhere safe, such as the
masjid's Google Drive. Kids' details are also in the Google Sheet, but **points and streaks exist
only on the kiosk PC and in your backups**.

**Data → Restore from backup** replaces all current data with a backup file, for example on a new
PC. A copy of the current data is saved on the PC first.

## Extra screens

Any TV or screen with a web browser on the masjid wifi can show the leaderboard in **landscape**:
open **http://fajr-board.local/board/** (or the PC's address followed by `/board/`) and make the
browser full screen. It updates live and shows the scan celebrations, but it can't accept scans and
never sees the kids' card IDs. Up to 20 extra screens.

## Good to know

- **Wrong PIN attempts** are slowed down, and the admin session signs out after a while of inactivity.
- **The kiosk screen itself** (`/kiosk/`) only works on the kiosk PC, so nobody on the wifi can fake
  scans. Use `/board/` for other screens.
- **Version:** shown at the bottom of the admin page. To update, see [updating](updating.md).
- **Lost PIN:** restore a backup with a known PIN, or ask someone with access to the PC to reset it
  (see [troubleshooting](troubleshooting.md#forgotten-admin-pin)).
