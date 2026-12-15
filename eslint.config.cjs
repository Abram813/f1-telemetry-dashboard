const ts=require('typescript')
const rules={'no-unreachable':'error','no-dupe-keys':'error','no-constant-condition':'error','no-debugger':'error','no-self-assign':'error','no-unsafe-finally':'error','no-fallthrough':'error'}
module.exports=[
  {files:['web/**/*.ts','web/**/*.tsx'],rules, processor:{
    preprocess(source,fileName){
      return [ts.transpileModule(source,{fileName,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText]
    },
    postprocess:messages=>messages.flat()
  }},
  {files:['*.cjs','e2e/*.cjs'],rules}
]
