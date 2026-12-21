const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { portraitFor } = require("./seasonal-worker.js");
const manifest = require("./manifest.json");

const script = fs.readFileSync(
    path.join(__dirname, "night-shift.js"),
    "utf8"
);

// All workers are entitled to a predictable time zone.

const originalTimezone = process.env.TZ;
process.env.TZ = "Australia/Hobart";

after(() => {
    if (originalTimezone === undefined) {
        delete process.env.TZ;
    } else {
        process.env.TZ = originalTimezone;
    }
});

// A small, imaginary browser.

function workerAt(day) {
    const worker = {
        icons: [],
        alarms: []
    };

    function event(name) {
        return {
            addListener(callback) {
                worker[name] = callback;
            }
        };
    }

    class TestDate extends Date {
        constructor(...args) {
            super(...(args.length ? args : [day + "T12:00:00"]));
        }
    }

    const chrome = {
        runtime: {
            getManifest: () => manifest,
            onInstalled: event("installed"),
            onStartup: event("startup")
        },

        action: {
            async setIcon({ path }) {
                worker.icons.push({ ...path });
            }
        },

        alarms: {
            async create(name, { when }) {
                worker.alarms.push({ name, when });
            },

            onAlarm: event("alarm")
        }
    };

    vm.runInNewContext(script, {
        chrome,
        portraitFor,
        Date: TestDate,
        console
    });

    return worker;
}

// Check every change of shift.

const shifts = [
    ["2026-06-20", null,          "2026-06-21"],
    ["2026-06-21", "wodan-slate",  "2026-06-22"],
    ["2026-12-18", null,          "2026-12-19"],
    ["2026-12-19", "bread-santa", "2026-12-22"],
    ["2026-12-22", "wodan-slate",  "2026-12-23"],
    ["2026-12-23", "bread-santa", "2026-12-26"],
    ["2026-12-26", null,          "2027-06-22"]
];

for (const [day, portrait, next] of shifts) {
    test(`${day}: ${portrait || "Kropotkin"} until ${next}`, async () => {
        const worker = workerAt(day);

        await worker.startup();

        const expected = {};

        if (portrait) {
            for (const size of [16, 20, 24, 32, 48]) {
                expected[size] = `artwork/icons/${portrait}-${size}.png`;
            }
        } else {
            Object.assign(expected, manifest.action.default_icon);
        }

        assert.deepEqual(worker.icons, [expected]);

        assert.deepEqual(worker.alarms, [{
            name: "night-shift",
            when: new Date(next + "T00:00:00").getTime()
        }]);
    });
}

test("Installation schedules the first shift", async () => {
    const worker = workerAt("2026-12-17");

    await worker.installed();

    assert.equal(worker.icons.length, 1);
    assert.equal(worker.alarms.length, 1);
    assert.equal(worker.alarms[0].name, "night-shift");
});

test("Ignore alarms belonging to other workers", () => {
    const worker = workerAt("2026-12-19");

    worker.alarm({ name: "unrelated-alarm" });

    assert.equal(worker.icons.length, 0);
    assert.equal(worker.alarms.length, 0);
});

test("The night shift alarm updates the icon and schedules another shift", () => {
    const worker = workerAt("2026-12-22");

    worker.alarm({ name: "night-shift" });

    assert.equal(worker.icons[0][16], "artwork/icons/wodan-slate-16.png");

    assert.deepEqual(worker.alarms, [{
        name: "night-shift",
        when: new Date("2026-12-23T00:00:00").getTime()
    }]);
});