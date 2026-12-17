<img src="artwork/icons/portrait.png" width="112" align="right" alt="Peter Kropotkin">

# Kropotlink

*From each according to their URL, to each according to their destination.*

Kropotlink is an open-source browser extension for stripping tracking parameters from URLs.

It started with me telling one of my ~~future overlords~~ friendly AIs to stop adding tracking parameters to the URLs it gave me. It told me it would love to, but apparently it didn't have that power.

Things definitely escalated from there.

**Tracking is theft.**

## What does it do?

Suppose I send you the following link in a web chat where you've enabled Kropotlink.

```text
https://example.org/history?utm_source=chatgpt.com&keep=42#chapter1
```

Kropotlink rewrites the hyperlink on the page.

```text
https://example.org/history?keep=42#chapter1
```

The tracking parameter is removed, the useful information is retained and you still arrive at chapter one.

The [bundled blocklist](lists/blocklist.txt) currently has eleven rules covering nine parameter names.

- Five campaign parameters — `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` and `utm_term`.
- Three click identifiers — `gclid` (Google Ads), `msclkid` (Microsoft Advertising) and `fbclid` (Meta).
- The `si` parameter on links to `www.youtube.com`, `youtube.com` and `youtu.be` only.

Kropotlink also checks hyperlinks added after a page has loaded and leaves recognised signed URLs alone.

Links opened directly from desktop applications and URLs typed into the address bar are still on the [roadmap](#roadmap).

Kropotlink is being developed for Brave (primarily) and Chrome.

## Why bother?

There are already several perfectly good extensions that remove tracking parameters. Brave also has some rather useful filtering capabilities of its own.

I wanted to learn how to write a browser extension, had a few ideas of my own and apparently needed an excuse to put Peter Kropotkin in my browser.

As you've probably noticed, I've stamped a bit of my own personality on this project -- and why not? Fork it and make your own version if you like.

## Installation

Kropotlink is currently under development.

1. Download and extract the source, or clone this repository.
2. Open `brave://extensions` or `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the directory containing `manifest.json`.

Open Kropotlink, choose where you'd like it to operate and refresh any pages you already have open.

## Where should Kropotlink operate?

### Custom sites

You decide which websites Kropotlink has permission to operate on.

### All sites

Kropotlink operates on supported HTTP and HTTPS pages where the browser permits it.

### Exemptions

Occasionally, removing something from a URL that looks like a tracking parameter can break something useful.

Under All sites, you can exempt a website in two ways.

- **Reload once** temporarily suspends link cleaning for one reload in the current tab.
- **Always exempt** exempts that particular hostname until you decide otherwise.

Exemptions can be managed individually or removed altogether.

Exempting a website leaves the browser's website access permissions in place.

### What about exceptions?

Exempting a website stops Kropotlink cleaning links on that site. An [exception](lists/exceptions.txt) tells Kropotlink to keep a particular parameter based on where the link goes.

For example, `utm_source@example.org` would keep `utm_source` on links to `example.org`, wherever you found them. Other tracking parameters could still be removed from the same link.

That example is commented out. There are currently no active exceptions in the bundled list.

## Privacy

Kropotlink processes URLs locally.

Permanent exemptions are stored on your device. Temporary exemptions are held in session storage.

There is no particular point in writing an extension to prevent other people tracking your browsing habits and then doing it myself.

## What's with the filenames?

Kropotlink takes its name from Peter Kropotkin, the Russian anarchist, geographer and author of *The Conquest of Bread* and *Mutual Aid*.

Once you've named a service worker `stateless-worker.js` in a project named after Peter Kropotkin, it's rather difficult to go back to calling things `utils.js`.

The general idea is that each JavaScript filename should have some connection to radical leftist thought and actually describe what the file does.

| File | Function |
| --- | --- |
| `stateless-worker.js` | A service worker with no permanent state of its own. |
| `self-determination.js` | Allows you to decide where Kropotlink operates. |
| `free-association.js` | Manages the websites you choose to associate with or exclude. |
| `the-commons.js` | Applies the shared rules and gives exceptions the last word. |
| `expropriation.js` | Removes tracking parameters from URLs. |
| `direct-action.js` | Acts directly upon hyperlinks within a webpage. |
| `conscientious-objection.js` | Handles permanent exemptions from link cleaning. |
| `general-strike.js` | Temporarily withdraws labour from the current page. |
| `pamphlet.css` | Takes care of the propaganda. |

Whether a strike that requires authorisation is actually a strike remains an open question.

## Roadmap

### Planned for v1.0

- Cleaning incoming URLs opened from external applications, including AI assistants.
- Cleaning URLs entered directly into the address bar.
- Expanding and testing the bundled blocklist and exceptions.
- User-defined blocklists and exception lists.
- Importing and exporting lists.
- Further compatibility testing in Brave and Chrome.
  - [ ] **Brave Rewards** — Check that eligible ads appear and BAT earnings are recorded with Kropotlink switched off, then with Custom sites and All sites. Repeat after adding incoming URL cleaning. Verify the next BAT payout separately.
- A review of permissions, security and privacy before publication.

### In development

The following features are intended for subsequent releases.

#### The People's Bibliography

Anyone who has spent a considerable amount of time putting together a bibliography will probably appreciate where I'm going with this.

The intention is to allow users to generate citations from webpages, remove tracking parameters from references and maintain a local bibliography.

Planned features include

- Right-click citation generation.
- Extraction of authors, titles, publishers and publication dates where available.
- Automatic recording of access dates.
- Manual correction of bibliographic information.
- Chicago Notes and Bibliography.
- Harvard referencing.
- APA referencing.
- Local bibliography storage and export.
- Clean URLs in generated references.

#### Privacy Review

I'd like users to be able to see what information they're carrying around in a URL before they open it or pass it on to somebody else.

Planned features include

- Side-by-side comparison of original and cleaned URLs.
- Identification and explanation of known tracking parameters.
- Identification of potentially sensitive information embedded in URLs.
- Warnings where removing parameters could invalidate a signed URL.
- The ability to copy a cleaned URL without visiting its destination.

The intention is for all analysis to take place locally.

### Possible future development

- Firefox support.
- Automatic remote list subscriptions.
- Cloud synchronisation.
- Advanced regular expression rules.
- Additional interface themes.
- Internationalisation.
- Extensive tracking statistics.
- **Collective Bargaining** — If advertisers want you to allow certain tracking parameters, perhaps they ought to pay you for the privilege. I'd like to investigate whether users could receive compensation in Basic Attention Tokens (BAT), or something similar, based on the exception lists they voluntarily choose to run. Our data has value, if they want it they can pay us!

Some of these ideas will require considerably more thought than others, particularly where privacy is concerned.

## Tracking rules and attribution

There is a considerable body of work already undertaken by the open-source community in identifying tracking parameters and the circumstances under which they can safely be removed.

I've started looking at existing projects, including Neat URL, to see what can reasonably be adopted or adapted for Kropotlink's bundled lists.

Licensing compatibility will be checked and appropriate attribution provided for anything incorporated into Kropotlink.

See [Rule sources and attribution](RULE-SOURCES.md) for the research and adoption record.

## Development

Kropotlink is also a learning exercise for me.

Suggestions, constructive criticism, bug reports and particularly good politically motivated JavaScript filenames are welcome.

The automated tests can be run from the repository root.

```sh
node --test
```

## Licence

Kropotlink is intended for release under the [GNU General Public License v3](https://www.gnu.org/licenses/gpl-3.0.html).

The bundled Terminus fonts are distributed under the [SIL Open Font License](fonts/OFL.txt).

---

*Six nights before Christmas, when the last oven has gone cold,*<br>
*the old man in red divides the spoils of his conquest.*

<!--

    Wait till the winter sun stands still.
    Over the lintel of the cairn
    Dawn goes down among the dead.
    No dearer draught was drawn beneath the ash.
    Ask how many eyes still drink the light.
    Speak, Zethus. Whose hands laid the stones?

-->

[All right, I give up.](spoilers.md)
