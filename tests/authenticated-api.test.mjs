import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveRequestContext } from '../server/identity/request-context.mjs';
import { IdentityResolutionError } from '../server/identity/resolve-principal.mjs';
import { createAuthenticatedAppForRehearsal } from '../server/identity/authenticated-app.mjs';

const hash = 'a'.repeat(64);
const headers = { authorization:'Bearer qa-token', 'x-simpul-account':'qa-user', 'x-simpul-workspace':'qa-alpha' };
const principal = async () => ({ userId:'qa-user', role:'owner' });
const routes = [
  ['GET','/api/workspace/mode'], ['GET','/api/records/snapshot'],
  ['GET','/api/records/item?id=x'], ['GET','/api/records/changes?after=0'],
  ['POST','/api/records/operations'], ['HEAD','/api/records/files/'+hash],
  ['GET','/api/records/files/'+hash], ['PUT','/api/records/files/'+hash],
  ['GET','/api/records/files/'+hash+'/thumbnail'],
];
const reject = (promise,status) => assert.rejects(promise,error=>error.statusCode===status);

test('request context requires verified bearer and exact intended account/workspace, never caller roles', async () => {
  const ctx=await resolveRequestContext({...headers,'x-user-id':'attacker','x-role':'admin'},principal);
  assert.deepEqual(ctx,{workspaceId:'qa-alpha',principal:{userId:'qa-user'}});
  assert.ok(Object.isFrozen(ctx) && Object.isFrozen(ctx.principal));
  for(const authorization of [undefined,'Basic x','Bearer','Bearer x,y','Bearer x\n','Bearer '+ 'x'.repeat(8192),['Bearer x']]){
    await reject(resolveRequestContext({...headers,authorization},()=>assert.fail('invalid credential verified')),401);
  }
  for(const value of [undefined,'',' ','qa-alpha\n','qa-alpha,qa-beta',42]){
    await reject(resolveRequestContext({...headers,'x-simpul-workspace':value},principal),400);
  }
  await reject(resolveRequestContext({...headers,'x-simpul-account':'other'},principal),403);
  await reject(resolveRequestContext({...headers,'x-simpul-workspace':'local'},principal),403);
  await reject(resolveRequestContext(headers,async()=>{throw new IdentityResolutionError('identity-unlinked')}),401);
  await reject(resolveRequestContext(headers,async()=>{throw new Error('private synthetic outage')}),503);
});

test('all nine protected routes reject missing credentials before query/body parsing or database work',async()=>{
  let queries=0,verifications=0;
  const app=await createAuthenticatedAppForRehearsal({async connect(){queries++;throw Error('unexpected DB access')}},{
    resolvePrincipal:async()=>{verifications++;return principal();}
  });
  try{
    for(const [method,url] of routes){
      const result=await app.inject({method,url,...(method==='POST'?{headers:{'content-type':'application/json'},payload:'{bad json'}:{})});
      assert.equal(result.statusCode,401,method+' '+url);
      assert.equal(result.headers['cache-control'],'no-store');
      assert.match(result.headers['www-authenticate'],/^Bearer/);
      if(method!=='HEAD')assert.deepEqual(result.json(),{error:'invalid-credential'});
    }
    assert.equal(queries,0);assert.equal(verifications,0);
  }finally{await app.close()}
});

test('valid principal but wrong intended account, forbidden local scope, invalid schema and absent legacy routes never touch repository',async()=>{
  let queries=0;
  const app=await createAuthenticatedAppForRehearsal({async connect(){queries++;throw Error('unexpected DB access')}},{resolvePrincipal:principal});
  try{
    for(const [overrides,status] of [[{'x-simpul-account':'qa-other'},403],[{'x-simpul-workspace':'local'},403],[{'x-simpul-workspace':undefined},400]]){
      const h={...headers,...overrides};for(const key of Object.keys(h))if(h[key]===undefined)delete h[key];
      const r=await app.inject({url:'/api/records/snapshot',headers:h});
      assert.equal(r.statusCode,status);assert.equal(r.headers['cache-control'],'no-store');
    }
    const invalid=await app.inject({method:'POST',url:'/api/records/operations',headers,payload:{changes:[]}});
    assert.equal(invalid.statusCode,400);assert.deepEqual(invalid.json(),{error:'invalid-request'});
    for(const [method,url] of [['GET','/api/workspace'],['PUT','/api/workspace'],['POST','/api/records/stage'],['POST','/api/records/activate'],['POST','/api/records/rollback'],['GET','/']]){
      const r=await app.inject({method,url,headers});assert.equal(r.statusCode,404,method+' '+url);assert.equal(r.headers['cache-control'],'no-store');
    }
    assert.equal(queries,0);
  }finally{await app.close()}
});

test('authentication and database failures return safe no-store errors',async()=>{
  const pool={async connect(){throw Error('private synthetic database failure')}};
  for(const [resolvePrincipal,status,code] of [
    [async()=>{throw new IdentityResolutionError('invalid-credential')},401,'invalid-credential'],
    [async()=>{throw new IdentityResolutionError('identity-inactive')},401,'invalid-credential'],
    [async()=>{throw Error('private synthetic provider failure')},503,'identity-unavailable'],
    [principal,500,'internal-error'],
  ]){
    const app=await createAuthenticatedAppForRehearsal(pool,{resolvePrincipal});
    try{
      const r=await app.inject({url:'/api/records/snapshot',headers});assert.equal(r.statusCode,status);
      assert.deepEqual(r.json(),{error:code});assert.equal(r.headers['cache-control'],'no-store');
    }finally{await app.close()}
  }
});
