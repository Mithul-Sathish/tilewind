# Music

`aria.mp3` is a 148.6-second edit of Kimiko Ishizaka’s piano performance of the Aria from Johann Sebastian Bach’s *Goldberg Variations*, BWV 988. The composition is in the public domain. The [Open Goldberg Variations project](https://opengoldbergvariations.org/) released the 2012 recording under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Its ISRC is QMNYZ1200001.

The [original MP3](https://github.com/guilhermegirardi-projetos/adagio-trilhas/blob/main/bach/goldberg_aria_kimiko_ishizaka.mp3) has Git blob ID `b8688c4c21720538da79d1ab82c649a738abdd8a`. We kept the first statement of the opening section and the final statement of the second section so the full piece plays without repeats. The edit joins the two passages during a pause and preserves the pianist’s closing cadence. Cover art and metadata are omitted.

The distributed audio is mono at 24 kHz and 48 kb/s. The build embeds it directly after the scripts. It needs no external player, service or network request. A browser media element decodes it during playback and uses a separate gain control from the effects in Web Audio.

To reproduce the edit, run the following command from this folder with the original file as `original.mp3` and FFmpeg with libsoxr and libmp3lame installed.

```sh
ffmpeg -v error -y -i original.mp3 \
  -filter_complex '[0:a]asplit=2[a][b];[a]atrim=start=1.5:end=73.3,asetpts=PTS-STARTPTS,afade=t=in:d=0.06,afade=t=out:st=71.74:d=0.06[first];[b]atrim=start=221:end=297.8,asetpts=PTS-STARTPTS,afade=t=in:d=0.06,afade=t=out:st=75:d=1.8[second];[first][second]concat=n=2:v=0:a=1,volume=5dB,aresample=24000:resampler=soxr[m]' \
  -map '[m]' -map_metadata -1 -ac 1 -c:a libmp3lame -b:a 48k -compression_level 0 aria.mp3
```
