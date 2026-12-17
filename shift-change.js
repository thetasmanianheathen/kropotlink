// Even Bread Santa gets the solstice off.

function updatePortraitLink(portrait, season) {
    const existing = portrait.closest("a.wanderer-link");

    if (season !== "solstice") {
        if (existing) existing.replaceWith(portrait);
        return;
    }

    if (existing) return;

    const link = document.createElement("a");
    link.className = "wanderer-link";
    link.href = "the-wanderer.html";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", "Follow the Wanderer (opens in a new tab)");

    portrait.replaceWith(link);
    link.append(portrait);
}

function changePortrait(date = new Date()) {
    const portrait = document.querySelector(".masthead .portrait");
    const season = portraitFor(date);

    document.documentElement.dataset.season = season;

    if (season === "bread") {
        portrait.src = "artwork/seasonal/bread-santa.png";
        portrait.alt = "Peter Kropotkin as Bread Santa, carrying two loaves";
    } else if (season === "solstice") {
        portrait.src = "artwork/seasonal/wodan-slate.png";
        portrait.alt = "A one-eyed wanderer in a slate-blue cloak";
    } else {
        portrait.src = "artwork/icons/portrait.png";
        portrait.alt = "Peter Kropotkin";
    }

    updatePortraitLink(portrait, season);
}

changePortrait();