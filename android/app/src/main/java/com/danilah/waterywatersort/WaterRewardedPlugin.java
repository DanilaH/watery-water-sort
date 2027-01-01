package com.danilah.waterywatersort;

import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yandex.mobile.ads.common.*;
import com.yandex.mobile.ads.rewarded.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;
import java.util.Map;
import java.util.LinkedHashMap;
import java.util.HashSet;

/** Award receipt is durable before JS sees success; acknowledgement follows the game save. */
@CapacitorPlugin(name="WaterRewarded")
public class WaterRewardedPlugin extends Plugin {
 private final Handler handler=new Handler(Looper.getMainLooper());
 private RewardedAdLoader loader;
 private PluginCall active;
 private Presentation presentation;
 private final HashSet<Presentation> closing=new HashSet<>();
 private long retryAt=0;
 private boolean foreground=true,destroyed=false;
 private int generation=0;
 private SharedPreferences prefs(){return getContext().getSharedPreferences("water-reward-receipts",0);}
 // One process-wide journal survives Activity recreation even when disk writes fail.
 private static RewardLedger journal;
 private RewardLedger ledger(){if(journal==null)journal=newLedger(prefs());return journal;}
 private static RewardLedger newLedger(final SharedPreferences storage){
  return new RewardLedger(new RewardLedger.Store(){
   public Map<String,String> read(){try{
    JSONArray rows=new JSONArray(storage.getString("pending","[]"));Map<String,String> result=new LinkedHashMap<>();
    for(int i=0;i<rows.length();i++){JSONObject r=rows.getJSONObject(i);String token=r.getString("token"),level=r.getString("level");if(token.isEmpty()||!validTarget(level))throw new IllegalStateException("Invalid receipt");result.put(token,level);}return result;
   }catch(Exception e){throw new IllegalStateException("Receipt journal unavailable",e);}}
   public boolean write(Map<String,String> rows){JSONArray next=new JSONArray();for(Map.Entry<String,String> row:rows.entrySet()){JSObject r=new JSObject();r.put("token",row.getKey());r.put("level",row.getValue());next.put(r);}
    // An unsuccessful SharedPreferences commit can still change its in-memory map.
    // Force another actual write even if a retry serializes the very same receipts.
    return storage.edit().putString("pending",next.toString()).putString("writeId",UUID.randomUUID().toString()).commit();}
  });
 }
 private static boolean validTarget(String target){return RewardLedger.validTarget(target); }
 private JSONArray receipts(){JSONArray result=new JSONArray();for(Map.Entry<String,String> row:ledger().pending().entrySet()){JSObject r=new JSObject();r.put("token",row.getKey());r.put("level",row.getValue());result.put(r);}return result;}
 @PluginMethod public void pending(PluginCall call){getActivity().runOnUiThread(()->{try{if(!ledger().flush())throw new IllegalStateException();JSObject r=new JSObject();r.put("receipts",receipts());call.resolve(r);}catch(Exception e){call.reject("Receipt journal unavailable");}});}
 @PluginMethod public void ack(PluginCall call){getActivity().runOnUiThread(()->{try{if(!ledger().ack(call.getString("token",""))){call.reject("Receipt acknowledgement failed");return;}call.resolve();}catch(Exception e){call.reject("Receipt journal unavailable");}});}
 @PluginMethod public void cancel(PluginCall call){getActivity().runOnUiThread(()->{
  if(active!=null&&presentation==null)finish("closed");
  call.resolve();
 });}
 @PluginMethod public void returnFromReward(PluginCall call){getActivity().runOnUiThread(()->{
  if(presentation!=null&&(presentation.leftHost||presentation.eligibleTap)&&foreground&&getActivity().hasWindowFocus())finish("closed");
  call.resolve();
 });}

 // Each listener owns its original order. An SDK earn racing dismissal may finish
 // that order, but can never close another show or use its receipt.
 private final class Presentation implements RewardedAdEventListener {
  final RewardedAd ad;
  final String order;
  boolean shown,eligibleTap,leftHost;
  JSObject receipt;
  Presentation(RewardedAd ad,String order){this.ad=ad;this.order=order;}
  @Override public void onAdShown(){
   if(this==presentation&&!shown){shown=true;WaterAnalyticsPlugin.ad("rewarded","shown");}
  }
  @Override public void onAdFailedToShow(@NonNull AdError error){
   if(this==presentation){WaterAnalyticsPlugin.ad("rewarded","show_error");finish("failed");}
  }
  @Override public void onAdDismissed(){
   if(this==presentation){WaterAnalyticsPlugin.ad("rewarded","dismissed");finish("closed");}
  }
  @Override public void onAdClicked(){}
  @Override public void onAdImpression(@Nullable ImpressionData data){
   if(this==presentation)WaterAnalyticsPlugin.ad("rewarded","impression");
  }
  @Override public void onRewarded(@NonNull Reward reward){
   if(receipt!=null||destroyed||this!=presentation&&!closing.contains(this))return;
   String token=UUID.randomUUID().toString();
   receipt=new JSObject();receipt.put("token",token);receipt.put("level",order);
   boolean durable=ledger().record(token,order);
   WaterAnalyticsPlugin.ad("rewarded","earned");
   if(!durable)retryWrite(token,receipt,0);
   if(this!=presentation){
    detach();
    if(durable)notifyListeners("receipt",receipt);
   }
  }
  void detach(){
   closing.remove(this);
   try{ad.setAdEventListener(null);}catch(Exception ignored){}
  }
 }

 // Keep an earned but unwritten receipt in the process journal. Bounded retries
 // are independent of ad lifetime and never publish an unconfirmed receipt.
 private void retryWrite(String token,JSObject receipt,int attempt){
  handler.postDelayed(()->{
   if(destroyed||!ledger().pending().containsKey(token))return;
   if(ledger().flush()){
    if(presentation==null||presentation.receipt!=receipt)notifyListeners("receipt",receipt);
   }else if(attempt<2)retryWrite(token,receipt,attempt+1);
  },1000L<<attempt);
 }

 private void unavailable(PluginCall call){
  JSObject r=new JSObject();r.put("status","unavailable");call.resolve(r);
 }
 @PluginMethod public void request(PluginCall call){getActivity().runOnUiThread(()->{
  String level=call.getString("level","");
  if(!validTarget(level)||destroyed||active!=null||BuildConfig.REWARDED_AD_UNIT_ID.isEmpty()){unavailable(call);return;}
  try{
   if(!ledger().flush()){unavailable(call);return;}
   for(Map.Entry<String,String> row:ledger().pending().entrySet())if(level.equals(row.getValue())){
    JSObject r=new JSObject(),existing=new JSObject();existing.put("token",row.getKey());existing.put("level",level);
    r.put("status","rewarded");r.put("receipt",existing);call.resolve(r);return;
   }
  }catch(Exception e){unavailable(call);return;}
  if(!foreground||!getActivity().hasWindowFocus()||System.currentTimeMillis()<retryAt||!FullscreenAds.acquire(this)){unavailable(call);return;}
  retryAt=System.currentTimeMillis()+30000;active=call;int g=++generation;
  handler.postDelayed(()->{if(g==generation&&active!=null&&presentation==null)finish("unavailable");},15000);
  try{YandexAds.initialize(getContext(),()->getActivity().runOnUiThread(()->{
   if(g!=generation||active==null||presentation!=null)return;
   try{
    if(loader==null)loader=new RewardedAdLoader(getActivity());
    WaterAnalyticsPlugin.ad("rewarded","request");
    loader.loadAd(new AdRequest.Builder(BuildConfig.REWARDED_AD_UNIT_ID).build(),new RewardedAdLoadListener(){
     @Override public void onAdFailedToLoad(@NonNull AdRequestError error){
      if(g==generation&&presentation==null){WaterAnalyticsPlugin.ad("rewarded","load_error",error.getCode());finish("unavailable");}
     }
     @Override public void onAdLoaded(@NonNull RewardedAd loaded){
      if(g!=generation||active==null||presentation!=null)return;
      if(!foreground||!getActivity().hasWindowFocus()){finish("closed");return;}
      retryAt=0;WaterAnalyticsPlugin.ad("rewarded","loaded");
      Presentation current=new Presentation(loaded,level);presentation=current;
      try{
       loaded.setAdEventListener(current);
       // A deadline can enable the next trusted tap, never close a live overlay.
       handler.postDelayed(()->{if(current==presentation)current.eligibleTap=true;},1800);
       loaded.show(getActivity());
      }catch(Exception e){if(current==presentation)finish("failed");}
     }
    });
   }catch(Exception e){if(g==generation)finish("failed");}
  }));}catch(Exception e){if(g==generation)finish("failed");}
 });}

 private void finish(String status){
  if(active==null)return;
  PluginCall call=active;Presentation current=presentation;
  active=null;presentation=null;generation++;
  boolean shown=current!=null&&current.shown;
  JSObject receipt=current==null?null:current.receipt;
  if(current==null){
   if(loader!=null)try{loader.cancelLoading();}catch(Exception ignored){}
  }else if(!destroyed&&receipt==null&&"closed".equals(status)){
   // Release the UI immediately. Keep only the original earn listener briefly for
   // an out-of-order callback, including after a verified return without dismissal.
   closing.add(current);handler.postDelayed(current::detach,30000);
  }else current.detach();
  FullscreenAds.release(this,getContext(),shown);
  boolean durable=receipt!=null&&ledger().flush();
  JSObject r=new JSObject();r.put("status",receipt==null?status:durable?"rewarded":"journal_pending");
  r.put("wasShown",shown);if(durable)r.put("receipt",receipt);
  call.resolve(r);
 }
 @Override protected void handleOnPause(){
  foreground=false;
  if(presentation!=null)presentation.leftHost=true;
  else if(active!=null)finish("closed");
 }
 @Override protected void handleOnResume(){foreground=true;}
 @Override protected void handleOnDestroy(){
  destroyed=true;foreground=false;finish("closed");
  for(Presentation p:new HashSet<>(closing))p.detach();
  if(journal!=null)journal.flush();
  loader=null;handler.removeCallbacksAndMessages(null);
 }
}
