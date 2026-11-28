# Quick Start

## Install & Run

### Option 1: Simple HTTP Server (Recommended)
From the repo root:
```bash
python3 -m http.server 8000
```
Then open http://localhost:8000 in your browser.

### Option 2: Direct File Access
Open `index.html` directly in your browser (file → open, or drag/drop the file).
- Works due to vanilla JS (no module imports that require CORS)
- No build step needed

### Option 3: Other Servers
Any static file server works:
```bash
# Using Node.js http-server (if installed)
npx http-server .

# Using PHP
php -S localhost:8000

# Using Ruby
ruby -run -ehttpd . -p8000
```

## What You Get

1. **Base64 Encoder/Decoder** - Encode text to Base64 or decode Base64 back to text
2. **JSON Viewer** - Paste JSON → interactive collapsible tree with syntax highlighting
3. **JSON Transformer** - Format, minify, sort, extract (JSONPath), convert case, escape/unescape, CSV conversion
4. **Python → JSON** - Convert Python literals (dicts, lists, tuples, etc.) to JSON
5. **Date & Time** - Epoch ⇄ date conversion, add/subtract durations, difference between two dates
6. **Image Annotator** - Paste a screenshot, draw boxes/arrows/text, move or re-edit them with Select, copy or download the PNG
7. **OCR** - Paste an image, drag a box around some text (or OCR the whole image), copy the extracted text

## Try It Now

### Example 1: Encode/Decode Base64 (with URL-Safe Mode)
1. Click **Base64** tab
2. Paste: `Hello, DevTools! 🚀`
3. Select **Standard** mode (default)
4. Click **Encode**
5. See: `SGVsbG8sIERldlRvb2xzISDwn5qK`
6. For URL-safe: select **URL-Safe** mode and encode again
7. See: Different format without `+/=` characters (ideal for URLs)
8. Click **Decode** to get back the original text

### Example 2: JSON Viewer
1. Click **JSON Viewer** tab
2. Paste:
   ```json
   {
     "users": [
       {"id": 1, "name": "Alice", "active": true},
       {"id": 2, "name": "Bob", "active": false}
     ]
   }
   ```
3. Click the arrow next to `users` to collapse/expand

### Example 3: Extract Data with JSONPath
1. Click **JSON Transformer** tab
2. Paste the same JSON above into the input
3. In the "JSONPath Query" field, type: `$.users[*].name`
4. Results appear as you type (or press Enter): `["Alice", "Bob"]`
5. Try a filter: `$.users[?(@.age > 25)].name`, or switch the dropdown to **Paths** to see where each match lives

### Example 4: Python to JSON
1. Click **Python → JSON** tab
2. Paste:
   ```python
   {'name': 'Alice', 'tags': ('python', 'json'), 'active': True}
   ```
3. See it convert automatically to:
   ```json
   {
     "name": "Alice",
     "tags": ["python", "json"],
     "active": true
   }
   ```

### Example 5: Epoch and date math
1. Click **Date & Time** tab
2. Paste `1730000000` into **Epoch ⇄ Date**: it's read as seconds and shown as ISO, local time, relative time and more
3. Paste `2026-10-29T14:30:00Z` instead to go the other way and get the epoch values
4. In **Add / Subtract**, set start `2024-01-31` and Months `1`, which gives Feb 29, 2024 (the day is clamped to the end of the month)
5. In **Difference**, set From `2026-01-01` and To `2026-12-25` to see the calendar breakdown, totals and business days

### Example 6: OCR
1. Click **OCR** tab
2. Take a screenshot of some text and press Cmd/Ctrl+V
3. Drag a box around a paragraph: the text appears on the right (the first run takes a few seconds to download the PaddleOCR model, ~30 MB; it's saved in the browser, so later visits skip the download)
4. Click **Copy**, or **OCR whole image** to read everything
5. For Arabic, Cyrillic, Korean or Hindi text, switch **Engine** to **Tesseract** and pick the language

## Features

- ✅ **Fully client-side** - no server processing, all data stays local
- ✅ **No build step** - pure HTML/CSS/JS, works immediately
- ✅ **No dependencies to install** - only Tailwind CSS, JSONPath-Plus and the OCR engines (PaddleOCR.js, Tesseract.js) from a CDN (everything else is vanilla)
- ✅ **Dark mode** - automatically follows system preference
- ✅ **Persistent state** - remembers which tool you were using
- ✅ **Works offline** - except for the Tailwind CDN script load

## Documentation

- **Full feature docs**: See [README.md](../README.md)
- **Detailed test cases**: See [TESTING.md](TESTING.md)
- **JSONPath syntax**: See [README.md#jsonpath-query](../README.md#jsonpath-query)
- **Key case conversion**: See [README.md#key-case-conversion](../README.md#key-case-conversion)
- **All docs**: See [docs/README.md](README.md)

## Browser Support

Requires a modern browser (Chrome 90+, Firefox 88+, Safari 14+, Edge 90+).

## Troubleshooting

**"Failed to load" errors in console?**
- Make sure you're serving via HTTP (not opening as `file://`) OR that Tailwind CDN is accessible
- Try using a simple server: `python3 -m http.server 8000`

**Dark mode isn't working?**
- It should follow your OS settings automatically
- In Chrome DevTools, toggle: F12 → Rendering → "Emulate CSS media feature prefers-color-scheme"

**Data seems to disappear after reload?**
- Each tool has its own textarea — the JSON Viewer's input doesn't persist to localStorage (by design)
- The only persistent state is which tool tab you had selected

## What's Next?

- Edit JSON in real-time with the Transformer
- Normalize key naming conventions across JSON documents
- Convert CSV data to/from JSON
- Parse Python data structures without running Python

Enjoy! 🚀
