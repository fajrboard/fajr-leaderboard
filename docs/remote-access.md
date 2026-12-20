# Remote access (optional)

[Tailscale](https://tailscale.com) is a free private network: once the kiosk PC and your own devices
join it, you can reach the PC from anywhere, as if you were on the masjid wifi. Use it to update the
app or check the PC from home.

- **Nothing changes on the masjid's router.** No ports are opened; the PC connects out to Tailscale,
  like a phone app does.
- **Works from** Windows, Mac, Linux, iPhone and Android (install the Tailscale app).
- **Free** for personal use (at the time of writing: up to 3 users and 100 devices).
- Without it, everything still works; you just update while on the masjid's network.

## Set up

1. **Make a Tailscale account** at [tailscale.com](https://tailscale.com). Use the masjid's Google
   account (the one that owns the registration sheet), so access stays with the masjid rather than
   one volunteer.
2. **On the kiosk PC** (Terminal, or [over SSH](install-kiosk.md#remote-login-ssh)), run:

   ```bash
   sudo bash /opt/fajr-leaderboard/deploy/setup-tailscale.sh fajr-noor
   ```

   `fajr-noor` is the name the PC gets in Tailscale; pick one per masjid. The script installs
   Tailscale from its official Ubuntu repository and prints a **login link**.
3. Open the link on any device and sign in with the Tailscale account. The PC appears in the
   [Tailscale admin console](https://login.tailscale.com/admin/machines).
4. In the admin console, open the PC's **⋯** menu and choose **Disable key expiry**. Otherwise the
   PC drops off the network after about 6 months.
5. **On your own computer or phone**, install the Tailscale app and sign in with the same account.

## Use it

With Tailscale connected on your device:

- Admin page: `http://fajr-noor/admin/` (the Tailscale name).
- Updates: `ssh kiosk@fajr-noor`, then `sudo fajr-update` (see [updating](updating.md)).

## Several masjids

Each kiosk PC joins the same Tailscale account with its own name (`fajr-noor`, `fajr-huda`, …). The
admin console lists them all.

## If it doesn't connect

Some networks block VPN-like traffic. Tailscale usually still gets through, but if it doesn't, update
on site over the masjid wifi instead. Nothing else depends on Tailscale.

Volunteers who should have access can be invited to the Tailscale account, or given access to the
masjid's Google account. Remove access when someone steps back.
