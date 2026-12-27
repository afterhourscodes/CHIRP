# Browser: draw with every tool, send, then receive a 32x32 drawing through a fake mic.
import subprocess, wave, os
from playwright.sync_api import sync_playwright
os.chdir(os.path.dirname(os.path.abspath(__file__)))
js="""const M=require('./modem.js'),P=require('./pix.js'),F=require('./files.js');(async()=>{const px=Uint8Array.from({length:1024},(_,i)=>(i%32+(i>>5))>>2&15);
const fr=await F.pack('art.cpx',P.encode({n:32,px,palette:Array.from({length:16},(_,i)=>'#'+(i*1118481).toString(16).padStart(6,'0'))}),7);
for(const f of [null,...fr]){const s=f?M.encode(f,48000):[];const o=new Int16Array(s.length+48000);s.forEach((v,i)=>o[i]=v*20000);process.stdout.write(Buffer.from(o.buffer))}})()"""
with wave.open('/tmp/art.wav','wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes(subprocess.check_output(['node','-e',js]))
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/art.wav','--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(viewport={'width':800,'height':1100}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file://'+os.getcwd()+'/index.html')
    lit=lambda: pg.evaluate('Studio.image().px.filter(v=>v).length')
    pg.click('#pc',position={'x':50,'y':50}); a=lit(); pg.click('#un'); u=lit(); pg.click('#re'); r=lit()
    pg.click('[data-tool=fill]'); pg.click('#pc',position={'x':200,'y':200}); f=lit(); pg.click('#clr'); c=lit()
    pg.select_option('#size','64'); print('draw/undo/redo/fill/clear',a,u,r,f,c,'|',pg.inner_text('#info'))
    pg.click('#art'); pg.wait_for_timeout(500); print(pg.inner_text('#s')); pg.reload()
    pg.click('#listen'); pg.wait_for_selector('#rx:visible',timeout=60000); pg.click('#edit')
    print('received ok:',pg.evaluate('Studio.image().n===32 && Studio.image().px.every((v,i)=>v===((i%32+(i>>5))>>2&15))'))
    pg.screenshot(path='/tmp/studio.png',full_page=True); print('errors:',errs); b.close()
