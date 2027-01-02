"""Black-box smoke of the installed, signed APK on the Pixel 6 CI emulator."""
import argparse,hashlib,json,subprocess,time,re,xml.etree.ElementTree as ET
from pathlib import Path

OUT=Path('device-smoke')
NEXT='Играть · уровень 2'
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

def start():
    adb('shell','am','start','-W','-n',PKG+'/.MainActivity')

def stop():
    adb('shell','input','keyevent','KEYCODE_HOME')
    # Allow WebView to persist the previous foreground session before killing it.
    time.sleep(6)
    adb('shell','am','force-stop',PKG)

def pour(a,b):
    # Real touchscreen input also runs the native audio and haptic paths.
    for tube in (a,b):
        click(f'Колба {tube}.', prefix=True)

def play_first_level(fresh):
    start()
    click('Играть',capture='01-home')
    expect('Уровень 1')
    shot('02-level-1')
    pour(2,4)
    shot('03-first-pour')
    if fresh:
        stop()
        start()
        click('Продолжить')
        expect('Уровень 1')
    pour(1,2)
    pour(4,1)
    expect('Дальше')
    shot('04-victory')
    stop()

def resume_after_win():
    start()
    click(NEXT,capture='04b-next-home')
    expect('Уровень 2')
    expect('Колба 2.')
    shot('05-level-2')

def check_crashes():
    crashes=adb('logcat','-d','-s','AndroidRuntime:E')
    (OUT/'crashes.txt').write_text(crashes)
    assert 'FATAL EXCEPTION' not in crashes,crashes

def fresh_smoke():
    adb('shell','am','force-stop',PKG)
    adb('logcat','-c')
    play_first_level(fresh=True)
    resume_after_win()
    click('Пауза')
    shot('06-pause')
    click('Настройки')
    expect('Звуки')
    shot('07-preferences')
    click('Назад')
    click('Продолжить')
    adb('shell','input','keyevent','KEYCODE_HOME')
    time.sleep(1)
    start()
    time.sleep(2)
    expect('Уровень 2')
    shot('08-returned')
    stop()
    start()
    click('Продолжить')
    expect('Уровень 2')
    shot('09-restored')
    check_crashes()
    (OUT/'result.txt').write_text('PASS: cold start, pours, mid-game restart, victory, cold next level, pause, preferences, background/resume, force-stop/save restoration\n')
    print('DEVICE SMOKE PASSED')

def installed(expected_code):
    dump=adb('shell','dumpsys','package',PKG)
    def value(pattern):
        m=re.search(pattern,dump)
        assert m,'Missing package field: '+pattern
        return m.group(1).strip()
    code=int(value(r'\bversionCode=(\d+)\b'))
    assert code==expected_code,(code,expected_code)
    return {'versionCode':code,'uid':int(value(r'\b(?:userId|appId)=(\d+)\b')),
            'firstInstallTime':value(r'\bfirstInstallTime=([^\r\n]+)')}

def upgrade_smoke(old,new):
    # Install only into a clean, disposable CI emulator. Never remove an
    # installation that could have belonged to someone else.
    if not adb('get-serialno').strip().startswith('emulator-'):
        raise RuntimeError('Upgrade smoke requires an emulator')
    def present():
        return 'package:'+PKG in adb('shell','pm','list','packages',PKG).splitlines()
    if present():
        raise RuntimeError('Upgrade smoke requires a clean emulator')
    adb('logcat','-c')
    adb('install',str(old))
    try:
        before=installed(66)
        play_first_level(fresh=False)
        # Observe the actual persisted victory in 0.65.0 before replacing it.
        start()
        click('Продолжить')
        expect('Дальше')
        shot('04a-old-restored')
        stop()
        adb('install','-r',str(new))
        after=installed(67)
        assert before['uid']==after['uid'] and before['firstInstallTime']==after['firstInstallTime'],(before,after)
        resume_after_win()
        check_crashes()
        result={'package':PKG,'before':before,'after':after,'sameInstall':True,
                'baselineColdVictory':True,'homeButton':NEXT,'stage':2,
                'oldSha256':hashlib.sha256(old.read_bytes()).hexdigest(),
                'newSha256':hashlib.sha256(new.read_bytes()).hexdigest()}
    except Exception:
        (OUT/'crashes.txt').write_text(adb('logcat','-d','-s','AndroidRuntime:E'))
        raise
    finally:
        adb('uninstall',PKG)
        assert not present(),'Upgrade installation was not removed'
    (OUT/'upgrade-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    (OUT/'result.txt').write_text('PASS: signed 66 to 67, cold victory, same UID and install time, direct level 2, clean uninstall\n')
    print('SIGNED UPGRADE PASSED')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--upgrade',nargs=2,type=Path,metavar=('BASELINE','CANDIDATE'))
    args=parser.parse_args()
    if args.upgrade:
        OUT=Path('release-upgrade')
    OUT.mkdir(exist_ok=True)
    if args.upgrade:
        upgrade_smoke(*args.upgrade)
    else:
        fresh_smoke()
