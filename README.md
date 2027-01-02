# Dots and Dashes

For education and entertainment purposes only.

An interactive browser-based explorer of International Morse code.

## Using the demo

- Select letters in the tree and choose **Spacebar** between words. The Morse notation shows a **/** when you add the next letter.
- You can also type directly or tap short and long signals with **Press** or the physical Space key when the page body or **Press** has focus.
- Filter the tree by letters, figures, or punctuation and signs.
- Copy the notation, play back the message at a chosen speed, or share a ready-to-play link.
- The lightning-bolt control sends the prepared message to the Operator.

Messages are limited to 250 characters. Shared links contain the message and playback settings: anyone with the link can read the message. A shared link does not start playback automatically. The demo uses ordinary browser APIs; no account is needed.

## Privacy & Analytics

The app translates and plays your message in your browser.
**Anyone with a shared link can read the message.** The part after `#`
contains the message and playback settings.

On the published site, the app counts two events.

- `page_view` when the page appears, including on Back or Forward.
- `playback_start` when you start or replay a message in either view, even
  when muted. Resuming, previewing a character, tapping **Press**, opening a
  shared link and changing views do not count as playback starts.

Each report to KM Analytics contains only `project` (`dots_and_dashes`),
`page` (`app`) and the event name. The app sends no message content, Morse
code, links, referrer, cookies, credentials or visitor identifiers with these
reports. It stores no tracking data and does not retry failed reports.
Local copies send no analytics.

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)
logs visitor IP addresses for security. [Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip)
processes network information, including IP addresses, when it receives
analytics requests.

## Morse standard

The codebook and timing follow [ITU-R M.1677-1, International Morse code](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en). The dot is one time unit, the dash three, the intra-character gap one, the character gap three, and the word gap seven. The decision tree represents the same standard sequences in an upward-growing layout.

## Local development

Open `index.html` in a modern browser, or serve the runtime files from a static HTTP server. Run the JavaScript test suite using a recent Node.js version:

```sh
node --test tests/*.test.js
```
