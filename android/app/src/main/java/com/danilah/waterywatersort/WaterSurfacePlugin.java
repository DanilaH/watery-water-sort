package com.danilah.waterywatersort;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="WaterSurface")
public class WaterSurfacePlugin extends Plugin {
 @PluginMethod public void icons(PluginCall call){getActivity().runOnUiThread(()->{
  ((MainActivity)getActivity()).setSurfaceIcons(call.getBoolean("top",false),call.getBoolean("bottom",false));
  call.resolve();
 });}
}
