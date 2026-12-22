"""Encode a smaller web copy of the 0 ms pattern. Keep all original audio samples."""
from pathlib import Path
from subprocess import run

root = Path(__file__).resolve().parents[1]
run(['ffmpeg', '-loglevel','error','-y','-i',str(root / 'samples/SyncScope-0ms.mp4'),
    '-c:v','libx264','-threads','4','-crf','25','-preset','fast','-g','240','-sc_threshold','0',
    '-video_track_timescale','60000','-c:a','copy','-movflags','+faststart',
    str(root / 'docs/check.mp4')],check=True)
