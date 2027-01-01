# Dots and Dashes

An interactive browser-based explorer of International Morse code.

## Using the demo

- Select a character in the decision tree, use the **Press** key (or Space outside the text field) to tap short and long signals, or type a message directly.
- Filter the tree by letters, figures, or punctuation and signs.
- Copy the notation, play back the message at a chosen speed, or share a ready-to-play link.
- **Send it, Sparks!** transfers the prepared message to the cinematic playback view.

Messages are limited to 250 characters. Shared links contain the message and playback settings: anyone with the link can read the message. A shared link does not start playback automatically. The demo uses ordinary browser APIs; no account is needed.

## Morse standard

The codebook and timing follow [ITU-R M.1677-1, International Morse code](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en). The dot is one time unit, the dash three, the intra-character gap one, the character gap three, and the word gap seven. The decision tree represents the same standard sequences in an upward-growing layout.

## Local development

Open `index.html` in a modern browser, or serve the runtime files from a static HTTP server. Run the JavaScript test suite using a recent Node.js version:

```sh
node --test tests/*.test.js
```
