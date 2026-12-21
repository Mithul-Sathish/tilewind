# Music

Kimiko Ishizaka plays Variation 1 from Johann Sebastian Bach’s *Goldberg Variations*, BWV 988. She recorded it at Teldex Studio in Berlin for the [Open Goldberg Variations](https://opengoldbergvariations.org/) project in 2012. The composition is in the public domain and the recording was released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Its ISRC is QMNYZ1200002.

The [original FLAC](https://github.com/kelvinlim/audio-compare/blob/656a3f5b6386500a2e68aad789044fb2a2989d83/assets/tracks/goldberg-variatio-1.flac) and [license information](https://github.com/kelvinlim/audio-compare/blob/656a3f5b6386500a2e68aad789044fb2a2989d83/assets/tracks/LICENSE) are mirrored in the audio-compare repository. The FLAC has Git blob ID `355014cd6914854c7eb496f98b3e9d1e30836a3e`.

`variation-1.mp3` keeps the full performance at its original tempo, including both repeats. The edit trims only room tone, fades the edges and matches the previous track’s loudness at −24 LUFS. Both builds embed the same 115.2-second mono recording at 32 kHz and 56 kb/s. It plays offline through one browser audio element, with separate controls for music and effects.

To reproduce the edit, save the FLAC here as `variation1.flac` and run this command with FFmpeg, libsoxr and libmp3lame installed.

```sh
ffmpeg -nostdin -hide_banner -loglevel error -y -i variation1.flac -map 0:a:0 -map_metadata -1 \
  -af 'atrim=start=0.1:end=115.3,asetpts=PTS-STARTPTS,afade=t=in:d=0.06,afade=t=out:st=114.1:d=1.1,pan=mono|c0=0.5*c0+0.5*c1,volume=-1.5dB,aresample=32000:resampler=soxr' \
  -ac 1 -ar 32000 -c:a libmp3lame -b:a 56k -compression_level 0 variation-1.mp3
```
