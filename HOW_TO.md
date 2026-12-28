# How to use CHIRP
**What it is:** a browser app that turns data into short tones (1.5-3 kHz). The other device hears them, repairs errors and rebuilds the data.

**Needs:** two devices with mic, speaker and a modern browser; Python 3 on one computer; the same Wi-Fi to load the page.

## Install and launch
1. Download: on the GitHub page choose Code, Download ZIP, and unzip it.
2. Open a terminal in that folder (Windows: right-click, Open in Terminal. macOS/Linux: Terminal, then `cd` to the folder).
3. Windows: `python -m pip install cryptography` then `python serve.py`
4. macOS/Linux: `python3 -m venv .venv && .venv/bin/pip install cryptography && .venv/bin/python serve.py`
5. On both devices open the printed `https://…:8443` address. The certificate is self-made, so accept the browser warning (Safari: Show Details, visit this website). Use only on a network you trust; stop with Ctrl+C.

## Microphone and connecting
Tap Start listening / Go on air / Create or Join game, then Allow. Keep devices close, volume up, iPhone/iPad silent mode off. Only one should play sound at a time.

## Messages (comms.html)
Both tap **Go on air**. One taps **Find devices**. Pick the device, type, Send. ✓ means its receipt came back. Ping measures the round trip.

## Pixel art and files (index.html)
Both tap Start listening. Draw, then **Send drawing**. The receiver can tap **Reply to sender** to confirm or request missing parts. Files: choose, then Send file (55 KB max after compression; Turbo is about 6x faster but needs devices close).

## Game (duel.html)
One taps Create game, the other enters the 4-digit code and taps Join game.

## Troubleshooting and reading the screen
- No mic prompt: use the `https://` address, or `http://localhost` on the server computer.
- Nothing decodes: move closer, raise volume, reduce noise, keep the screen awake.
- Spectrogram (index.html): newest at the right, higher is higher pitch. A rising sweep marks a message start, then stepped tones are data. Faint stripes mean a weak signal. "Repaired N" is the number of bytes error correction fixed.

## Limits
About 14 bytes per second, or about 60 with Turbo files. Ultra reaches about 970 in simulation only; it needs a clean signal and very close devices. No encryption or sender authentication. No group rooms. Keep one CHIRP tab active per device.
