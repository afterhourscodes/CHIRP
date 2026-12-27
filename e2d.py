# Two separate browser pages. SIMULATED air: each page's sound samples are handed to the other page's real decoder.
import os
from playwright.sync_api import sync_playwright
os.chdir(os.path.dirname(os.path.abspath(__file__)))
hook = "const s=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(t){window.out.push(Array.from(this.buffer.getChannelData(0)));return s.call(this,t)};window.out=[];"
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
    A, B = [br.new_context(viewport={'width':900,'height':900}).new_page() for _ in range(2)]; errs = []
    for g in (A, B):
        g.add_init_script(hook); g.on('pageerror', lambda e: errs.append(str(e))); g.goto('file://'+os.getcwd()+'/duel.html')
    def air():
        for _ in range(4):
            for src, dst in ((A, B), (B, A)):
                src.wait_for_timeout(100)
                for x in src.evaluate('window.out.splice(0)'):
                    dst.evaluate('x=>{const s=new Float32Array(x.length+9000);s.set(x,4000);const r=Modem.decode(s,48000)||Modem.decode(s,44100);if(r&&r.bytes)peer.receive(r.bytes)}', x)
    A.click('text=Create game'); A.wait_for_function('peer.phase==="waiting"'); B.fill('#code', str(A.evaluate('peer.game'))); B.click('text=Join game'); air()
    A.click('text=End turn'); air(); B.click('text=End turn'); air()
    print('in sync:', A.evaluate('JSON.stringify(peer.state)') == B.evaluate('JSON.stringify(peer.state)'), '| round', A.evaluate('peer.state.round'), '| errors', errs)
    A.screenshot(path='/tmp/duel.png')
