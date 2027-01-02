package com.danilah.waterywatersort;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import io.appmetrica.analytics.AppMetrica;
import java.util.*;

@CapacitorPlugin(name="WaterAnalytics")
public class WaterAnalyticsPlugin extends Plugin {
 private static final Set<String> EVENTS=new HashSet<>(Arrays.asList("level_start","level_resume","tutorial_first_two_complete","tutorial_complete","save_recovered","extra_tube_offer","level_complete","level_leave","level_restart","undo","hint_request","hint_result","reward_request","reward_result","reward_granted","save_error","hint_spent","hint_shop","hint_purchase","coins_earned","interstitial_request","interstitial_result","shuffle_request","shuffle_result","boost_spent","boost_purchase","next_tap","next_foreground","boost_offer","coins_offer","attempt_first_select","attempt_first_move","attempt_first_color","next_input","next_decision","next_open","save_load","stall_detected","hint_applied","attempt_resume_move","recovery_offer","recovery_result"));
 private static final Set<String> KEYS=new HashSet<>(Arrays.asList("level","stage","revision","moves","extra","reason","status","stars","first","active_ms","amount","balance","hints","attempt_id","transition_id","source_stage","destination"));
 static volatile String bootId;
 static void ad(String format,String phase){ ad(format,phase,null); }
 static void ad(String format,String phase,Integer sdkCode){
  if(!WaterApplication.analyticsReady)return;
  try{
   Map<String,Object> fields=new HashMap<>();
   fields.put("format",format);
   if(sdkCode!=null)fields.put("sdk_code",sdkCode);
   if(bootId!=null)fields.put("boot_id",bootId);
   AppMetrica.reportEvent("ad_"+phase,fields);
  }catch(RuntimeException | LinkageError ignored){}
 }
 @PluginMethod public void startup(PluginCall call) {
  String stage=call.getString("stage"), reason=call.getString("reason");
  MainActivity activity=(MainActivity)getActivity();
  activity.runOnUiThread(() -> {
   if (activity.startup != null) activity.startup.mark(stage,reason);
   call.resolve();
  });
 }
 @PluginMethod public void event(PluginCall call){
  boolean sent=false;String name=call.getString("name","");JSObject data=call.getObject("data");
  if(WaterApplication.analyticsReady&&EVENTS.contains(name)&&data!=null){try{
   Map<String,Object> fields=new HashMap<>();Iterator<String> keys=data.keys();
   while(keys.hasNext()){String key=keys.next();Object value=data.opt(key);if(KEYS.contains(key)&&(value instanceof Boolean||value instanceof Number||value instanceof String&&((String)value).length()<=80))fields.put(key,value);}
   if(bootId!=null)fields.put("boot_id",bootId);
   AppMetrica.reportEvent(name,fields);sent=true;
  }catch(RuntimeException | LinkageError ignored){}}
  JSObject result=new JSObject();result.put("sent",sent);call.resolve(result);
 }
}
