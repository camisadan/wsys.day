# wsys.day

Source for [https://wsys.day/](https://wsys.day/), a static personal website.

## Local development

The site has no build step or package installation. Serve the repository root so its
root-relative asset paths continue to work:

```sh
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Structure

- `index.html` and the top-level content directories contain the site pages.
- `static/` contains shared styles, scripts, fonts, and images.
- `Portfolio.json` and `accos.json` provide the project and accolade card data.
- `netcommands/` contains the terminal-style interface and its Flash content.

Flash playback loads Ruffle on demand from the official UNPKG CDN:
`https://unpkg.com/@ruffle-rs/ruffle`. Ruffle's JavaScript and WebAssembly
runtime are intentionally not vendored in this repository.
