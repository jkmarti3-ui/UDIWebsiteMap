# UDI Website Audit Tool

Interactive dendrogram for auditing the University Design Institute website (udi.asu.edu). Pan/zoom canvas with a sidebar for notes and audit decisions (Keep / Revise / Merge / Remove).

## Files

| File | Purpose |
|------|---------|
| `index.html` | Page structure and DOM |
| `styles.css` | All styling (ASU brand colors + decision colors) |
| `urls.js` | Built-in list of URLs (fallback when no Google Sheet is connected) |
| `tree.js` | Tree-building logic + D3 dendrogram rendering |
| `app.js` | State management, init, sidebar, sync, export, events |

## Running it

**Important:** Don't double-click `index.html` to open it directly — browsers block fetching from Google Sheets when running from `file://`. You need a real local server or a hosted URL.

### Option 1: Local server (for development)
```bash
# from the project folder
python3 -m http.server 8000
# then open http://localhost:8000
```

Or with Node:
```bash
npx serve
```

### Option 2: Free hosting (for sharing)
Drag the whole folder onto **[Netlify Drop](https://app.netlify.com/drop)** — gives you a public URL in 10 seconds. Or use GitHub Pages, Vercel, etc.

## Google Sheet sync

1. In your Google Sheet → **File → Share → Publish to web**
2. Format: **Comma-separated values (.csv)**
3. Click Publish, copy the link
4. In the app, click **Sync sheet** in the top right and paste the link

After that, the app pulls fresh URLs from your sheet on every page load. Add a URL to the sheet → refresh the app → it appears in the tree.

**Note:** Sync only works when the app is served over `http://` or `https://`, not from `file://`.

## Updating the built-in URL list

If you don't want to use Google Sheets, just edit `urls.js` directly — replace the array with your URLs.

## Data persistence

All audit notes and decisions are stored in the browser's `localStorage` under the key `udi-audit-v3`. They persist across sessions on the same browser but won't transfer to other devices. Use the **Export** button to download a CSV backup.
