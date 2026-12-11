# Registration setup (Google Form + Sheet)

About 15 minutes, once. You need a free Google account for the masjid (for example a new Gmail made just for this). Parents do **not** need Google: they can use any email address, Outlook included.

## 1. Make the sheet

1. Signed in to that Google account, open [sheets.new](https://sheets.new).
2. Name it **Fajr Stars Registrations**.

## 2. Add the script

1. In the sheet, click **Extensions → Apps Script**.
2. Delete everything in `Code.gs`, then paste the whole of [`Code.gs`](Code.gs) from this folder.
3. Click **+** next to *Files* → **Script**, name it `Qr`, and paste the whole of [`Qr.gs`](Qr.gs).
4. In `Code.gs`, near the top, set `REPLY_TO` to the address that should get parents' replies (for example your Outlook address). Leave it `''` to get replies in the Google account.
5. Click **Save** (💾).

## 3. Run Set up

1. Go back to the sheet and reload the page. A **Fajr Stars** menu appears (it can take a few seconds).
2. Click **Fajr Stars → 1. Set up form & automation**.
3. Google asks for permission the first time. Click **Continue**, pick the account, then **Advanced → Go to … (unsafe) → Allow**. ("Unsafe" only means Google hasn't reviewed your own script.)
4. Run **Set up** again if it stopped for the permission step.

The sheet now has:

| Tab | What it is |
| --- | --- |
| **Form Responses 1** | Every form answer, exactly as submitted. Don't edit. |
| **Kids** | The registered kids with their IDs. **This is the list the leaderboard uses.** |
| **Log** | One line per action: registered, card resent, not eligible, email failed… |

The setup message shows the **form link** for parents.

## 4. Test it

1. Open the form link and register a test child with **your own** email.
2. Within a minute: a row with `FL-0001` appears in **Kids**, a line appears in **Log**, and the email with the QR code arrives.
3. Delete the test row from **Kids** when you're done. (IDs are never reused, so the first real child will be `FL-0002`.)

## 5. Turn on the sync link (for the leaderboard PC)

1. In Apps Script, click **Deploy → New deployment**.
2. Click the ⚙ next to *Select type* → **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy** and allow access if asked.
4. Copy the **Web app URL** shown (it ends in `/exec`). You can find it again any time under **Deploy → Manage deployments**. If it contains `/u/1/` (several Google accounts signed in), the leaderboard removes that part for you.
5. Back in the sheet, click **Fajr Stars → Show sync link & key** for the key. Enter the link and key on the leaderboard admin page: **Kids → Sync settings**.

"Anyone" is safe here: the link returns nothing without the secret key, and even with it it can only *read* the list. It can't change the sheet or send email.

## Everyday use

- **Change a name, date of birth or email:** edit the row in **Kids**. The leaderboard picks it up at the next sync.
- **Remove a kid:** delete their row in **Kids**. The leaderboard deactivates them and keeps their history.
- **Parent lost the email:** click the kid's row in **Kids**, then **Fajr Stars → Resend card for the selected kid**. A parent can also just fill in the form again: the same child (same name and date of birth) gets their existing card resent to the email on file.
- **Something went wrong:** check the **Log** tab first.
- **Key leaked:** **Fajr Stars → Make a new sync key**, then enter the new key on the leaderboard admin page.

## Good to know

- **Email limit:** a free Google account can send about 100 emails a day. If more parents than that register in one day, the extra kids are still registered; the Log says "email FAILED", and you can resend their cards the next day.
- **If you edit the form:** don't rename the questions. The script finds the answers by their titles.
- **18 or older:** no ID is given, and the parent gets a short email explaining the program is for under-18s.
