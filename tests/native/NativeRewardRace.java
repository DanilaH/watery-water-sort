package com.danilah.waterywatersort;

import android.content.SharedPreferences;
import android.os.Handler;
import android.view.View;
import com.getcapacitor.*;
import com.yandex.mobile.ads.banner.*;
import com.yandex.mobile.ads.common.*;
import com.yandex.mobile.ads.rewarded.*;
import org.json.JSONArray;

public class NativeRewardRace {
 static void check(boolean b,String s){if(!b)throw new AssertionError(s);}
 static PluginCall request(WaterRewardedPlugin p,String level){
  PluginCall call=new PluginCall();call.data.put("level",level);p.request(call);return call;
 }
 static void done(PluginCall call,String status){
  check(call.resolutions==1&&status.equals(call.result.get("status")),"result: "+call.result);
  check(!FullscreenAds.busy(),"fullscreen lock leaked");
 }
 static JSONArray pending(WaterRewardedPlugin p){
  PluginCall query=new PluginCall();p.pending(query);return (JSONArray)query.result.get("receipts");
 }
 static void ack(WaterRewardedPlugin p,JSObject receipt){
  check(pending(p).size()==1&&pending(p).get(0).equals(receipt),"expected one matching durable receipt");
  PluginCall call=new PluginCall();call.data=receipt;p.ack(call);
  check(call.error==null&&pending(p).isEmpty(),"receipt did not clear");
 }
 static class Fixture {
  final WaterRewardedPlugin plugin=new WaterRewardedPlugin();
  final PluginCall call=request(plugin,"coins:original");
  final RewardedAd ad=new RewardedAd();
  final RewardedAdEventListener events;
  Fixture(){
   RewardedAdLoader.pending.onAdLoaded(ad);events=ad.listener;
   check(ad.shows==1&&call.resolutions==0&&FullscreenAds.busy(),"show not pending");
  }
 }
 public static void main(String[] args){
  int passed=0;
  {WaterRewardedPlugin p=new WaterRewardedPlugin();PluginCall call=request(p,"coins:load");
   Handler.loadTimer.run();RewardedAd late=new RewardedAd();RewardedAdLoader.pending.onAdLoaded(late);
   check(late.shows==0,"late load auto-opened an ad");done(call,"unavailable");passed++;}
  {WaterRewardedPlugin p=new WaterRewardedPlugin();PluginCall call=request(p,"coins:cancel");
   p.cancel(new PluginCall());done(call,"closed");check(pending(p).isEmpty(),"cancel earned");passed++;}
  {Fixture f=new Fixture();RewardedAdLoader.pending.onAdLoaded(f.ad);
   RewardedAdLoader.pending.onAdFailedToLoad(new AdRequestError());
   check(f.ad.shows==1&&f.call.resolutions==0,"duplicate load replaced an active presentation");
   f.plugin.cancel(new PluginCall());f.plugin.returnFromReward(new PluginCall());Handler.loadTimer.run();
   check(f.call.resolutions==0,"early tap or timer dismissed ad");
   Handler.trustTimer.run();f.plugin.getActivity().focused=false;f.plugin.returnFromReward(new PluginCall());
   check(f.call.resolutions==0,"unfocused tap dismissed ad");
   f.plugin.getActivity().focused=true;f.plugin.returnFromReward(new PluginCall());done(f.call,"closed");
   check(Boolean.FALSE.equals(f.call.result.get("wasShown"))&&pending(f.plugin).isEmpty(),"silent show created an impression or reward");passed++;}
  {Fixture f=new Fixture();f.events.onAdShown();f.plugin.handleOnPause();f.plugin.returnFromReward(new PluginCall());
   check(f.call.resolutions==0,"pause became a dismissal");f.plugin.handleOnResume();
   check(f.call.resolutions==0,"resume became a dismissal");f.plugin.returnFromReward(new PluginCall());
   done(f.call,"closed");check(Boolean.TRUE.equals(f.call.result.get("wasShown"))&&pending(f.plugin).isEmpty(),"return granted coins");passed++;}
  {Fixture f=new Fixture();f.events.onAdShown();f.events.onRewarded(new Reward());f.events.onRewarded(new Reward());
   f.events.onAdDismissed();f.events.onAdDismissed();done(f.call,"rewarded");
   JSObject receipt=(JSObject)f.call.result.get("receipt");int loads=RewardedAdLoader.loads;
   PluginCall again=request(f.plugin,"coins:original");done(again,"rewarded");
   check(receipt.equals(again.result.get("receipt"))&&RewardedAdLoader.loads==loads,"retry showed a second ad");
   ack(f.plugin,receipt);f.events.onRewarded(new Reward());check(pending(f.plugin).isEmpty(),"duplicate earn survived ack");passed++;}
  {Fixture f=new Fixture();f.events.onAdDismissed();done(f.call,"closed");
   PluginCall next=request(f.plugin,"coins:new");RewardedAd newer=new RewardedAd();RewardedAdLoader.pending.onAdLoaded(newer);
   f.events.onRewarded(new Reward());f.events.onAdDismissed();f.events.onRewarded(new Reward());
   check(f.plugin.receipts.size()==1&&next.resolutions==0&&FullscreenAds.busy(),"late callback corrupted new show");
   JSObject receipt=f.plugin.receipts.get(0);check("coins:original".equals(receipt.get("level")),"wrong earn order");ack(f.plugin,receipt);
   newer.listener.onAdDismissed();done(next,"closed");passed++;}
  {Fixture f=new Fixture();SharedPreferences.writable=false;f.events.onRewarded(new Reward());f.events.onAdDismissed();
   done(f.call,"journal_pending");check(!f.call.result.containsKey("receipt")&&f.plugin.receipts.isEmpty(),"unwritten receipt leaked");
   SharedPreferences.writable=true;Handler.retry.run();check(f.plugin.receipts.size()==1,"missing deferred delivery");
   ack(f.plugin,f.plugin.receipts.get(0));passed++;}
  {Fixture f=new Fixture();f.events.onAdFailedToShow(new AdError());f.events.onRewarded(new Reward());done(f.call,"failed");
   check(pending(f.plugin).isEmpty(),"failed show earned a reward");passed++;}
  {Fixture f=new Fixture();f.plugin.handleOnDestroy();f.events.onAdDismissed();f.events.onRewarded(new Reward());done(f.call,"closed");
   check(pending(f.plugin).isEmpty(),"disposed ad granted a reward");passed++;}
  System.out.println("Actual WaterRewardedPlugin: "+passed+" native control-flow scenarios passed");
  banner();
 }
 static void banner(){
  WaterAdsPlugin p=new WaterAdsPlugin();p.load();
  JSObject slot=new JSObject(),view=new JSObject();
  slot.put("x",0);slot.put("y",784);slot.put("width",390);slot.put("height",60);
  view.put("width",390);view.put("height",844);
  PluginCall call=new PluginCall();call.data.put("visible",true);call.data.put("slot",slot);call.data.put("viewport",view);
  p.banner(call);View container=p.getActivity().root.last;BannerAdEventListener stale=BannerAdView.listener;
  stale.onAdLoaded();p.banner(call);check(BannerAdView.loads==1&&container.visibility==View.VISIBLE,"stable geometry reloaded");
  Object owner=new Object();FullscreenAds.acquire(owner);p.handleOnPause();FullscreenAds.release(owner,p.getContext(),false);
  p.handleOnResume();stale.onAdLoaded();check(container.visibility==View.INVISIBLE,"banner returned before remeasurement");
  p.banner(call);check(container.visibility==View.VISIBLE&&BannerAdView.loads==1,"recheck recreated banner");
  call.data.remove("slot");p.banner(call);check(container.visibility==View.INVISIBLE,"missing bounds kept stale banner visible");
  call.data.put("slot",slot);slot.put("width",370);p.banner(call);stale.onAdFailedToLoad(new AdRequestError());
  PluginCall diag=new PluginCall();p.bannerDiagnostics(diag);
  check(BannerAdView.loads==2&&!diag.result.get("text").toString().contains("load error"),"stale callback changed new banner");
  p.handleOnDestroy();System.out.println("Actual WaterAdsPlugin: banner lifecycle and stale callback checks passed");
 }
}
