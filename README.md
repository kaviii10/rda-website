# Royal Doors Australia: website and admin

A simple door catalogue in the style Bala asked for: product range on the left, door cards, a page for each door, a quote list, and an **Our work** page of real orders. No prices shown, no animations.

## How it works

- **Website:** https://kaviii10.github.io/rda-website/ (GitHub Pages, free). Every push to `main` republishes it (`.github/workflows/pages.yml` runs `build_site.py`).
- **Bala's admin:** https://kaviii10.github.io/rda-website/admin/ . Works on a phone. Log in with the business email. Changes show on the website straight away.
- **Data:** Supabase, free plan (project `zlxjnkdacriaiysuduqj`). It holds the doors, ranges, timbers, Our work photos, business details, customer enquiries and the last 50 versions (History). Photos go to the `photos` storage bucket, made smaller on the phone first.
- **Security:** anyone can read the catalogue and send an enquiry. Only the logins listed in `admins` (by user id), signed in with their password, can change anything or read enquiries; a sign-in hook refuses any other kind of session for them. Builders see only their own orders, through checked functions. `supabase/setup.sql` is the original base: on a live database run only the files in `supabase/migrations/` (in date order). setup.sql stops itself if the newer rules are already there.
- `supabase/config.json` holds the project address and the **publishable** key. That key is meant to be public; the rules above decide what it can do. Never put the *secret* or *service_role* key in this repo.

## What Bala can do in the admin

| Page | What it does |
|---|---|
| **Orders** | Every quote request and message from the website, with the doors, sizes and timbers. Move each one through *New → Quoted → Ordered → Being made → Ready → Delivered* (or *Closed*), add a due date and private notes, and see its timeline. Tabs show how many are at each step; overdue ones are flagged. Search by name, phone, suburb or door. |
| **Quotes** | From an order tap *Make a quote*: the doors are filled in, he types the prices (ex GST), delivery and notes, and it works out GST and the total. *Print or save as PDF* makes the quote to send; *Email it* opens an email to the customer with a summary. Saving marks a new order as Quoted. |
| **Customers** | Everyone who has sent an enquiry, grouped by phone number, with how many orders and how much was won. Tap a name to see all their orders. |
| **Numbers** | Open orders, waiting for a reply, overdue, won this year, open quotes, win rate, enquiries per week, doors asked for most, top suburbs. |
| **Phone alerts** | On the Orders page: *Turn on alerts* on each phone or computer. A new enquiry then pops up as a notification. On iPhone the admin must be added to the Home Screen first and opened from there. *Send a test alert* checks it. |
| **Doors** | Add, change or delete a door: code, name, range (or a new range typed right there), type (hinged, pivot, sliding… or his own), description, sizes, timbers (or a new timber typed there), glass, extra details (*label \| value* lines such as *Fire rating \| 30 minutes*, shown under Specifications), stock label (*In stock*, *Made to order*, *Currently unavailable*), price, main photo plus up to 8 more photos, Most popular / New / Hide. |
| **Our work** | Upload photos of real orders from the phone camera, with a caption, the door and a date. They show on *Our work* and on that door's page. The computer renders are marked “Render”; tick the box to remove them when the first real photos go up. |
| **Business details** | Phone, email, address, hours, ABN, lead time, warranty, banner text and photo, quote validity and the notes printed on every quote, About/Delivery/Terms/Trade text, resellers. |
| **Ranges, Timbers** | Rename or add ranges and timbers. |
| **History** | Every save keeps the version before it. Restore one to undo a mistake. |
| **Password** | Change the admin password. |

**First login:** Bala logs in with `royaldoorsaustralia@hotmail.com` and the temporary password he was given. The admin makes him choose his own password, then shows a **recovery code** (like `ABCD-EFGH-JKLM-NPQR`) once. He keeps it (screenshot or paper).

**Forgot password:** on the login page tap *Forgot your password?*, then type the email, the recovery code and a new password. The code works once; the admin then gives a new one. Five wrong codes lock resets for an hour. If the code is lost too, the site manager sets a new temporary password (Supabase admin API: `PUT /auth/v1/admin/users/<id>` with `{"password": "...", "user_metadata": {"must_change_password": true}}`). The admin's *Password* page can also make a new recovery code.

**Code app (optional, recommended):** on *Password & code app*, Bala can turn on an authenticator app (Google or Microsoft Authenticator). Then every login asks for the password and the 6-digit code, and the database treats the session as admin only after the code (`supabase/migrations/2026-12-22-authenticator.sql`). Resetting the password with the recovery code also turns the code app off, so a lost phone never locks him out. Passwords need at least 12 characters.

**Add to Home Screen:** open the admin on the phone, then Share → *Add to Home Screen* (iPhone) or ⋮ → *Add to Home screen* (Android). It gets the rda icon and opens like an app.

**Christmas theme:** from 1 December to 6 January the site shows a festive bar and a picture of a kid opening an RDA door (under the product range; on phones, on the home page). *Business details → Christmas theme* sets it to automatic, always on, or off, and changes the message.

**How alerts work:** when an enquiry is saved, the database calls the `notify-new` Edge Function (with a secret key kept in `private.secrets`), which sends a web push to every device that turned alerts on. Setup on a new project: deploy `supabase/functions/notify-new` with JWT checking off, set the function secrets `NOTIFY_KEY` (same value as `private.secrets.notify_key`), `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT` and `ADMIN_URL`, put `VAPID_PUBLIC` in `supabase/config.json` as `vapid_public`, and run `update private.secrets set notify_url = 'https://<project>.supabase.co/functions/v1/notify-new';`.

**Email alerts to Outlook (optional, free):** make a free account at resend.com **using Bala's own email address**, create an API key, and save it as the function secret `RESEND_API_KEY`, plus `ALERT_EMAIL` = that same address. Each new enquiry then also arrives as an email in his Outlook inbox. (Emailing customers directly from the website needs a verified domain such as royaldoors.com.au; until then quotes go out as a PDF from his own email.)

**Adding another admin** (for example a staff member): in Supabase, go to *Authentication → Users → Add user* (tick *Auto confirm*), then in the *SQL editor* run `insert into public.admins (email, user_id) select email, id from auth.users where email = 'their@email';`. Admin rights belong to that exact login and only work when it signs in with its password (never through Google or an email code). Deleting the user removes them from the admins too.

**Free plan notes:** about 1 GB of photos (thousands of order photos) and 5 GB of downloads a month. Free projects pause after a week with no activity, so `.github/workflows/keepalive.yml` reads the catalogue every 3 days (and keeps itself switched on). If it ever pauses anyway, open the Supabase dashboard and press *Restore*; meanwhile visitors still see the last copy their browser saved. The project is in Ireland (eu-west-1): fine for this site; moving to Sydney would mean a new project.

## Security

- Database rules (`supabase/setup.sql`, then `supabase/migrations/`): the public can only read the catalogue and send enquiries; admins (logins bound in `admins`, password sign-in only) do everything else; builders reach only their own orders through the `acct_*` functions. Column rights stop the public seeing who saved last or setting fields like `done`.
- Spam limit: 5 enquiries per sender per 10 minutes, 60 in total.
- Sign-ups are off. Password reset uses a one-time recovery code (stored as a bcrypt hash) through the `reset-password` Edge Function (`supabase/functions/`), with lockout after 5 wrong tries.
- Pages carry a Content Security Policy (only this site's own scripts; only Supabase is contacted), and the admin refuses to run inside another site's frame.
- Supabase's security advisor reports no problems beyond expected notes. Leaked-password checking needs the paid plan.

## The offline version (no Supabase)

`rda.py` is the same catalogue with its own admin that runs on one computer or any Python host (no Supabase needed). It reads `data/catalogue.json`. The rest of this file is about that version.

## Try it on a computer

1. Install Python 3 if the computer does not have it (python.org, free). Macs usually have it already.
2. Double-click:
   - **Mac:** `Start RDA website.command`. If the Mac blocks it, right-click it, choose Open, then Open again.
   - **Windows:** `Start RDA website (Windows).bat`
3. The website opens in the browser at http://localhost:8000. Keep the black window open while you use it.
4. The admin is at **http://localhost:8000/admin**. The first time, it asks you to choose a password.

## What Bala can do in the admin

| Page | What it does |
|---|---|
| **Doors** | Add a door, change one, or delete it. For each door you set the code, name, range, description, sizes (one per line), timbers, glass and an optional price (empty shows “Price on request”). You can upload a photo and tick *Most popular*, *New* or *Hide*. |
| **Our work** | Upload photos of real orders straight from the phone camera, add a caption and the door it is, and they show on the *Our work* page and on that door's page. The computer renders that are there now are marked “Render”. Tick *Remove the computer renders* when the first real photos go up. |
| **Ranges** | Rename the ranges (Premium Entrance, Entrance, Interior) or add a new one. |
| **Timbers** | Change the timber list and swatches. |
| **Business details** | Phone, email, address, hours, lead time, warranty, and the text of the About, Delivery, Terms and Trade pages, plus the reseller list. |
| **Enquiries** | Every message and quote request sent from the website. Each quote shows the doors, sizes and timbers the customer picked. |
| **Password** | Change the admin password. |

Big phone photos are made smaller automatically. Every save keeps a backup copy in `data/backups/` (the last 20), so a mistake can be undone.

## Preview on GitHub Pages

Each push to `main` rebuilds the public pages onto the `gh-pages` branch, which GitHub serves at **https://kaviii10.github.io/rda-website/** (see `.github/workflows/pages.yml`). That copy has no admin: the quote and contact forms open an email instead. It is marked *noindex* so Google does not list it next to royaldoors.com.au. Remove `--noindex` from the workflow when it becomes the real site.

**Search engines.** Every address is built with its own title, description, canonical address and link preview, plus structured data (the business on the home and contact pages, each door as a product with breadcrumbs, each range as a list) and `sitemap.xml`. All of it comes from `data/catalogue.json`. `--origin` gives the full web address for those links. On launch day on royaldoors.com.au: build with `--base "" --origin https://royaldoors.com.au` and no `--noindex` (this also writes `robots.txt`), add the `CNAME`, then submit the sitemap in Google Search Console.

## Putting it online (so the admin works from the phone)

While the website runs on one computer, only that computer can use it. To update doors from the phone at a job, the website must run on a web host. Two easy options:

- **PythonAnywhere** (pythonanywhere.com): upload this folder, make a “Manual configuration” web app, and in its WSGI file write `import sys; sys.path.insert(0, '/home/YOURNAME/rda-site'); from rda import application`. Add a static files mapping: `/static/` → `/home/YOURNAME/rda-site/static`. In a Bash console, run `python3 rda.py --set-password` once.
- **Any VPS** or host that runs Python: `python3 rda.py --public --port 8000` behind HTTPS, or any WSGI server pointed at `rda:application`.

Then point the domain (e.g. royaldoors.com.au) at the host. Always use **https** for the admin.

**Plain website only, with no admin online:** `python3 rda.py --export site-export` writes the public pages as ordinary files that any web host can serve. In that copy, the quote and contact forms open an email to the address in Business details. To change it later, run the admin on the computer, then export and upload again.

**Emails for new enquiries (optional):** fill in the SMTP boxes in *Business details* (for Hotmail/Outlook: `smtp-mail.outlook.com:587`, the email address and its password or app password). Enquiries are always saved under *Enquiries* either way.

## Files

- `rda.py`: the whole program. It uses only standard Python; Pillow (`pip install pillow`) is used to shrink photos if it is installed.
- `data/catalogue.json`: all doors, timbers, photos and text. This is what the admin edits.
- `data/admin.json`: the hashed admin password. Created on first use. Never share it.
- `data/enquiries.json`: messages from customers.
- `static/`: styles, script, and the starting photos.
- `uploads/`: photos uploaded in the admin.

**Back up** the `data/` and `uploads/` folders now and then. They hold everything Bala has changed.

## About the starting content

- The door photos and timber swatches are Royal Doors Australia's own, from royaldoors.com.au.
- **RDA SDA1** and **RDA 4P** use computer illustrations, labelled “Illustration” on their pages. Upload real photos in the admin, then clear the photo note.
- The *Our work* pictures are computer renders, labelled “Render”, until real order photos replace them.
- Opening hours and ABN are empty, so they stay hidden. Fill them in under *Business details*. Check that the reseller list is still current.
