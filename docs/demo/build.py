import sys,json,subprocess,os,textwrap
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
sys.path.insert(0,str(Path('.local/demo-tools').resolve()))
import imageio_ffmpeg
ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
scenes=json.loads(Path('docs/demo/scenes.json').read_text())
out=Path('.local/demo-render');out.mkdir(parents=True,exist_ok=True)
fontroot='/System/Library/Fonts/Supplemental/'
def font(name,size):return ImageFont.truetype(fontroot+name,size)
serif=font('Georgia.ttf',72);sans=font('Arial.ttf',35);small=font('Arial.ttf',25);bold=font('Arial Bold.ttf',27)
manifest=[];offset=0;chapters=[];subtitles=[]
def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
for i,scene in enumerate(scenes):
 audio=out/f'{i}.aiff';subprocess.run(['say','-v','Rishi','-r','155','-o',str(audio),scene['narration']],check=True)
 probe=subprocess.run([ffmpeg,'-i',str(audio)],capture_output=True,text=True).stderr
 import re
 m=re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)',probe)
 duration=int(m[1])*3600+int(m[2])*60+float(m[3])+0.8
 canvas=Image.new('RGB',(1920,1080),'#f7f2e9');draw=ImageDraw.Draw(canvas)
 draw.rounded_rectangle((85,65,285,112),radius=23,fill='#ad4b26');draw.text((109,76),'TRIPSPLIT',font=bold,fill='white')
 draw.text((320,79),f'{i+1:02} / 09    •    PRODUCT WALKTHROUGH',font=small,fill='#766a61')
 y=220
 for line in scene['title'].split('\n'):draw.text((100,y),line,font=serif,fill='#292321');y+=91
 y=470
 for fact in scene['facts']:
  draw.ellipse((100,y+15,111,y+26),fill='#ae426f')
  for line in textwrap.wrap(fact,46):draw.text((132,y),line,font=sans,fill='#4b403a');y+=52
  y+=24
 draw.text((100,815),'LIVE APP CAPTURES  /  ENGLISH VOICEOVER',font=small,fill='#a84b39')
 draw.text((100,867),'tripsplit-ochre.vercel.app',font=bold,fill='#71395b')
 screen=Image.open(Path('docs/demo/screens')/scene['screen']).convert('RGB');screen=screen.resize((416,900),Image.Resampling.LANCZOS)
 draw.rounded_rectangle((1378,54,1818,978),radius=28,fill='#d9cec2')
 canvas.paste(screen,(1390,66))
 draw.rectangle((0,994,1920,1080),fill='#eee4d8')
 # Two readable subtitle lines, split at a natural sentence boundary per scene.
 caption=scene['narration'];lines=textwrap.wrap(caption,118)
 # Long narration is supplied as a separate timed subtitle track; the visual footer stays concise.
 draw.text((100,1016),'Plan together. Split fairly. Settle clearly.',font=font('Georgia.ttf',30),fill='#4f353f')
 png=out/f'{i}.png';canvas.save(png)
 clip=out/f'{i}.mp4'
 subprocess.run([ffmpeg,'-hide_banner','-loglevel','error','-y','-loop','1','-framerate','30','-i',str(png),'-i',str(audio),'-t',str(duration),'-vf','format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','25','-c:a','aac','-b:a','128k','-af','apad,loudnorm=I=-16:TP=-1.5:LRA=11','-movflags','+faststart',str(clip)],check=True)
 manifest.append(f"file '{clip.resolve()}'")
 chapters.append({'start':round(offset,3),'duration':round(duration,3),'title':scene['title'].replace('\n',' '),'screen':scene['screen']})
 sentences=re.split(r'(?<=[.!?])\s+',caption);weight=sum(len(s) for s in sentences);cursor=offset
 for sentence in sentences:
  end=cursor+(duration-0.5)*len(sentence)/weight
  subtitles.append(f'{len(subtitles)+1}\n{stamp(cursor)} --> {stamp(end)}\n{sentence}\n');cursor=end
 offset+=duration
 print(f'Encoded chapter {i+1}: {duration:.1f}s',flush=True)
(out/'concat.txt').write_text('\n'.join(manifest))
subprocess.run([ffmpeg,'-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(out/'concat.txt'),'-c','copy','-movflags','+faststart','public/demo/tripsplit-demo.mp4'],check=True)
Path('docs/demo/captions.srt').write_text('\n'.join(subtitles));Path('docs/demo/chapters.json').write_text(json.dumps(chapters,indent=2))
Image.open(out/'2.png').save('docs/demo/poster.jpg',quality=92)
print(f'Finished: {offset:.2f}s',flush=True)
