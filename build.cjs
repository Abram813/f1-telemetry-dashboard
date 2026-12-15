const fs = require('node:fs')
const read = file => fs.readFileSync(file,'utf8')
const {execFileSync} = require('node:child_process')
execFileSync(process.env.PYTHON || (fs.existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python'),['-m','apex.export'])
const script = require('esbuild').buildSync({entryPoints:['web/main.tsx'],bundle:true,minify:true,write:false,define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text
const inline = source => '<script>'+source.replace(/<\/script/gi,'<\\/script')+'</script>'
const favicon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 30"><rect width="36" height="30" rx="4" fill="#101319"/><path fill="#ff3846" d="M2 26 16 2h8L10 26zm13 0L26 5l10 21h-9l-3-8-5 8z"/></svg>'
const html = '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,'+Buffer.from(favicon).toString('base64')+'"><title>Apexline · Race analytics</title><style>'+read('web/style.css')+'</style><body><div id="root"><div class="skeleton">Loading session data…</div></div>'+inline(read('dist/plot.js'))+inline('window.packed="'+read('dist/data.txt')+'"')+inline(script)+'</body></html>'
fs.writeFileSync('dist/index.html',html)
console.log('Standalone dashboard',Buffer.byteLength(html),'bytes')
