# Dots and Dashes

An interactive browser-based explorer of International Morse code.

## Using the demo

- Select letters in the tree and choose **Spacebar** between words. The Morse notation shows a **/** when you add the next letter.
- You can also type directly or tap short and long signals with **Press** or the physical Space key when the page body or **Press** has focus.
- Filter the tree by letters, figures, or punctuation and signs.
- Copy the notation, play back the message at a chosen speed, or share a ready-to-play link.
- **Send it, Sparks!** transfers the prepared message to the cinematic playback view.

Messages are limited to 250 characters. Shared links contain the message and playback settings: anyone with the link can read the message. A shared link does not start playback automatically. The demo uses ordinary browser APIs; no account is needed.

## Anonymous counts

On the published site, each browser page show, including Back or Forward, sends a
`page_view`. Each deliberate Play or Replay that starts a full message in
either view sends `playback_start`, including muted playback. Changing views,
loading a share link, previewing a character and tapping the key do not
trigger a playback count.

The request to KM Analytics contains only `project` (`dots_and_dashes`), `page`
(`app`) and one fixed event name. No message, Morse code, URL, secret, ID,
referrer or credentials are included. Cloudflare receives ordinary network
information. The app stores no tracking data. Delivery is best effort without
retries. Local copies send nothing.

## Morse standard

The codebook and timing follow [ITU-R M.1677-1, International Morse code](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en). The dot is one time unit, the dash three, the intra-character gap one, the character gap three, and the word gap seven. The decision tree represents the same standard sequences in an upward-growing layout.

## Local development

Open `index.html` in a modern browser, or serve the runtime files from a static HTTP server. Run the JavaScript test suite using a recent Node.js version:

```sh
node --test tests/*.test.js
```
