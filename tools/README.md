# tools/generate-sample-media.js

A zero-dependency Node script that generates a fake media library so you can
exercise MovieWatch's filename triage, sidebar tree, autoplay / season-crossing,
movies list, and unsorted bucket **without** real video files or any
network / ffmpeg dependency.

> **The generated files are NOT playable.** Each one contains a few bytes of
> ASCII placeholder text. They exist only to drive filename parsing and library
> organization (triage / UI), not real playback.

## Run it

```bash
node tools/generate-sample-media.js [targetDir]
```

- `targetDir` is optional; it defaults to `./sample-media` (relative to your
  current working directory).
- The script prints the absolute path it wrote to and a summary count.
- It is safe to re-run: it creates directories recursively and overwrites the
  placeholder files without crashing if the target already exists.

## Then test in MovieWatch

1. Launch MovieWatch.
2. Use **Select Folder** and point it at the generated folder (e.g.
   `./sample-media`).
3. Exercise triage, autoplay (including crossing a season boundary), shuffle,
   and watched behavior against the generated library.

## What each sample covers

| Path | Convention exercised |
| --- | --- |
| `Breaking Bad/Breaking.Bad.S01E01.1080p.BluRay.x264.mkv` | `Show Name S01E02` (SxxEyy) |
| `Breaking Bad/Breaking.Bad.S01E02.720p.HDTV.x265.mkv` | `SxxEyy` |
| `Breaking Bad/Breaking.Bad.S02E01.WEB-DL.mp4` | `SxxEyy` season boundary (auto-advance S01 -> S02) |
| `The Office/The Office S01x03 Health Care.mp4` | `S01x02` variant |
| `Firefly/Firefly 1x01 Serenity.mkv` | `1x02` style |
| `Firefly/Firefly 1x02 The Train Job.mkv` | `1x02` style |
| `Doctor Who/Doctor Who Season 1 Episode 1 Rose.mp4` | verbose `Season 1 Episode 2` |
| `Seinfeld/Seinfeld - 102.avi` | combined `- 102` (season 1, ep 2) |
| `Seinfeld/Seinfeld - 205.avi` | combined `- 205` (season 2, ep 5) |
| `Stranger Things/Season 01/episode 1 chapter one.mkv` | folder-structure fallback (no SxxEyy in filename) |
| `Stranger Things/Season 02/ep 8 finale.mkv` | folder-structure fallback |
| `The Matrix (1999).mp4` | movie `Title (Year)` |
| `Inception.2010.1080p.BluRay.x264.mkv` | movie `Title.Year.quality` |
| `Blade.Runner.2049.2017.2160p.mkv` | movie with year in name |
| `random home video.mp4` | unsorted leftover (matches no pattern) |
| `vacation_clip_final_FINAL.mov` | unsorted leftover (matches no pattern) |
| `notes.txt` | noise — non-video, should be ignored |
| `poster.jpg` | noise — non-video, should be ignored |
| `Breaking Bad/Breaking.Bad.S01E01.en.srt` | noise — subtitle, should be ignored |
