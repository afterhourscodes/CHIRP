# Real Chromium: a WAV file is fed in as the microphone.
import subprocess, wave, array, os
from playwright.sync_api import sync_playwright
os.chdir(os.path.dirname(os.path.abspath(__file__)))
js="const M=require('./modem.js');const s=M.encode('heard through the fake mic',48000);const o=new Int16Array(s.length+96000);s.forEach((v,i)=>o[i+48000]=v*20000);process.stdout.write(Buffer.from(o.buffer))"
pcm=subprocess.check_output(['node','-e',js])
with wave.open('/tmp/mic.wav','wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes(pcm)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/mic.wav','--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file://'+os.getcwd()+'/index.html')
    pg.click('#loop'); print('self-test:',pg.inner_text('#s'))
    pg.fill('#n','1.5'); pg.click('#loop'); print('max noise:',pg.inner_text('#s')); pg.click('#listen'); pg.wait_for_function("document.body.innerText.includes('📩')",timeout=30000)
    print('mic:',pg.inner_text('#log li >> nth=0')); pg.screenshot(path='/tmp/ui.png'); print('errors:',errs); b.close()
