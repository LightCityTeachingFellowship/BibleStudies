import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import { minify as minifyJs } from 'terser';
import CleanCSS from 'clean-css';
import { minify as minifyHtml } from 'html-minifier-terser';

const root = resolve(process.argv[2] || '');
if (!process.argv[2] || !['_site', '_windows-build-latest'].includes(root.split(/[\\/]/).at(-1)) && !/^_windows-build-pending-[a-f0-9]{32}$/.test(root.split(/[\\/]/).at(-1))) throw Error('Expected a generated website build folder.');
async function walk(dir) {
 const result = [];
 for (const item of await readdir(dir, {withFileTypes:true})) {
  const path = join(dir,item.name);
  if (item.isSymbolicLink()) throw Error(`Build contains a symbolic link: ${path}`);
  if (item.isDirectory()) result.push(...await walk(path));
  else if (item.isFile()) result.push(path);
 }
 return result;
}
let count=0,before=0,after=0;
for (const folder of ['v2','script','style']) for (const file of await walk(join(root,folder))) {
 const extension=extname(file).toLowerCase();
 if (!['.css','.mjs','.js','.html'].includes(extension) || file.endsWith('.min.js') || (extension === '.html' && folder !== 'v2')) continue;
 const source=await readFile(file,'utf8'); let result;
 if (extension==='.css') {
  // clean-css does not understand @scope and can move scoped rules outside it.
  // Leave these styles intact until the optimizer can preserve their scope.
  if (/@scope\b/i.test(source)) continue;
  const output=new CleanCSS({level:1,rebase:false}).minify(source);
  if(output.errors.length) throw Error(`${file}: ${output.errors.join('; ')}`);
  result=output.styles;
 } else if (extension==='.mjs' || extension==='.js') {
  result=(await minifyJs(source,{module:extension==='.mjs',compress:false,mangle:false,format:{comments:'some'}})).code;
 } else {
  result=await minifyHtml(source,{collapseWhitespace:true,conservativeCollapse:true,removeComments:false,removeAttributeQuotes:false,minifyJS:false,minifyCSS:false});
 }
 if (typeof result!=='string' || !result.length) throw Error(`Could not optimize ${file}`);
 before+=Buffer.byteLength(source);after+=Buffer.byteLength(result);count++;
 await writeFile(file,result,'utf8');
}
console.log(`Optimized ${count} built files: ${before} to ${after} bytes.`);
