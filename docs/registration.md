# Registration setup (Google Form + Sheet)

About 15 minutes, once, in a web browser (any computer). You need a free Google account for the masjid, for example a new Gmail made just for this, so it doesn't depend on one volunteer's personal account. Parents do **not** need Google: they can use any email address, Outlook included.

What you end up with: a registration form for parents, a sheet with the list of kids, an automatic email with each child's ID and QR code, and a private read-only link the kiosk PC uses to fetch the list.

## 1. Make the sheet

1. Signed in to that Google account, open [sheets.new](https://sheets.new).
2. Name it **Fajr Leaderboard Registrations**.

## 2. Add the script

1. In the sheet, click **Extensions → Apps Script**.
2. Delete everything in `Code.gs`, then paste the whole of [`google/Code.gs`](../google/Code.gs) from this project. (On GitHub, open the file and use the **Copy raw file** button.)
3. Click **+** next to *Files* → **Script**, name it `Qr`, and paste the whole of [`google/Qr.gs`](../google/Qr.gs).
4. Click **Save** (💾). You don't need to edit the code.

## 3. Run Set up

1. Go back to the sheet and reload the page. A **Fajr Leaderboard** menu appears (it can take a few seconds).
2. Click **Fajr Leaderboard → 1. Set up form & automation**.
3. Google asks for permission the first time. Click **Continue**, pick the account, then **Advanced → Go to … (unsafe) → Allow**. ("Unsafe" only means Google hasn't reviewed your own script.)
4. Run **Set up** again if it stopped for the permission step.
5. Set up asks four questions, one at a time:

   | Setting | Example | Used for |
   | --- | --- | --- |
   | Masjid name | Al-Noor Masjid | The form title, the consent text and the emails |
   | Program name | Fajr Leaderboard | The form and the email subjects |
   | Email sender name | Al-Noor Masjid | The "from" name parents see (blank = the masjid name) |
   | Reply-to address | office@example.org | Where parents' replies go (blank = this Google account) |

   You can change them any time with **Fajr Leaderboard → Settings**. They are kept when you paste a newer version of the script.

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
5. Back in the sheet, click **Fajr Leaderboard → Show sync link & key** for the key. Enter the link and key on the leaderboard admin page: **Kids → Sync settings** (see the [admin guide](admin-guide.md#connect-the-registration-sheet)).

"Anyone" is safe here: the link returns nothing without the secret key, and even with it it can only *read* the list. It can't change the sheet or send email.

## Everyday use

- **Change a name, date of birth or email:** edit the row in **Kids**. The leaderboard picks it up at the next sync.
- **Remove a kid:** delete their row in **Kids**. The leaderboard deactivates them and keeps their history.
- **Parent lost the email:** click the kid's row in **Kids**, then **Fajr Leaderboard → Resend card for the selected kid**. A parent can also just fill in the form again: the same child (same name and date of birth) gets their existing card resent to the email on file.
- **Something went wrong:** check the **Log** tab first.
- **Key leaked:** **Fajr Leaderboard → Make a new sync key**, then enter the new key on the leaderboard admin page.

## Good to know

- **Form header picture:** in the form, click the palette icon → **Header → Choose image** to add a banner. [`docs/images/form-header-1600x400.png`](images/form-header-1600x400.png) is an example in the right size (1600 × 400), made for the first masjid; replace the name with yours.

- **Email limit:** a free Google account can send about 100 emails a day. If more parents than that register in one day, the extra kids are still registered; the Log says "email FAILED", and you can resend their cards the next day.
- **If you edit the form:** don't rename the questions. The script finds the answers by their titles.
- **18 or older:** no ID is given, and the parent gets a short email explaining the program is for under-18s.
- **Changing the wording:** the form is created once by Set up. To change its title or questions' help text later, edit the form directly (Form link → ⋮ → Edit), but keep the question titles.
- **Updating the script:** when a new release changes `google/Code.gs` or `google/Qr.gs` (the [changelog](../CHANGELOG.md) says so), paste the new files over the old ones and click Save. Then click **Deploy → Manage deployments → ✏️ (edit) → Version: New version → Deploy**, so the sync link runs the new code too (the link itself stays the same). Settings, the sync key and the IDs are kept.
