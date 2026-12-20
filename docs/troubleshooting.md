# Troubleshooting

Commands below are typed on the kiosk PC (Terminal) or [over SSH](install-kiosk.md#remote-login-ssh).

## The kiosk screen

**Black or empty screen after starting.** Wait a minute: the PC signs in, then Chromium starts. If it
stays black, check the server and restart the kiosk browser:

```bash
systemctl status fajr-leaderboard        # should say "active (running)"
systemctl --user restart fajr-kiosk      # as the kiosk user, in its desktop session
```

Firefox's kiosk mode showed a black screen on the tested PC, which is why Chromium is used.

**The leaderboard shows no kids.** Either no kid has scanned this week yet (the boards fill as kids
scan), or the sheet isn't connected: check **Kids → Registration sync** on the admin page.

**A window covers the leaderboard** (updates, crash report). `sudo fajr-update --force` removes those
programs again. Updates still install by themselves at night.

**Sideways or upside down.** Admin page → **Display → Screen rotation**, or Ubuntu's
**Settings → Displays**.

**The screen is dark at night.** That's night dimming (admin page → **Display**). It's also dark for
about a minute at 02:00 while the PC restarts.

## The scanner

**Nothing happens when a card is scanned.** Test the scanner in a text editor on any computer (see
[hardware](hardware.md#the-scanner)): it must type the ID and press Enter. Common fixes: USB keyboard
(HID) mode, US keyboard layout, Enter suffix on. A wireless scanner may need charging, or its USB
dongle plugged into the kiosk PC.

**"Card not recognized".** The kid isn't in the kiosk's list: they registered after the last sync
(click **Sync now** on the admin page), their row in the sheet has a problem (see the admin page's
sync line), or they were removed or turned 18.

**"No prayer window right now".** The scan was outside every window. Check the prayer times and
windows on the admin page, and that the PC's clock and time zone are right.

**A card scans twice.** The second scan in the same window is ignored anyway. A "same-code delay"
setting on the scanner avoids the double beep.

## Sync with the Google Sheet

The admin page's **Kids → Registration sync** line shows the last result. Common messages:

| Message | Fix |
| --- | --- |
| Sync link not found | Copy the **Web app URL** again from Apps Script → **Deploy → Manage deployments** (it ends in `/exec`) |
| The link did not return the kids list | Check the link, and that the web app is deployed with **Who has access: Anyone** |
| The sync key is wrong | Copy the key again from **Fajr Leaderboard → Show sync link & key** |
| Could not reach the sheet / took too long | Check the PC's internet. It retries every 15 minutes; scanning keeps working meanwhile |
| A row: missing or invalid ID, name missing… | Fix the listed rows in the Kids tab (missing ID, name or date of birth, or an ID used twice) |

If the sheet ever comes back empty, the kiosk changes nothing, so a broken sheet can't wipe the boards.

## Finding the PC on the network

**`fajr-board.local` doesn't open.** Some phones, routers and guest networks don't support `.local`
names. Use the PC's IP address instead (on the PC: **Settings → Wi-Fi → ⚙**, or `hostname -I`). Ask
the router's manager for a **DHCP reservation** so the address never changes.

**Can't reach the admin page at all.** The device must be on the same network as the PC (not a guest
network that isolates devices). The PC's firewall only allows local networks.

## Updating

**`fajr-update` says it can't get the latest release.** Check the PC's internet connection
(`ping -c 3 github.com`). You can also download the release file on another computer and use
`sudo fajr-update --file …` (see [updating](updating.md)).

**Something went wrong after an update.** Go back to the previous version, e.g.
`sudo fajr-update v0.9.1`. Data is never changed by updates.

## Forgotten admin PIN

Remove the PIN (kids, points and settings are kept):

```bash
sudo -u fajr node /opt/fajr-leaderboard/scripts/reset-pin.js
```

Then create a new PIN on the PC itself at http://localhost/admin/, or over SSH as described in
[installing](install-kiosk.md#create-the-pin-from-another-computer).

## Logs

```bash
journalctl -u fajr-leaderboard -n 100     # server log
cat /var/lib/fajr/versions.log            # updates installed
systemctl list-timers | grep -E 'fajr|apt'  # night-time maintenance
```

Still stuck? Open an issue on GitHub (choose "Help setting up"), and leave out kids' names, keys and
passwords.
