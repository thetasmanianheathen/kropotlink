// The night shift only clocks in when the portrait changes.

const nightShiftAlarm = "night-shift";

function changeToolbarIcon(date = new Date()) {
    const season = portraitFor(date);

    if (season === "ordinary") {
        const path = chrome.runtime.getManifest().action.default_icon;
        return chrome.action.setIcon({ path });
    }

    const name = season === "bread" ? "bread-santa" : "wodan-slate";
    const path = {};

    for (const size of [16, 20, 24, 32, 48]) {
        path[size] = `artwork/icons/${name}-${size}.png`;
    }

    return chrome.action.setIcon({ path });
}

function nextShift(now) {
    const current = portraitFor(now);

    for (let days = 1; days <= 366; days++) {
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

        if (portraitFor(next) !== current) {
            return next.getTime();
        }
    }

    throw new Error("No portrait change found within a year.");
}

async function runNightShift() {
    const now = new Date();

    try {
        await Promise.all([
            chrome.alarms.create(nightShiftAlarm, { when: nextShift(now) }),
            changeToolbarIcon(now)
        ]);
    } catch (error) {
        console.error("Could not update the night shift.", error);
    }
}

chrome.runtime.onInstalled.addListener(runNightShift);
chrome.runtime.onStartup.addListener(runNightShift);

chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === nightShiftAlarm) {
        runNightShift();
    }
});