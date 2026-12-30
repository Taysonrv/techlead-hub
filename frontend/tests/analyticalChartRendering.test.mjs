import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const uri=code=>'data:text/javascript,'+encodeURIComponent(code);
const compile=file=>ts.transpileModule(readFileSync(new URL('../src/components/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText
 .replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve('react/jsx-runtime')))
 .replaceAll('"@mui/material"',JSON.stringify(import.meta.resolve('@mui/material')))
 .replaceAll("'@mui/material'",JSON.stringify(import.meta.resolve('@mui/material')))
 .replaceAll('"react"',JSON.stringify(import.meta.resolve('react')))
 .replaceAll('"@mui/icons-material/ListAltOutlined"',JSON.stringify(import.meta.resolve('@mui/icons-material/ListAltOutlined')));
const headingUri=uri(compile('HubCardHeader.tsx').replace('"@mui/icons-material/InsightsOutlined"',JSON.stringify(import.meta.resolve('@mui/icons-material/InsightsOutlined'))));
const layoutUri=uri(compile('../theme/layoutTokens.ts'));
const nearestUri=uri(compile('../utils/nearestSeries.ts'));
const {nearestSeries}=await import(nearestUri);
const plotUri=uri(compile('AnalyticalLinePlot.tsx').replace('"../utils/nearestSeries"',JSON.stringify(nearestUri)));
const {AnalyticalLinePlot}=await import(plotUri);
const {SelectableDonut,SelectableHorizontalBars,SelectableLines}=await import(uri(compile('ExecutiveChartControls.tsx')
 .replace('"./HubCardHeader"',JSON.stringify(headingUri))
 .replace('"../theme/layoutTokens"',JSON.stringify(layoutUri))
 .replace('"./AnalyticalLinePlot"',JSON.stringify(plotUri))));
const parts=[{name:'Alan',value:12,color:'#197350'},{name:'Thiago',value:8,color:'#316885'}];
test('linhas e pontos são desenhados sem depender de ResizeObserver ou montagem de portal',()=>{
 const html=renderToStaticMarkup(React.createElement(AnalyticalLinePlot,{data:[{key:'2026-11-12',label:'12/11',opened:42},{key:'2026-11-13',label:'13/11',opened:71}],series:[{key:'opened',name:'Abertos',color:'#197350'}],onInspect:()=>{}}));
 assert.ok(html.includes('<polyline'));assert.equal((html.match(/<circle/g)||[]).length,2);assert.ok(html.includes('Consultar Abertos em 13/11: 71'));assert.ok(!html.includes('recharts'));assert.ok(!html.includes('NaN'));
});
test('tendência de cumprimento exibe 0% medido, mantém lacunas e usa escala até 100%',()=>{
 const html=renderToStaticMarkup(React.createElement(AnalyticalLinePlot,{
  data:[{key:'a',label:'01/11',rate:0},{key:'b',label:'08/11',rate:null},{key:'c',label:'15/11',rate:75}],
  series:[{key:'rate',name:'SLA concluído',color:'#197350'}],percent:true,onInspect:()=>{},
 }));
 assert.ok(html.includes('Consultar SLA concluído em 01/11: 0%'));
 assert.ok(html.includes('Consultar SLA concluído em 15/11: 75%'));
 assert.ok(html.includes('>100%</text>'));
 assert.equal((html.match(/<circle/g)||[]).length,2);
 assert.ok(!html.includes('<polyline'));
 const empty=renderToStaticMarkup(React.createElement(AnalyticalLinePlot,{
  data:[{key:'a',label:'01/11',rate:null}],series:[{key:'rate',name:'SLA',color:'#197350'}],
  percent:true,emptyMessage:'Sem medições de SLA.',
 }));
 assert.ok(empty.includes('Sem medições de SLA.'));
 assert.ok(!empty.includes('<svg'));
});
test('um único período de cumprimento exibe percentuais iguais em séries distintas',()=>{
 const html=renderToStaticMarkup(React.createElement(AnalyticalLinePlot,{
  data:[{key:'2026-11',label:'nov de 26',support:42.9,development:88.9,closed:88.9}],
  series:[{key:'support',name:'OLA Suporte',color:'#316885'},{key:'development',name:'OLA Desenvolvimento',color:'#197350'},
   {key:'closed',name:'SLA concluído',color:'#C88422'}],percent:true,
 }));
 assert.ok(html.includes('>42,9%</'));
 assert.equal((html.match(/>88,9%</g)||[]).length,2);
 assert.ok(html.includes('>OLA Desenvolvimento<'));
 assert.ok(html.includes('>SLA concluído<'));
 assert.ok(!html.includes('<svg'));
});
test('donut renderiza a composição colorida e legendas por nome sem checkbox',()=>{
 const html=renderToStaticMarkup(React.createElement(SelectableDonut,{title:'Carteira',description:'Atual',parts}));
 assert.ok(html.includes('conic-gradient'));assert.ok(html.includes('#197350'));assert.ok(html.includes('Ocultar Alan'));assert.ok(html.includes('aria-pressed="true"'));assert.ok(!html.includes('type="checkbox"'));
});
test('ranking apresenta barras, quantidades e consulta sem canvas SVG de biblioteca',()=>{
 const html=renderToStaticMarkup(React.createElement(SelectableHorizontalBars,{title:'Equipe',description:'Atual',parts,onInspect:()=>{}}));
 assert.ok(html.includes('Consultar Alan: 12'));assert.ok(html.includes('60%'));assert.ok(html.includes('40%'));assert.ok(!html.includes('recharts'));assert.ok(!html.includes('type="checkbox"'));
});

test('Dia único mostra quantidades em uma escala comum, sem eixo de tempo vazio',()=>{
 const html=renderToStaticMarkup(React.createElement(SelectableLines,{
  title:'Produção',description:'Um dia',data:[{month:'2026-12-23',opened:8,closed:4}],
  series:[{key:'opened',name:'Abertos',color:'#197350'},{key:'closed',name:'Fechados',color:'#316885'}],onInspect:()=>{},
 }));
 assert.ok(html.includes('hub-card-heading'));
 assert.ok(html.includes('Consultar Abertos em 2026-12-23: 8'));
 assert.ok(html.includes('Consultar Fechados em 2026-12-23: 4'));
 assert.ok(html.includes('width:50%'));
 assert.ok(!html.includes('<polyline'));
});
test('O preenchimento respeita as lacunas de medição e cada gráfico tem seu próprio degradê',()=>{
 const props={data:[1,2,null,3,4].map((v,i)=>({key:String(i),label:String(i),qty:v})),
  series:[{key:'qty',name:'Tickets',color:'#197350'}]};
 const html=renderToStaticMarkup(React.createElement('div',null,
  React.createElement(AnalyticalLinePlot,props),React.createElement(AnalyticalLinePlot,props)));
 assert.equal((html.match(/<polygon/g)||[]).length,4);
 assert.equal(new Set([...html.matchAll(/<linearGradient id="([^"]+)"/g)].map(m=>m[1])).size,2);
});

test('clique entre pontos acompanha a linha visível e ignora lacunas',()=>{
 const y=value=>100-value*10;
 const values=[[8,4],[1,0],[null,7]];
 assert.equal(nearestSeries(values,0.4,37,y),0);
 assert.equal(nearestSeries(values,0.4,93,y),1);
 assert.equal(nearestSeries([values[1]],0.8,99,y),0);
 assert.equal(nearestSeries([values[2]],0.4,30,y),undefined);
 assert.equal(nearestSeries([[1,9],[5,5]],0.4,58,y),0);
});
