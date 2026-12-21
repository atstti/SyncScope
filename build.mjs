import {readFileSync as read, writeFileSync as write} from 'node:fs';
import {build} from 'esbuild';
const content=f=>read(f,'utf8');
const bundle=await build({entryPoints:['src/app.mjs'],bundle:true,write:false,minify:true,target:'es2022'});
const hevc='node_modules/@hevcjs/core/';
const wasm=read(hevc+'dist/wasm/hevc-decode.wasm').toString('base64');
const init='(()=>{'+content(hevc+'dist/wasm/hevc-decode.js')+
  '\nwindow.HEVCDecoderModule=()=>HEVCDecoderModule({locateFile:()=>"data:application/wasm;base64,'+wasm+'"});})();';
const html=content('src/template.html')
.replace('/*STYLE*/',()=>content('src/style.css'))
.replace('HEVC_LICENSE',()=>content(hevc+'LICENSE'))
.replace('LICENSE_TEXT',()=>content('node_modules/mediabunny/LICENSE').replaceAll('<','&lt;'))
.replace('/*SCRIPT*/',()=>init+bundle.outputFiles[0].text);
write('docs/index.html',html);
