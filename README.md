# kunalm01.github.io

My portfolio site: plain HTML, CSS and JavaScript, with no dependencies, trackers or cookies.

- `site/` is what gets published by the Pages workflow.
- `tools/` holds the sources for the resume PDF and link preview image. Rebuild with `sh tools/build.sh` (macOS with Google Chrome).

Preview locally:

```bash
python3 -m http.server 4173 --bind 127.0.0.1 --directory site
```
