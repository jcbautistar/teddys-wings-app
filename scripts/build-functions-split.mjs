// Arma las funciones de pago en dos archivos (index.js = la función, core.js = las reglas), como están publicadas en Supabase.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
const R = new URL('../', import.meta.url).pathname;
const base={bundle:true,format:'esm',platform:'neutral',target:'es2022',external:['npm:*'],define:{'process.env.EXPO_PUBLIC_SUPABASE_URL':'undefined','process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'undefined'},charset:'utf8'};
for (const fn of ['create-order','mp-webhook','check-payment','switch-to-cash','add-tip']) {
  const need={};
  for (const f of [`supabase/functions/${fn}/index.ts`,'supabase/functions/_shared/mp.ts'])
    for (const m of fs.readFileSync(R+f,'utf8').matchAll(/import \{([^}]*)\} from '(?:\.\.\/)+(src\/core\/[^']+)'/g))
      for (const n of m[1].split(',').map(x=>x.trim()).filter(x=>x&&!x.startsWith('type '))) (need[m[2]]??=new Set()).add(n);
  const out=`${R}dist-functions/${fn}/`; fs.mkdirSync(out,{recursive:true});
  await esbuild.build({...base,stdin:{contents:Object.entries(need).map(([f,n])=>`export {${[...n].join(',')}} from '${R}${f}';`).join('\n'),resolveDir:R},minifyWhitespace:true,minifySyntax:true,outfile:out+'core.js'});
  await esbuild.build({...base,entryPoints:[R+`supabase/functions/${fn}/index.ts`],minifyWhitespace:true,minifySyntax:true,outfile:out+'index.js',plugins:[{name:'core',setup(b){b.onResolve({filter:/src\/core\//},()=>({path:'./core.js',external:true}))}}]});
}
