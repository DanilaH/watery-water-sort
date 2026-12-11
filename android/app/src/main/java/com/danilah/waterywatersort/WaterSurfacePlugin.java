package com.danilah.waterywatersort;

import com.getcapacitor.*;
import android.view.accessibility.AccessibilityManager;
import android.content.Context;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="WaterSurface")
public class WaterSurfacePlugin extends Plugin {
 private AccessibilityManager manager;
 private final AccessibilityManager.TouchExplorationStateChangeListener changed=enabled->notifyListeners("explorationChanged",state(enabled));
 private JSObject state(boolean enabled){JSObject s=new JSObject();s.put("enabled",enabled);return s;}
 @Override public void load(){manager=(AccessibilityManager)getContext().getSystemService(Context.ACCESSIBILITY_SERVICE);if(manager!=null)manager.addTouchExplorationStateChangeListener(changed);}
 @PluginMethod public void exploration(PluginCall call){call.resolve(state(manager!=null&&manager.isTouchExplorationEnabled()));}
 @Override protected void handleOnDestroy(){if(manager!=null)manager.removeTouchExplorationStateChangeListener(changed);}
 @PluginMethod public void icons(PluginCall call){getActivity().runOnUiThread(()->{
  ((MainActivity)getActivity()).setSurfaceIcons(call.getBoolean("top",false),call.getBoolean("bottom",false));
  call.resolve();
 });}
}
