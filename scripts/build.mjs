import { readdir, readFile, writeFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { minify as minifyHTML } from "html-minifier-terser";
import { transform as transformCSS } from "lightningcss";
import { minify as minifyJS } from "terser";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist");

const SKIP_DIRECTORIES = new Set([
    ".git",
    ".github",
    ".vscode",
    "node_modules",
    "dist",
    "scripts"
]);

const SKIP_FILES = new Set([
    ".gitignore",
    "package.json",
    "package-lock.json",
    "readme.md",
    "meta/meta-main.af"
]);

const KEEP_RASTER_FILES = new Set([
    "android-chrome-192x192.png",
    "android-chrome-512x512.png",
    "apple-touch-icon.png",
    "favicon-16x16.png",
    "favicon-32x32.png",
    "meta/meta.png",
    "static/cursor.png"
]);

const TEXT_EXTENSIONS = new Set([
    ".html",
    ".css",
    ".js",
    ".json",
    ".webmanifest",
    ".txt",
    ".xml",
    ".svg"
]);

const toPosix = value => value.split(path.sep).join("/");
const extension = value => path.extname(value).toLowerCase();
const formatBytes = value => {
    if (value < 1024) return value + " B";
    if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KB";
    return (value / (1024 * 1024)).toFixed(2) + " MB";
};

async function collectFiles(directory = ROOT, relativeDirectory = "") {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];

    for (const entry of entries) {
        const relative = toPosix(path.join(relativeDirectory, entry.name));

        if (entry.isDirectory()) {
            if (SKIP_DIRECTORIES.has(entry.name)) continue;
            files.push(...await collectFiles(
                path.join(directory, entry.name),
                relative
            ));
            continue;
        }

        if (entry.isSymbolicLink()) {
            throw new Error("Symlinks are not supported in the Pages artifact: " + relative);
        }

        if (!entry.isFile()) continue;
        if (SKIP_FILES.has(relative.toLowerCase())) continue;

        files.push({
            relative,
            absolute: path.join(directory, entry.name)
        });
    }

    return files;
}

function buildImageNameMap(files) {
    const byName = new Map();

    for (const file of files) {
        const ext = extension(file.relative);
        if (![".jpg", ".jpeg", ".png"].includes(ext)) continue;

        const name = path.basename(file.relative).toLowerCase();
        const paths = byName.get(name) ?? [];
        paths.push(file.relative);
        byName.set(name, paths);
    }

    return new Map(
        [...byName]
            .filter(([, paths]) => paths.length === 1)
            .map(([name, paths]) => [name, paths[0]])
    );
}

async function optimizeRaster(file, sourceSize) {
    const relative = file.relative;
    const ext = extension(relative);

    if (![".jpg", ".jpeg", ".png"].includes(ext)) return null;
    if (KEEP_RASTER_FILES.has(relative.toLowerCase())) return null;

    let pipeline = sharp(file.absolute, { failOn: "error" });

    if (ext === ".jpg" || ext === ".jpeg") {
        pipeline = pipeline
            .rotate()
            .resize({
                width: 2560,
                height: 2560,
                fit: "inside",
                withoutEnlargement: true
            })
            .webp({
                quality: 82,
                effort: 6,
                smartSubsample: true
            });
    } else {
        pipeline = pipeline.webp({
            lossless: true,
            effort: 6,
            alphaQuality: 100
        });
    }

    const optimized = await pipeline.toBuffer();

    if (optimized.byteLength >= sourceSize) return null;

    const outputRelative = relative.replace(/\.(?:jpe?g|png)$/i, ".webp");
    const outputPath = path.join(OUT, outputRelative);

    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, optimized);

    return {
        originalName: path.basename(relative).toLowerCase(),
        outputName: path.basename(outputRelative),
        bytes: optimized.byteLength
    };
}

function rewriteImageReferences(content, replacements) {
    let result = content;

    for (const [originalName, outputName] of replacements) {
                const escaped = originalName.replaceAll(".", "\\.");
        result = result.replace(new RegExp(escaped, "gi"), outputName);
    }

    return result;
}

async function processTextFile(file, replacements) {
    let content = await readFile(file.absolute, "utf8");
    content = rewriteImageReferences(content, replacements);

    switch (extension(file.relative)) {
        case ".html":
            // Repair a stray legacy attribute in older navigation pages.
            content = content.replace(/(target="_blank")\s+vitae"/g, "$1");

            try {
                content = await minifyHTML(content, {
                    collapseWhitespace: true,
                    conservativeCollapse: true,
                    removeComments: true,
                    removeRedundantAttributes: true,
                    removeScriptTypeAttributes: true,
                    removeStyleLinkTypeAttributes: true,
                    collapseBooleanAttributes: true,
                    useShortDoctype: true,
                    sortAttributes: true,
                    sortClassName: true,
                    minifyCSS: true,
                    minifyJS: true
                });
            } catch (error) {
                console.warn("Skipping HTML minification for " + file.relative + ": " + error.message);
            }
            break;

        case ".css":
            content = transformCSS({
                filename: file.relative,
                code: Buffer.from(content),
                minify: true
            }).code.toString();
            break;

        case ".js": {
            const result = await minifyJS(content, {
                compress: { passes: 2 },
                mangle: true,
                format: { comments: false }
            });

            if (!result.code) {
                throw new Error("JavaScript minification produced no output: " + file.relative);
            }

            content = result.code;
            break;
        }

        case ".json":
        case ".webmanifest":
            content = JSON.stringify(JSON.parse(content));
            break;
    }

    const outputPath = path.join(OUT, file.relative);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, content);
    return Buffer.byteLength(content);
}

async function main() {
    if (!(await stat(path.join(ROOT, "index.html")).catch(() => null))) {
        throw new Error("Could not find index.html at the repository root.");
    }

    await rm(OUT, { recursive: true, force: true });
    await mkdir(OUT, { recursive: true });

    const files = await collectFiles();
    const sourceBytes = (await Promise.all(
        files.map(file => stat(file.absolute).then(info => info.size))
    )).reduce((total, size) => total + size, 0);

    const uniqueImageNames = buildImageNameMap(files);
    const replacements = new Map();
    const optimizedPaths = new Set();

    for (const file of files) {
        if (!uniqueImageNames.has(path.basename(file.relative).toLowerCase())) continue;

        const sourceInfo = await stat(file.absolute);
        const optimized = await optimizeRaster(file, sourceInfo.size);

        if (!optimized) continue;

        replacements.set(optimized.originalName, optimized.outputName);
        optimizedPaths.add(file.relative);
    }

    for (const file of files) {
        if (optimizedPaths.has(file.relative)) continue;

        const ext = extension(file.relative);
        const outputPath = path.join(OUT, file.relative);

        if (TEXT_EXTENSIONS.has(ext)) {
            await processTextFile(file, replacements);
            continue;
        }

        await mkdir(path.dirname(outputPath), { recursive: true });
        await writeFile(outputPath, await readFile(file.absolute));
    }

    await writeFile(path.join(OUT, ".nojekyll"), "");
    const artifactFiles = await collectOutputFiles(OUT);
    const artifactBytes = artifactFiles.reduce((total, file) => total + file.size, 0);
    const reduction = sourceBytes > 0
        ? ((1 - artifactBytes / sourceBytes) * 100).toFixed(1)
        : "0.0";

    console.log("Production build complete.");
    console.log("Files: " + artifactFiles.length);
    console.log("Images converted to WebP: " + replacements.size);
    console.log("Source size: " + formatBytes(sourceBytes));
    console.log("Production size: " + formatBytes(artifactBytes));
    console.log("Size reduction: " + reduction + "%");
    console.log("Output: dist/");
}

async function collectOutputFiles(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];

    for (const entry of entries) {
        const absolute = path.join(directory, entry.name);

        if (entry.isDirectory()) {
            files.push(...await collectOutputFiles(absolute));
        } else if (entry.isFile()) {
            files.push({
                path: absolute,
                size: (await stat(absolute)).size
            });
        }
    }

    return files;
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
