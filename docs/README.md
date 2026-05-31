# Docs assets

Drop README screenshots / demo media here, then uncomment the **Screenshots**
block at the top of the root `README.md`.

## Shot list (suggested)

| File | What to capture | Notes |
| --- | --- | --- |
| `screenshot-map.png` | The map with markers + the filter bar open | The hero shot — show the US (or DE) view with several providers visible |
| `screenshot-compare.png` | Comparison modal **or** latency lines drawn between 2-3 selected datacenters | Shows the compare/latency feature |
| `demo.gif` | 8-15s loop: search → select → filter → compare/latency | Keep it small (< ~8 MB); use a short, looping capture |

## Capturing

```bash
npm run dev      # http://localhost:3000  (needs NEXT_PUBLIC_MAPBOX_TOKEN in .env.local)
```

- Stills: OS screenshot tool, or a browser device-toolbar capture for a clean viewport.
- GIF: [Kap](https://getkap.co) (macOS), [ScreenToGif](https://www.screentogif.com) (Windows),
  or `peek` / `wf-recorder` (Linux). Export at a modest width (~1200px) to keep the file small.

Recommended viewport for stills: ~1440×900 (or 2× for retina crispness).
