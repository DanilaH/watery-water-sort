import {test,expect,vi} from 'vitest';
import {Rewarded,type Receipt} from '../src/platform/rewarded';
const bridge=vi.hoisted(()=>({addListener:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true},registerPlugin:()=>bridge}));

test('late listener registration is removed without delivering into a disposed WebView',async()=>{
 let ready!:(handle:{remove:()=>Promise<void>})=>void;
 let deliver!:(r:Receipt)=>void;
 bridge.addListener.mockImplementation((name:string,fn:typeof deliver)=>{
  expect(name).toBe('receipt');deliver=fn;
  return new Promise(resolve=>ready=resolve);
 });
 const receive=vi.fn(),remove=vi.fn().mockResolvedValue(undefined);
 const dispose=new Rewarded().observe(receive);
 dispose!();ready({remove});await Promise.resolve();
 deliver({token:'late',level:'coins:order'});
 expect(remove).toHaveBeenCalledOnce();expect(receive).not.toHaveBeenCalled();
});

test('missing native receipt listener cannot block startup',async()=>{
 bridge.addListener.mockImplementationOnce(()=>{throw Error('Plugin unavailable');}).mockRejectedValueOnce(Error('No handle'));
 expect(()=>new Rewarded().observe(vi.fn())).not.toThrow();
 expect(()=>new Rewarded().observe(vi.fn())).not.toThrow();
 await Promise.resolve();
});
