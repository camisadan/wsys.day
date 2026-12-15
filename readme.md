# wsys.day

Source for [https://wsys.day/](https://wsys.day), a static personal website.

## Local development

The source remains plain HTML, CSS, JavaScript, and static assets. Serve the repository
root so root-relative asset paths continue to work:

```sh
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Production build

The production build minifies HTML, CSS, JavaScript, JSON, and the web manifest.
It also converts eligible JPEG and PNG images to WebP when the result is smaller,
and rewrites references to the optimized files. Favicons, social-preview images,
the custom cursor, fonts, PDFs, audio, and Flash assets retain their original formats.

Install the build dependencies and generate the deployable site:

```sh
npm install
npm run build
```

The optimized site is written to `dist/`. The source files are never modified.

GitHub Actions builds and deploys `dist/` to GitHub Pages whenever a commit reaches
`main`. It can also be started manually from the Actions tab.

For the first deployment, set **Settings → Pages → Build and deployment → Source**
to **GitHub Actions**.

## Structure

- `index.html` and the top-level content directories contain the site pages.
- `static/` contains shared styles, scripts, fonts, and images.
- `projects.json` and `accos.json` provide project and accolade card data.
- `netcommands/` contains the terminal-style interface and its Flash content.

Flash playback loads Ruffle on demand from the official UNPKG CDN:
`https://unpkg.com/@ruffle-rs/ruffle`. Ruffle's JavaScript and WebAssembly
runtime are intentionally not vendored in this repository.
