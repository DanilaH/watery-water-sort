import {test,expect,vi,afterEach} from 'vitest';
const motor=vi.hoisted(()=>({configure:vi.fn(),impact:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true},registerPlugin:()=>motor}));
import {TouchFeedback} from '../src/platform/haptics';
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();vi.useRealTimers();});

test('disable, resume, out-of-order configure and a hidden page invalidate pending pulses',async()=>{
 vi.stubGlobal('document',{hidden:false});
 const configs:(()=>void)[]=[];
 motor.configure.mockImplementation(()=>new Promise<void>(r=>configs.push(r)));
 const h=new TouchFeedback();
 h.play('accept');h.enabled=false;h.enabled=true;h.play('color');h.blocked=true;h.blocked=false;h.refresh();
 h.play('victoryPeak');h.play('land');
 for(const release of configs.reverse())release();
 await Promise.resolve();await Promise.resolve();
 expect(motor.impact).toHaveBeenCalledTimes(1);
 expect(motor.impact).toHaveBeenCalledWith(expect.objectContaining({event:'victoryPeak',epoch:motor.configure.mock.calls.at(-1)?.[0].epoch}));
 h.refresh();h.play('accept');vi.stubGlobal('document',{hidden:true});configs.at(-1)?.();
 await Promise.resolve();await Promise.resolve();expect(motor.impact).toHaveBeenCalledTimes(1);
});

test('late, missing and rejecting bridges are harmless',async()=>{
 vi.useFakeTimers();vi.stubGlobal('document',{hidden:false});
 motor.configure.mockResolvedValue(undefined);
 const h=new TouchFeedback();h.play('select');vi.advanceTimersByTime(200);
 await Promise.resolve();await Promise.resolve();expect(motor.impact).not.toHaveBeenCalled();
 motor.configure.mockImplementation(()=>{throw new Error('absent');});
 expect(()=>{h.refresh();h.play('ui');}).not.toThrow();
 motor.configure.mockRejectedValue(new Error('offline'));h.refresh();h.play('select');
 await Promise.resolve();await Promise.resolve();expect(motor.impact).not.toHaveBeenCalled();
});
