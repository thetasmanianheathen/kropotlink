const test = require('node:test');
const assert = require('node:assert/strict');
const {portraitFor, solsticeDates} = require('./seasonal-worker.js');

test('Both local solstice dates get Wōdan for the whole day', () => {
    for (let year = 2025; year <= 2035; year++) {
        const days = solsticeDates(year);
        assert.equal(days.length, 2);
        for (const [i, turn] of days.entries()) {
            const month = i ? 11 : 5;
            assert.equal(turn.getMonth(), month);
            const day = turn.getDate();
            assert.equal(portraitFor(new Date(year, month, day, 0, 0)), 'solstice');
            assert.equal(portraitFor(new Date(year, month, day, 23, 59)), 'solstice');
            for (const offset of [-1, 1]) {
                const neighbour = new Date(year, month, day + offset, 12);
                const expected = month === 11 && neighbour.getDate() >= 19 ? 'bread' : 'ordinary';
                assert.equal(portraitFor(neighbour), expected);
            }
        }
    }
});

test('Bread Santa on 19–25 December, with the solstice off', () => {
    for (let day = 18; day <= 26; day++) {
        const selected = new Date(2026, 11, day, 12);
        const isSolstice = selected.toDateString() === new Date('2026-12-21T20:50Z').toDateString();
        assert.equal(portraitFor(selected), isSolstice ? 'solstice' : (day >= 19 && day <= 25 ? 'bread' : 'ordinary'));
    }
});

test('No invented solstice dates beyond the table', () => {
    assert.equal(portraitFor(new Date(2036, 5, 21)), 'ordinary');
    assert.equal(portraitFor(new Date(2036, 11, 25)), 'bread');
});

test('UTC to local time can move the date in either direction', () => {
    const timezone = process.env.TZ;
    try {
        process.env.TZ = 'Australia/Hobart';
        assert.equal(portraitFor(new Date(2026, 11, 21)), 'bread');
        assert.equal(portraitFor(new Date(2026, 11, 22)), 'solstice');
        process.env.TZ = 'America/New_York';
        assert.equal(portraitFor(new Date(2026, 11, 21)), 'solstice');
        assert.equal(portraitFor(new Date(2026, 11, 22)), 'bread');
        process.env.TZ = 'Pacific/Honolulu';
        assert.equal(portraitFor(new Date(2026, 5, 20)), 'solstice');
    } finally {
        if (timezone === undefined) delete process.env.TZ;
        else process.env.TZ = timezone;
    }
});
