module.exports = {
  testDir:'e2e', workers:1, timeout:60000,
  use: { viewport:{width:1440,height:960}, launchOptions:process.env.SINGLE_PROCESS?{args:['--single-process','--no-zygote']}:{} }
}
