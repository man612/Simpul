import assert from 'node:assert/strict';
import { test } from 'node:test';
import { num } from '../src/domain/numbers.js';
import { indexContext } from '../src/domain/records/context.js';
import { indexVisualScope } from '../src/domain/records/visual-index.js';
import { selectTopology } from '../src/domain/visual-topology.js';

const fixture = [
  {id:'f1',kind:'floor',projectId:'p1'},
  {id:'f2',kind:'floor',projectId:'p1'},
  {id:'r',kind:'room',floorId:'f1',projectId:'p1'},
  {id:'a',kind:'device',floorId:'f1',system:'lan',role:'Switch',projectId:'p1'},
  {id:'b',kind:'device',floorId:'f1',system:'cctv',status:'Gangguan',projectId:'p1'},
  {id:'c',kind:'device',floorId:'f2',system:'lan',projectId:'p1'},
  {id:'d',kind:'device',system:'other'},
  {id:'a',kind:'device',floorId:'f2',system:'other'},
  {id:'port',kind:'port',deviceId:'a',number:'1',projectId:'p1'},
  {id:'c1',kind:'cable',from:'a',to:'b',portAId:'port',estimate:'12.5',slack:2,projectId:'p1'},
  {id:'c2',kind:'cable',from:'b',to:'a',estimate:-4,projectId:'p1'},
  {id:'c3',kind:'cable',from:'a',to:'a',portAId:'a',estimate:'bad',projectId:'p1'},
  {id:'c4',kind:'cable',from:'a',to:'missing',estimate:3,projectId:'p1'},
  {id:'c5',kind:'cable',from:'a',to:'c',slack:1,projectId:'p2'},
  {id:'e',kind:'expense',quantity:'2',price:'123.45',projectId:'p1'},
  {id:'e2',kind:'expense',quantity:-2,price:4,projectId:'p1'},
  {id:'n',kind:'note',projectId:''},
  {id:'legacy',kind:'unknown'},
];

function compare(scope) {
  const index = indexVisualScope(scope);
  const cables = scope.filter(r=>r.kind==='cable');
  for (const kind of ['floor','device','cable','port','room','expense','note','unknown','missing']) {
    const old = scope.filter(r=>r.kind===kind);
    assert.deepEqual(index.recordsOf(kind), old);
    assert.equal(index.count(kind), old.length);
  }
  for (const id of ['f1','f2','a','b','c','port','missing','',undefined]) {
    assert.equal(index.byId.get(id), scope.find(r=>r.id===id));
    assert.deepEqual(index.devicesAt(id), scope.filter(r=>r.kind==='device'&&r.floorId===id));
    assert.deepEqual(index.roomsAt(id), scope.filter(r=>r.kind==='room'&&r.floorId===id));
    assert.deepEqual(index.relatedTo(id), cables.filter(c=>[c.from,c.to,c.portAId,c.portBId].includes(id)));
  }
  assert.deepEqual(index.alerts, scope.filter(r=>r.kind==='device'&&r.status==='Gangguan'));
  assert.equal(index.cableEstimate, cables.reduce((s,c)=>s+num(c.estimate)+num(c.slack),0));
  assert.equal(index.expenseTotal, scope.filter(r=>r.kind==='expense').reduce((s,r)=>s+num(r.quantity)*num(r.price),0));
}

test('visual index preserves record order, first match, duplicate cable references and legacy totals', () => {
  const original = structuredClone(fixture);
  compare(fixture);
  compare([]);
  compare(fixture.slice().reverse());
  assert.deepEqual(fixture, original);
});

test('existing context rows preserve project filtering including unknown and unassigned records', () => {
  const idx = indexContext(fixture);
  for (const project of ['p1','p2','missing','',undefined]) {
    const actual = project ? (idx.rows.get(project)||[]) : fixture.slice();
    assert.deepEqual(actual, fixture.filter(r=>!project||r.projectId===project));
    compare(actual);
  }
});

function oldTopology(devices,cables,selected,layer) {
  const pool=devices.filter(d=>layer==='all'||d.system===layer);
  const root=devices.find(d=>d.id===selected)||pool.find(d=>d.role==='Switch')||pool[0];
  const ids=new Set(devices.map(d=>d.id));
  const graph=cables.filter(c=>ids.has(c.from)&&ids.has(c.to));
  const connected=root?graph.filter(c=>c.from===root.id||c.to===root.id):[];
  const neighbors=[...new Set(connected.map(c=>c.from===root.id?c.to:c.from))].map(id=>devices.find(d=>d.id===id)).filter(Boolean);
  const nodes=root?[root,...neighbors]:[];
  const cols=3,W=640,H=Math.max(430,Math.ceil(neighbors.length/cols)*112+150);
  const xy=new Map(nodes.map((n,i)=>[n.id,i===0?[320,60]:[115+((i-1)%cols)*205,170+Math.floor((i-1)/cols)*112]]));
  return {pool,root,connected,neighbors,nodes,W,H,xy};
}

test('topology selector is equivalent to previous one-hop graph including parallel cables and loops', () => {
  const devices=fixture.filter(r=>r.kind==='device'&&r.floorId==='f1');
  const cables=fixture.filter(r=>r.kind==='cable');
  for (const rows of [devices, [], [...devices].reverse()]) {
    for (const selected of ['', 'a','b','c','missing']) {
      for (const layer of ['all','lan','cctv','fire']) {
        assert.deepEqual(selectTopology(rows,cables,selected,layer),oldTopology(rows,cables,selected,layer));
      }
    }
  }
});

test('large immutable scope produces stable references without copying records', () => {
  const records=Array.from({length:6170},(_,i)=>({id:String(i),kind:i%5?'note':'device',floorId:'f1',name:'Synthetic '+i}));
  const idx=indexVisualScope(records);
  assert.equal(idx.byId.size,6170);
  assert.equal(idx.devicesAt('f1').length,1234);
  assert.equal(idx.devicesAt('f1'),idx.devicesAt('f1'));
  assert.equal(idx.recordsOf('note'),idx.recordsOf('note'));
  assert.equal(idx.byId.get('617'),records[617]);
  assert.equal(idx.relatedTo('missing'),idx.relatedTo('missing'));
  const replacement={...records[0],floorId:'f2'};
  const next=indexVisualScope([replacement,...records.slice(1)]);
  assert.equal(next.devicesAt('f1').length,1233);
  assert.equal(next.devicesAt('f2')[0],replacement);
  assert.equal(idx.devicesAt('f1').length,1234);
});
