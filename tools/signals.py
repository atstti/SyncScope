"""Build original 1080p59.94 test cards. Requires Pillow, DejaVu fonts and ffmpeg."""
import subprocess as sp, math, wave, array, os
from tempfile import TemporaryDirectory
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
out = Path(__file__).resolve().parents[1]/'samples'
out.mkdir(exist_ok=True)
cycles=40
@lru_cache(None)
def font(size,style):
    return ImageFont.truetype(os.environ.get('FONTS','/usr/share/fonts/truetype/dejavu')+'/DejaVuSans'+style+'.ttf',size)
def card(k,delay):
    im=Image.new('RGB',(1920,1080),'#0c1424')
    d=ImageDraw.Draw(im)
    white='#f7faff';grey='#9bacc7';azure='#70adff';mint='#54e7ba'
    def word(x,y,value,size,color=white,align='mm',style='-Bold'):
        d.text((x,y),value,font=font(size,style),fill=color,anchor=align)
    for i,dy in enumerate([13,26,39,21,10]):
        x=84+16*i
        d.rounded_rectangle((x,93-dy,x+8,93+dy),4,fill=azure)
    word(181,92,'SyncScope',46,align='lm')
    word(1828,96,'1920 × 1080     /     59.94 fps     /     48 kHz',30,grey,'rm','Mono')
    d.line((86,164,1834,164),'#31445e',3)
    word(88,308,'AUDIO OFFSET',27,grey,'lm')
    word(88,401,('+100' if delay else '0')+' ms',82,azure,'lm')
    word(88,497,'DELAY TEST' if delay else 'SYNC TEST',29,white,'lm')
    word(1830,308,'REFERENCE',27,grey,'rm')
    word(1830,401,'1 kHz',82,azure,'rm')
    word(1830,497,'16.7 ms  /  BEEP',29,white,'rm')
    t=white if k else mint
    d.ellipse((744,185,1176,617),outline='#2b3b55',width=5)
    for j in range(-30,30):
        a=j*math.pi/30
        def pt(r):return (960+r*math.sin(a),401-r*math.cos(a))
        d.line([pt(205),pt(187 if j%5==0 else 196)],fill=grey,width=4)
    a=k*math.pi/30
    d.ellipse((pt(216)[0]-12,pt(216)[1]-12,pt(216)[0]+12,pt(216)[1]+12),fill=t)
    word(960,377,str(k) if k<=0 else '+'+str(k),150,t)
    word(960,503,'FRAME',27,grey)
    d.line((86,652,1834,652),'#31445e',3)
    for j in range(-30,30):
        x=960+65*(j+16 if j<-14 else j-15 if j>14 else j)
        y=760 if j<-14 else 968 if j>14 else 872
        d.ellipse((x-25,y-25,x+25,y+25),fill='#43d878' if not k else '#2084ef')
        word(x,y+1,str(j) if j<=0 else '+'+str(j),20,'#061329')
        if k==j:
            cy=y-49
            d.ellipse((x-23,cy-23,x+23,cy+23),fill='#fe3036')
            d.polygon([(x-11,cy-5),(x-6,cy-5),(x+2,cy-12),(x+2,cy+12),(x-6,cy+5),(x-11,cy+5)],fill=white)
            d.arc((x-9,cy-11,x+13,cy+11),-50,50,fill=white,width=3)
    return im
def encode(delay,temp):
    video=temp/'one.mp4'; audio=temp/'tone.wav'
    ff=['ffmpeg','-v','error','-y']
    p=sp.Popen(ff+['-f','rawvideo','-pixel_format','rgb24','-s','1920x1080','-framerate','60000/1001','-i','-','-an','-c:v','libx264','-threads','4','-pix_fmt','yuv420p','-preset','fast','-crf','17','-g','60','-sc_threshold','0','-video_track_timescale','60000',str(video)],stdin=sp.PIPE)
    for k in range(-30,30):p.stdin.write(card(k,delay).tobytes())
    p.stdin.close()
    if p.wait():raise RuntimeError('encoding video')
    pcm=array.array('h',[0])*(48048*2)
    for i in range(801):
        level=round(10400*math.sin(math.tau*i/48)*min(i/6,1,(800-i)/6))
        ix=2*(24024+delay*48+i)
        pcm[ix]=pcm[ix+1]=level
    if os.sys.byteorder!='little':pcm.byteswap()
    with wave.open(str(audio),'wb') as f:
        f.setparams((2,2,48000,0,'NONE','NONE'))
        f.writeframes(pcm.tobytes()*cycles)
    name='SyncScope-100ms.mp4' if delay else 'SyncScope-0ms.mp4'
    sp.run(ff+['-stream_loop',str(cycles-1),'-i',str(video),'-i',str(audio),'-c:v','copy','-c:a','aac','-b:a','192k','-video_track_timescale','60000','-movflags','+faststart',str(out/name)],check=True)
with TemporaryDirectory(dir=out) as t:
    for d in (0,100):encode(d,Path(t))
