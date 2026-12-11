// Regenerate after editing app files; --check is the publication gate.
// Node built-ins only. Generated metadata never contains local user data.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const files=[
  'index.html','styles.css','refinements.css','tracker.css',
  'app.js','core.js','tracker-view.js','training-plan.js','pdf.js','pwa.js','github-backup.js','intervals-sync.js',
  'logo.svg','manifest.webmanifest',
  'icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png',
];
const digest=content=>createHash('sha256').update(content).digest('hex');
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
if(typeof version!=='string'||!/^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(version))throw new Error('package.json needs a valid release version.');
const assets=Object.fromEntries(await Promise.all(files.map(async name=>[name,digest(await readFile(path.join(root,name)))])));
// Stamp the top-level worker and its import URL for browsers that only check sw.js.
// Normalize the previous stamp first to avoid a self-referential release hash.
const source=await readFile(path.join(root,'sw.js'),'utf8');
const marker=/^importScripts\('\.\/version\.js(?:\?build=[a-f0-9]{64})?'\);$/m;
if(!marker.test(source))throw new Error('Missing version import in sw.js.');
const template=source.replace(marker,"importScripts('./version.js');");
const build=digest(JSON.stringify({version,worker:digest(template),assets}));
const generated=template.replace(marker,`importScripts('./version.js?build=${build}');`);
// Include the generated worker itself so worker-only changes get a new cache.
const worker=digest(generated);
const id=digest(JSON.stringify({version,worker,assets}));
const release={version,id,assets};
const outputs={
  'sw.js':generated,
  'version.json':JSON.stringify(release,null,2)+'\n',
  'version.js':'globalThis.PISTA_RELEASE = '+JSON.stringify(release,null,2)+';\n',
};
if(process.argv.includes('--check')){
  for(const [name,expected] of Object.entries(outputs)){
    const actual=await readFile(path.join(root,name),'utf8').catch(()=>null);
    if(actual!==expected)throw new Error(`${name} is out of date. Run npm run release:build before committing this release.`);
  }
  console.log(`Release ${version} (${id.slice(0,12)}): all ${files.length} app files verified.`);
}else{
  for(const [name,content] of Object.entries(outputs))await writeFile(path.join(root,name),content);
  console.log(`Built release ${version} (${id.slice(0,12)}) from ${files.length} app files.`);
}
