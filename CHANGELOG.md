# Changelog

## 0.2.0 Ultra
- Max mode: 300 carriers. Optional AES-GCM passphrase for files and photos. SHA-256 check on every transfer. WebP photos when smaller.
- **Breaking:** file format changed, so update both devices.
- Limits: about 440 KB per file in Ultra/Max; no resume after a reload; text and game moves are not encrypted; files need https or localhost.

## Benchmarks (simulated channel, not real speakers)
```
safe: 13 B/s, decode 508 ms per frame | clean 3/3, noise 3/3, loud 3/3, echo2ms 3/3, echo8ms 3/3, muffled 3/3, drift200ppm 3/3
turbo: 63 B/s, decode 116 ms per frame | clean 3/3, noise 3/3, loud 3/3, echo2ms 3/3, echo8ms 3/3, muffled 3/3, drift200ppm 3/3
ultra: 972 B/s, decode 82 ms per frame | clean 3/3, noise 3/3, loud 3/3, echo2ms 3/3, echo8ms 3/3, muffled 3/3, drift200ppm 3/3
max: 1455 B/s, decode 67 ms per frame | clean 3/3, noise 3/3, loud 3/3, echo2ms 3/3, echo8ms 3/3, muffled 3/3, drift200ppm 3/3
```
