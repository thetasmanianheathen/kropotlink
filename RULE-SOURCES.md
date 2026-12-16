# Rule sources and attribution

There is little point in reinventing the wheel. There is, however, considerable merit in understanding how the wheel works before attaching it to anything.

A number of people have already put considerable time and effort into identifying tracking parameters and working out which ones can safely be removed.

I'd like to acknowledge that work and, where licensing permits, make use of it.

This document records the projects I've looked at, what I've learnt from them and anything subsequently incorporated into Kropotlink.

## Current position

Kropotlink currently removes five tracking parameters.

- `utm_source`
- `utm_medium`
- `utm_campaign`
- `utm_content`
- `utm_term`

These are defined in [expropriation.js](expropriation.js).

No third-party rule lists have been imported into Kropotlink at this stage.

## Neat URL

**Author:** Geoffrey De Belie and contributors

- [Repository](https://github.com/Smile4ever/Neat-URL)
- [Default parameters](https://github.com/Smile4ever/Neat-URL/blob/630181f17fb48b484d83b450dcd256577baaeb9d/data/default-params-by-category.json)
- [Licence](https://github.com/Smile4ever/Neat-URL/blob/630181f17fb48b484d83b450dcd256577baaeb9d/LICENSE.md)

Neat URL was one of the first extensions I looked at when deciding whether there was any point in writing Kropotlink.

At the time of review, its default list contained 196 entries across 55 categories.

Of those entries, 119 contained a domain restriction and 59 contained a wildcard. There is some overlap between the two.

This is rather important.

Take `tag`, for example. On one website it might identify an advertising partner. On another it might be the reason you've successfully found every article about Peter Kropotkin.

Removing it indiscriminately would be somewhat counterproductive.

Neat URL's [release history](https://addons.mozilla.org/en-US/firefox/addon/neat-url/versions/) also documents the removal of a rule affecting PayPal's `campaign_id`, which is required for donation pages.

### Licensing

The GitHub repository specifies the GNU GPLv2 or any later version.

The Firefox release listing specifies GPLv2 only.

Any proposed adoption will be checked against the licence applicable to the particular source files being used, including any separately licensed material.

## Other projects reviewed

### AdGuard URL Tracking filter

**Licence:** GNU GPLv3

- [Repository](https://github.com/AdguardTeam/AdguardFilters)
- [Tracking parameter filter](https://github.com/AdguardTeam/AdguardFilters/tree/master/TrackParamFilter)
- [Exceptions](https://github.com/AdguardTeam/AdguardFilters/blob/master/TrackParamFilter/sections/allowlist.txt)
- [Licence](https://github.com/AdguardTeam/AdguardFilters/blob/master/LICENSE)

Of particular interest are the exceptions.

AdGuard has an exception for `utm_source` on `eneba.com`. Kropotlink currently removes this parameter.

This warrants investigation before publishing v1.0.

### ClearURLs

**Licence:** GNU LGPLv3 (rules repository)

- [Rules repository](https://github.com/ClearURLs/Rules)
- [Licence](https://github.com/ClearURLs/Rules/blob/master/LICENSE)

Of interest for its handling of individual providers, exceptions and more complicated tracking URLs.

Regular expressions and redirect handling are outside the intended scope of Kropotlink v1.0.

### Brave

**Licence:** Mozilla Public License 2.0

- [Repository](https://github.com/brave/adblock-lists)
- [Query parameter filter](https://github.com/brave/adblock-lists/blob/master/brave-lists/query-filter.json)
- [Licence](https://github.com/brave/adblock-lists/blob/master/LICENSE)

Particularly relevant given that Brave is Kropotlink's primary development browser.

Useful for investigating domain-specific parameters and identifying functionality already provided by the browser.

### Tracking Token Stripper

**Author:** Jon Parise

**Licence:** MIT

- [Repository](https://github.com/jparise/chrome-utm-stripper)
- [Source reviewed](https://github.com/jparise/chrome-utm-stripper/blob/2.12/background.js)
- [Licence](https://github.com/jparise/chrome-utm-stripper/blob/2.12/LICENSE)

A comparatively simple implementation worth studying.

### URL Parameter Tracker List

**Author:** Spekulatius

**Licence:** CC BY-NC-SA 4.0

- [Repository](https://github.com/spekulatius/url-parameter-tracker-list)
- [Licence](https://github.com/spekulatius/url-parameter-tracker-list/blob/master/LICENSE.md)

The non-commercial restriction means I will be excluding this list from Kropotlink's bundled rules.

## Adding a rule

Before adding a rule, I'd like to be able to answer a few fairly straightforward questions.

1. What does the parameter actually do?
2. Where did we find it?
3. Does it serve another purpose elsewhere?
4. Will removing it break anything?
5. Are there any known exceptions?
6. Are we permitted to incorporate it into Kropotlink?

Where appropriate, each rule should have a test demonstrating when the parameter should be removed and another demonstrating when it should be left alone.

If we can't reproduce the restrictions of an existing rule, we should leave it out.

There is little consolation in having a perfectly private hyperlink that doesn't bloody work.

## Attribution and adoption record

Any third-party material incorporated into Kropotlink will be recorded here.

The record will include the following.

- Original project and author.
- Source file and specific commit or release.
- Applicable licence.
- Rules or code incorporated.
- Changes made.
- Relevant exceptions.
- Associated tests.
- Date of incorporation.

Required copyright notices, attribution and licence texts will be included with the distributed extension.

### Material incorporated

None to date.

---

Last reviewed 16 December 2026.