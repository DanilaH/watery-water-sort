import {build} from 'esbuild';
await build({entryPoints:['tools/android-save-profile.ts'],outfile:'android/app/src/androidTest/assets/qa61/profile.js',bundle:true,minify:true,globalName:'WaterProfile61',platform:'browser',format:'iife',target:'es2022'});
