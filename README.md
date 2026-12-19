# Royal Doors Australia: website and admin

A simple door catalogue in the style Bala asked for: product range on the left, door cards, a page for each door and a quote list. There are no prices and no animations. It also has an **admin** where Bala can add, change and remove doors and upload photos of real orders himself, with no coding.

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
