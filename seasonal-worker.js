// A seasonal worker. Two shifts a year and still no contract.
// Solstice instants in UTC, then use the device's own calendar day.
// USNO 2025–28, National Astronomical Observatory of Japan 2029–35.
// https://aa.usno.navy.mil/api/seasons?year=2026
// https://eco.mtk.nao.ac.jp/cgi-bin/koyomi/cande/phenomena_sy.cgi?year=2035

const solstices = [
    ['2025-06-21T02:42Z', '2025-12-21T15:03Z'],
    ['2026-06-21T08:24Z', '2026-12-21T20:50Z'],
    ['2027-06-21T14:11Z', '2027-12-22T02:42Z'],
    ['2028-06-20T20:02Z', '2028-12-21T08:19Z'],
    ['2029-06-21T01:48Z', '2029-12-21T14:14Z'],
    ['2030-06-21T07:31Z', '2030-12-21T20:10Z'],
    ['2031-06-21T13:17Z', '2031-12-22T01:56Z'],
    ['2032-06-20T19:09Z', '2032-12-21T07:56Z'],
    ['2033-06-21T01:01Z', '2033-12-21T13:46Z'],
    ['2034-06-21T06:44Z', '2034-12-21T19:34Z'],
    ['2035-06-21T12:33Z', '2035-12-22T01:31Z']
];

function solsticeDates(year) {
    const pair = solstices.find(([june]) => Number(june.slice(0, 4)) === year);
    return pair ? pair.map(instant => new Date(instant)) : [];
}

function portraitFor(date = new Date()) {
    // Wōdan gets the December solstice even during Bread Santa's week.
    const turns = solsticeDates(date.getFullYear());
    if (turns.some(turn => turn.toDateString() === date.toDateString())) {
        return 'solstice';
    }
    if (date.getMonth() === 11 && date.getDate() >= 19 && date.getDate() <= 25) {
        return 'bread';
    }
    return 'ordinary';
}

if (typeof module !== 'undefined') {
    module.exports = { portraitFor, solsticeDates };
}
