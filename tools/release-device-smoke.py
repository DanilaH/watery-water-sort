"""Black-box smoke of the installed, signed APK on the Pixel 6 CI emulator."""
import subprocess,time,re,xml.etree.ElementTree as ET
from pathlib import Path

OUT=Path('device-smoke');OUT.mkdir(exist_ok=True)
PKG='com.danilah.waterywatersort'
def adb(*args):
    return subprocess.check_output(['adb',*args],text=True,stderr=subprocess.STDOUT,timeout=30)
def read_tree():
    for attempt in range(2):
        try:
            adb('shell','uiautomator','dump','/sdcard/smoke.xml')
            return ET.fromstring(adb('shell','cat','/sdcard/smoke.xml'))
        except (subprocess.CalledProcessError, ET.ParseError) as error:
            print('Accessibility tree not ready:', getattr(error, 'output', str(error)), flush=True)
            if attempt == 1:
                raise
            time.sleep(2)
def launcher_wait(tree):
    # A just-booted Pixel 6 can put its launcher's ANR above a healthy game.
    # Only acknowledge Android's "Wait" for that exact system dialog.
    system=[n for n in tree.iter('node') if n.get('package')=='android']
    def title(n):
        return n.get('text','').replace('’',"'").strip(' \u202a\u202c\u200e')
    if not any(title(n)=="Pixel Launcher isn't responding" for n in system):
        return None
    for node in system:
        if node.get('enabled')!='true' or node.get('text')!='Wait':
            continue
        bounds=list(map(int,re.findall(r'-?\d+',node.get('bounds',''))))
        if len(bounds)!=4:
            continue
        x,y,r,b=bounds
        if r>x>=0 and b>y>=0:
            return str((x+r)//2),str((y+b)//2)
    return None

def ui():
    tree=read_tree()
    for _ in range(2):
        point=launcher_wait(tree)
        if not point:
            return tree
        print('Pixel Launcher stalled on the emulator. Waiting for the launcher.',flush=True)
        adb('shell','input','tap',*point)
        time.sleep(2)
        tree=read_tree()
    return tree

def click(label, prefix=False, capture=None):
    deadline=time.monotonic()+25
    while time.monotonic()<deadline:
        tree=ui()
        matches=[n for n in tree.iter('node') if any((s.startswith(label) if prefix else s==label) for s in (n.get('text',''),n.get('content-desc','')))]
        for n in matches:
            nums=list(map(int,re.findall(r'\d+',n.get('bounds',''))))
            if len(nums)==4 and nums[2]>nums[0] and nums[3]>nums[1] and n.get('enabled')=='true' and n.get('clickable')=='true':
                if capture:
                    shot(capture)
                    # A launcher ANR can appear during the two-second capture.
                    # Reacquire Play after the existing system-only Wait handler.
                    if launcher_wait(read_tree()):
                        break
                adb('shell','input','tap',str((nums[0]+nums[2])//2),str((nums[1]+nums[3])//2))
                time.sleep(2)
                return
        time.sleep(.5)
    if capture:
        shot('missing-'+capture)
    raise AssertionError('Missing control: '+label)
def shot(name):
    time.sleep(2)
    with (OUT/(name+'.png')).open('wb') as f:
        subprocess.run(['adb','exec-out','screencap','-p'],stdout=f,check=True)
    print('Captured: '+name, flush=True)
def expect(label):
    tree=ui()
    assert any(label in (n.get('text','')+' '+n.get('content-desc','')) for n in tree.iter('node')),label

adb('shell','am','force-stop',PKG)
adb('logcat','-c')
adb('shell','am','start','-W','-n',PKG+'/.MainActivity')
click('Играть',capture='01-home')
expect('Уровень 1')
shot('02-level-1')
# Real touchscreen input unlocks the audio context and runs the native haptic path.
def pour(a,b):
    for tube in (a,b):
        click(f'Колба {tube}.', prefix=True)
pour(2,4)
shot('03-first-pour')
def kill_and_restore():
    adb('shell','input','keyevent','KEYCODE_HOME')
    time.sleep(1)
    adb('shell','am','force-stop',PKG)
    adb('shell','am','start','-W','-n',PKG+'/.MainActivity')
    click('Продолжить')
kill_and_restore()
expect('Уровень 1')
pour(1,2)
pour(4,1)
expect('Дальше')
shot('04-victory')
kill_and_restore()
expect('Дальше')
click('Дальше →')
expect('Уровень 2')
shot('05-level-2')
click('Пауза')
shot('06-pause')
click('Настройки')
expect('Звуки')
shot('07-preferences')
# Close preferences to pause, then resume through real screen controls.
click('Назад')
click('Продолжить')
adb('shell','input','keyevent','KEYCODE_HOME')
time.sleep(1)
adb('shell','am','start','-W','-n',PKG+'/.MainActivity')
time.sleep(2)
expect('Уровень 2')
shot('08-returned')
adb('shell','am','force-stop',PKG)
adb('shell','am','start','-W','-n',PKG+'/.MainActivity')
time.sleep(6)
click('Продолжить')
expect('Уровень 2')
shot('09-restored')
crashes=adb('logcat','-d','-s','AndroidRuntime:E')
(OUT/'crashes.txt').write_text(crashes)
assert 'FATAL EXCEPTION' not in crashes,crashes
(OUT/'result.txt').write_text('PASS: cold start, real pours, victory, next level, pause, preferences, background/resume, force-stop/save restoration\n')
print('DEVICE SMOKE PASSED')
