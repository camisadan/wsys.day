
function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
let curtainsClosing = false;

async function CloseCurtains() {
    if (curtainsClosing) return;

    curtainsClosing = true;

    document.querySelector(".curtain-left")?.classList.add("close");
    document.querySelector(".curtain-right")?.classList.add("close");

    await wait(1000);
}

document.addEventListener("click", async (event) => {
    const a = event.target.closest("a[href]");

    if (
        !a ||
        event.defaultPrevented ||
        a.classList.contains("no-curtains") ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        a.target === "_blank" ||
        a.hasAttribute("download") ||
        a.origin !== window.location.origin
    ) {
        return;
    }

    // Don't intercept same-page anchors.
    if (
        a.pathname === window.location.pathname &&
        a.search === window.location.search &&
        a.hash
    ) {
        return;
    }

    event.preventDefault();

    if (curtainsClosing) return;

    const href = a.href;

    await CloseCurtains();

    window.location.assign(href);
});

const htmlTable = [
    "<img src='/static/fallingitems/card1.png' class='playingcard rot-left'>",
    "<img src='/static/fallingitems/card2.png' class='playingcard rot-left'>",
    "<img src='/static/fallingitems/card1.png' class='playingcard rot-right'>",
    "<img src='/static/fallingitems/card2.png' class='playingcard rot-right'>",
    "<img src='/static/fallingitems/tophat.png' class='playingcard rot-right invert'>",
    "<img src='/static/fallingitems/tophat.png' class='playingcard rot-left invert'>"
];

const FallingObjects = {
    interval: null,
    items: new Set(),

    // Configuration
    spawnInterval: 1000,
    maxItems: 12,
    maxLifetime: 15000,
    cleanupDelay: 6000,

    start() {
        if (this.interval || document.hidden) return;

        this.spawn();

        this.interval = setInterval(() => {
            this.spawn();
        }, this.spawnInterval);
    },

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
    },

    clear() {
        for (const item of this.items) {
            this.remove(item);
        }
    },

    remove(item) {
        if (!item) return;

        clearTimeout(item._cleanupTimer);
        clearTimeout(item._lifetimeTimer);

        item.remove();

        this.items.delete(item);
    },

    spawn() {
        const container = document.getElementById("falling-container");

        if (!container || document.hidden) return;

        // Enforce a strict object limit.
        if (this.items.size >= this.maxItems) return;

        const html = htmlTable[
            Math.floor(Math.random() * htmlTable.length)
        ];

        const item = document.createElement("div");

        item.className = "falling-item";
        item.innerHTML = html;

        item.style.left = Math.random() * 100 + "vw";
        item.style.right = "auto";

        this.items.add(item);
        container.appendChild(item);

        // Normal animation cleanup.
        item.addEventListener("animationend", () => {
            if (!this.items.has(item)) return;

            item._cleanupTimer = setTimeout(() => {
                this.remove(item);
            }, this.cleanupDelay);
        }, { once: true });

        // Hard lifetime limit, even if animationend never fires.
        item._lifetimeTimer = setTimeout(() => {
            this.remove(item);
        }, this.maxLifetime);
    }
};


document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        // Stop spawning and discard everything immediately.
        FallingObjects.stop();
        FallingObjects.clear();
    } else {
        // Start fresh. Never release accumulated objects.
        FallingObjects.start();
    }
});

function InitialiseFallingObjects() {
    if (document.hidden) return;

    FallingObjects.start();
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        InitialiseFallingObjects,
        { once: true }
    );
} else {
    InitialiseFallingObjects();
}

// Stop everything when navigating away.
window.addEventListener("pagehide", () => {
    FallingObjects.stop();
    FallingObjects.clear();
});
