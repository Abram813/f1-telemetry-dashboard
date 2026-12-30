const {test,expect}=require('@playwright/test')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const fs=require('node:fs')
const {gunzipSync,gzipSync}=require('node:zlib')
const manifest=()=>JSON.parse(gunzipSync(Buffer.from(fs.readFileSync('dist/manifest.txt','utf8'),'base64')).toString())
const sessionId=s=>[s.year,s.rnd,s.kind].join('-')
const url=pathToFileURL(resolve('dist/index.html')).href
// Deterministic archive responses exercise client behaviour without live APIs.
// Timing-only snapshots retain their real recorded lap times in these fixtures.
async function mockArchive(p, {offline=false, catalog=manifest(),
  readAsset=asset=>JSON.parse(gunzipSync(fs.readFileSync('dist/site/'+asset))),
  traceOffset=()=>0}={}) {
  const sources=new Map()
  await p.route('https://api.openf1.org/**', route => route.fulfill({status:503}))
  await p.route('https://raw.githubusercontent.com/TracingInsights-Archive/**', async route=>{
    if(offline)return route.fulfill({status:503})
    // Leading slash must not shift the year and event indices.
    const parts=new URL(route.request().url()).pathname.split('/').filter(Boolean).map(decodeURIComponent)
    const [owner,year,branch,event,kind,code,file]=parts
    if(owner!=='TracingInsights-Archive'||branch!=='main'||kind!=='Race')return route.fulfill({status:404})
    if(code==='corners.json')return route.fulfill({json:{CornerNumber:[1,2],Distance:[250,750]}})
    const session=catalog.sessions.find(s=>s.year===Number(year)&&s.name===event&&s.kind==='R')
    const asset=session&&catalog.sessionAssets[sessionId(session)]
    if(asset&&!sources.has(asset))sources.set(asset,readAsset(asset))
    const source=sources.get(asset)
    const recorded=source?.drivers.find(d=>d.code===code)?.laps.filter(l=>Number.isFinite(l.time)&&l.time>0)||[]
    const laps=recorded.length?recorded:Array.from({length:15},(_,i)=>({n:i+1,time:80,end:(i+1)*80+300,p:1}))
    if(file==='laptimes.json')return route.fulfill({json:{
      lap:laps.map(l=>l.n),time:laps.map(l=>l.time),drv:laps.map(()=>code),
      compound:laps.map(()=> 'MEDIUM'),stint:laps.map(()=>1),life:laps.map((_,i)=>i+1),
      pos:laps.map(l=>l.p??1),status:laps.map(()=> '1'),iacc:laps.map(()=>true),
      sesT:laps.map(l=>l.end??null),s1:laps.map(l=>l.time*.325),s2:laps.map(l=>l.time*.3375),s3:laps.map(l=>l.time*.3375)}})
    if(!/^\d+_tel\.json$/.test(file||''))return route.fulfill({status:404})
    const n=Number(file.split('_')[0])
    const lap=laps.find(l=>l.n===n)
    if(!lap)return route.fulfill({status:404})
    const duration=lap.time+traceOffset({year:Number(year),event,code,n})
    const count=Math.max(321,Math.ceil(duration*4)+1)
    const clock=Array.from({length:count},(_,i)=>duration*i/(count-1))
    const values=v=>clock.map(()=>v)
    return route.fulfill({json:{tel:{time:clock,distance:clock.map(v=>v/duration*4400),
      speed:values(198),throttle:values(100),brake:values(0),gear:values(6),rpm:values(11000),drs:values(0),
      x:clock.map(v=>Math.sin(v/duration*Math.PI*2)*1000),y:clock.map(v=>Math.cos(v/duration*Math.PI*2)*1000)}}})
  })
}
test('Explore historical sessions, controls, models and mobile display', async({page:p})=>{
  const catalog=manifest()
  test.skip(!['2021-4-R','2021-10-Q'].every(id=>catalog.sessions.some(s=>sessionId(s)===id&&s.hasTelemetry)),'The exact 2021 reference sessions are unavailable; generic hosted coverage test still runs.')
  const errors=[]
  await mockArchive(p)
  p.on('pageerror',err=>errors.push(err.message))
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const select=(name,value)=>p.getByLabel(name,{exact:true}).selectOption(value)
  const go=name=>p.locator('aside').getByTitle(name).click()
  const screenshot=async name=>{if(process.env.SHOTS)await p.screenshot({path:'docs/'+name+'.png'})}
  await p.goto(url)
  await expect(p.locator('h1')).toHaveText('Spanish Grand Prix')
  await expect(p.locator('.map line')).toHaveCount(300)
  await expect(p.locator('.js-plotly-plot')).toHaveCount(1)
  await screenshot('overview')
  await expect(p.locator('aside').getByRole('button',{name:'Overview',exact:true})).toHaveAttribute('aria-current','page')
  await select('Playback speed','4')
  await click('Play')
  await expect.poll(async()=>Number(await p.getByLabel('Timeline').inputValue())).toBeGreaterThan(.5)
  await click('Pause')
  await click('Restart')
  await expect(p.getByLabel('Timeline')).toHaveValue('0')
  for(const layer of ['Throttle','Brake','Drivers','Speed'])await select('Map layer',layer)
  await p.getByLabel('Filter results').fill('Max')
  await expect(p.locator('tbody tr')).toHaveCount(1)
  const file=p.waitForEvent('download')
  await p.getByText('CSV ↓').first().click()
  expect((await file).suggestedFilename()).toBe('results.csv')
  await select('Table','Teams')
  await expect(p.locator('tbody tr')).toHaveCount(10)
  await select('Table','Drivers')
  await expect(p.locator('tbody tr')).toHaveCount(20)
  await click('＋ Driver')
  await click('＋ Driver')
  await select('Driver 4','NOR')
  await select('Lap HAM','3')
  await go('Telemetry')
  await p.reload()
  await expect(p.getByLabel('Driver 4')).toHaveValue('NOR')
  await expect(p.getByLabel('Lap HAM')).toHaveValue('3')
  await expect(p.locator('g.subplot')).toHaveCount(7)
  await p.locator('.plot').scrollIntoViewIfNeeded()
  await p.locator('.nsewdrag').first().hover()
  await expect.poll(async()=>Number(await p.getByLabel('Timeline').inputValue())).toBeGreaterThan(0)
  await click('Pan')
  await click('Reset zoom')
  const png=p.waitForEvent('download')
  await click('PNG ↓')
  expect((await png).suggestedFilename()).toContain('png')
  await click('Remove NOR')
  await click('Remove BOT')
  await go('Race analysis')
  for(const m of ['Lap time','Leader gap','Driver gap','Position'])await select('Race metric',m)
  await screenshot('race')
  await go('Strategy')
  await screenshot('strategy')
  const before=await p.locator('.callout').innerText()
  await p.getByLabel('Wear (s/lap)').fill('0.12')
  await expect(p.locator('.callout')).not.toHaveText(before)
  await select('Stops','1')
  await select('Compound 0','HARD')
  await p.getByLabel('Pit lap 1').fill('77')
  await expect(p.locator('.callout')).toContainText('Enter increasing')
  await go('Models')
  await expect(p.locator('tbody').first()).toContainText('Random forest')
  await select('Target','2')
  await expect(p.locator('.callout')).toContainText('baseline')
  await go('Profiles')
  await select('Season history','2024')
  await select('Profile','Team')
  await expect(p.locator('tbody').last().locator('tr')).toHaveCount(24)
  await select('Season','2024')
  await expect(p.locator('h1')).toHaveText('Profiles')
  await expect(p.getByLabel('Season history')).toHaveValue('2024')
  await go('Overview')
  const archivedRound=catalog.history.find(r=>r.year===2024).rnd
  await select('Grand Prix',String(archivedRound))
  await expect(p.getByRole('heading',{name:'Classification'})).toBeVisible()
  await select('Season','2021')
  await select('Grand Prix','10')
  await select('Session','2021-10-Q')
  await expect(p.locator('h1')).toHaveText('British Grand Prix')
  await expect(p.locator('.picks')).toContainText('1:26.023')
  await p.setViewportSize({width:390,height:844})
  await screenshot('mobile')
  for(const page of ['Overview','Telemetry','Profiles']){
    await go(page)
    expect(await p.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(390)
  }
  expect(errors).toEqual([])
})


test('Hosted season switching, on-demand telemetry and all race workspaces', async ({page:p})=>{
  test.setTimeout(120000)
  const errors=[], requested=[]
  let failOnce=true
  p.on('pageerror',err=>errors.push(err.message))
  await mockArchive(p)
  await p.route('https://apexline.test/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({path:resolve('dist/site/index.html'),contentType:'text/html'})
    if(!/^\/sessions\/\d{4}-\d+-[A-Z0-9]+-[a-f0-9]+\.bin$/.test(path))return route.fulfill({status:404})
    requested.push(path)
    if(failOnce){failOnce=false;return route.fulfill({status:503})}
    await route.fulfill({path:resolve('dist/site'+path),contentType:'application/octet-stream'})
  })
  const select=(name,value)=>p.getByLabel(name,{exact:true}).selectOption(value)
  const go=name=>p.locator('aside').getByRole('button',{name,exact:true}).click()
  const tabs=['Overview','Telemetry','Race analysis','Strategy','Models','Profiles']
  await p.goto('https://apexline.test/')
  const catalog=manifest()
  if(catalog.sessions.length){
    await expect(p.getByText('Session could not load')).toBeVisible()
    await p.getByRole('button',{name:'Retry session'}).click()
  }
  await expect(p.getByRole('heading',{name:'Classification'})).toBeVisible()
  for(const year of [...new Set(catalog.history.map(r=>r.year))].sort()){
    await select('Season',String(year))
    const race=catalog.history.find(r=>r.year===year&&r.name==='Spanish Grand Prix')||catalog.history.find(r=>r.year===year)
    await select('Grand Prix',String(race.rnd))
    await expect(p.locator('h1')).toHaveText(race.name)
    for(const tab of tabs)await expect(p.locator('aside').getByRole('button',{name:tab,exact:true})).toBeVisible()
    await go('Telemetry')
    await expect(p.getByRole('heading',{name:'Telemetry channels'})).toBeVisible()
    await expect(p.getByLabel('Driver 1')).toBeVisible()
    const options=await p.getByLabel('Driver 1').locator('option').allTextContents()
    expect(options.length).toBeGreaterThan(5)
    await go('Race analysis')
    await expect(p.getByRole('heading',{name:'Race progression'})).toBeVisible()
    await go('Strategy')
    await expect(p.getByRole('heading',{name:'Stint history'})).toBeVisible()
    await go('Models')
    const models=catalog.models[year+'-'+race.rnd+'-R']
    if(models?.length){
      await expect(p.getByRole('heading',{name:/^(Forward|Cross-race) validation$/})).toBeVisible()
    }else{
      await expect(p.getByText('Insufficient race data')).toBeVisible()
    }
    await go('Profiles')
    await expect(p.getByLabel('Season history')).toHaveValue(String(year))
    await go('Overview')
  }
  expect(errors).toEqual([])
})

test('Driver colors follow the race team and season without archive telemetry', async ({page:p})=>{
  await mockArchive(p,{offline:true})
  await p.goto(url+'#event=2021-4-R&drivers=ALO,OCO')
  const driverColor=(name,color)=>expect(p.locator('.driver').filter({hasText:name})).toHaveCSS('border-left-color',color)
  const selectedColor=(name,color)=>expect(p.locator('.picks > div').filter({has:p.getByLabel('Lap '+name,{exact:true})})).toHaveCSS('border-left-color',color)
  await driverColor('Fernando Alonso','rgb(0, 144, 255)')
  if(manifest().sessions.some(s=>sessionId(s)==='2021-4-R'&&s.hasTelemetry)){
    await selectedColor('ALO','rgb(0, 144, 255)')
    await selectedColor('OCO','rgb(0, 144, 255)')
    await expect(p.locator('.js-plotly-plot .scatterlayer .js-line').nth(1)).toHaveCSS('stroke-dasharray',/^[1-9]/)
  }
  await p.getByLabel('Season',{exact:true}).selectOption('2023')
  await p.getByLabel('Grand Prix',{exact:true}).selectOption('1')
  await driverColor('Fernando Alonso','rgb(53, 140, 117)')
  await driverColor('Max Verstappen','rgb(54, 113, 198)')
  await p.getByLabel('Season',{exact:true}).selectOption('2024')
  await p.getByLabel('Grand Prix',{exact:true}).selectOption('1')
  await driverColor('Valtteri Bottas','rgb(82, 226, 82)')
})

test('Missing archive trace leaves timing and retry available',async({page:p})=>{
  const catalog=manifest()
  const race=catalog.history.find(r=>r.year===2022&&!catalog.sessions.some(s=>s.year===r.year&&s.rnd===r.rnd&&s.hasTelemetry))
  test.skip(!race,'No race without bundled telemetry')
  await mockArchive(p,{offline:true})
  await p.goto(url+'#event='+race.year+'-'+race.rnd+'-R&page=Telemetry')
  await expect(p.getByRole('heading',{name:'Lap telemetry coverage'})).toBeVisible()
  await expect(p.getByRole('button',{name:'Retry archive'})).toBeVisible()
  await expect(p.getByLabel('Driver 1')).toBeVisible()
  await p.locator('aside').getByRole('button',{name:'Overview',exact:true}).click()
  await expect(p.getByRole('heading',{name:'Classification'})).toBeVisible()
})

// This fixture is deliberately independent of the imported cache. Even a
// fresh build with only results must exercise the real timing-only code path.
test('Hosted timing-only laps use their recorded clocks and retry invalid traces',async({page:p})=>{
  const race=manifest().history.find(r=>r.year===2022&&r.name==='Spanish Grand Prix')
  expect(race).toBeTruthy()
  const drivers=race.rows.map(row=>({code:row.code,name:row.name,team:row.team,color:'999999',position:row.p,
    laps:[[2,96.25],[8,84.5],[42,73.25]].map(([n,time])=>({n,time,end:n*100,compound:'UNKNOWN',age:null,stint:null,status:'',pit:null,out:null,p:row.p,sectors:[null,null,null],reason:'',tr:null}))}))
  const session={year:race.year,rnd:race.rnd,name:race.name,kind:'R',source:'RaceData',archive:true,drivers,weather:null,corners:[]}
  const id=sessionId(session), asset='sessions/'+id+'-test.bin'
  const catalog={sessions:[{...session,drivers:[],hasTelemetry:false}],history:[race],models:{},sessionAssets:{[id]:asset}}
  const packed=gzipSync(JSON.stringify(catalog)).toString('base64')
  const html=fs.readFileSync('dist/site/index.html','utf8').replace(/window\.packed="[^"]+"/, 'window.packed="'+packed+'"')
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  let invalidOnce=true
  await mockArchive(p,{catalog,readAsset:()=>session,traceOffset:({code,n})=>{
    if(code===drivers[0].code&&n===8&&invalidOnce){invalidOnce=false;return 4}
    return 0
  }})
  await p.route('https://apexline.test/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({body:html,contentType:'text/html'})
    if(path==='/'+asset)return route.fulfill({body:gzipSync(JSON.stringify(session)),contentType:'application/octet-stream'})
    return route.fulfill({status:404})
  })
  const lap=p.getByLabel('Lap '+drivers[0].code,{exact:true})
  const summary=p.locator('section').filter({has:p.getByRole('heading',{name:'Lap summary',exact:true})})
  await p.goto('https://apexline.test/#event='+id+'&page=Telemetry')
  await expect(p.getByRole('heading',{name:'Telemetry channels'})).toBeVisible()
  await expect(summary.locator('tbody tr')).toHaveCount(2)
  await expect(summary.locator('tbody tr').first()).toContainText('1:13.250')
  await lap.selectOption('2')
  await expect(summary.locator('tbody tr').first()).toContainText('1:36.250')
  await lap.selectOption('8')
  await expect(p.getByText('trace unavailable for lap 8',{exact:false})).toBeVisible()
  await expect(summary.locator('tbody tr')).toHaveCount(1)
  await expect(p.locator('section').filter({has:p.getByRole('heading',{name:'Recorded lap timing'})})).toContainText('1:24.500')
  await p.getByRole('button',{name:'Retry archive'}).click()
  await expect(summary.locator('tbody tr')).toHaveCount(2)
  await expect(summary.locator('tbody tr').first()).toContainText('1:24.500')
  expect(errors).toEqual([])
})
