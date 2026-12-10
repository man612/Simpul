import assert from 'node:assert/strict';
import { createAuthenticatedAppForRehearsal } from '../server/identity/authenticated-app.mjs';
import { createPrincipalResolver } from '../server/identity/resolve-principal.mjs';
import { postgresIdentity } from '../server/identity/postgres-identity.mjs';

// Invoked solely by the restored synthetic database scenario. The credential
// verifier here is a test double; actual mapping, policy, API and SQL are real.
export async function testAuthenticatedApi(db,{alpha,beta,opA,opB,hash,imageHash,bytes,image,sourceA,sourceB}){
  const issuer='https://issuer-a.example.invalid';
  await db.query('INSERT INTO simpul_external_identity(issuer,subject,user_id,active) VALUES ($1,$2,$3,true)',[issuer,'qa-viewer-subject','qa-viewer']);
  const subjects={'qa-owner-token':'CaseSensitive','qa-other-token':'casesensitive','qa-viewer-token':'qa-viewer-subject'};
  const resolvePrincipal=createPrincipalResolver({
    issuer,lookupIdentity:postgresIdentity(db).lookupIdentity,now:()=>1000,
    verifyCredential:async token=>Object.hasOwn(subjects,token)?{issuer,subject:subjects[token],expiresAt:2000}:null,
  });
  const app=await createAuthenticatedAppForRehearsal(db,{resolvePrincipal});
  const headers=(who,workspace,extra={})=>({authorization:'Bearer qa-'+who+'-token','x-simpul-account':'qa-'+who,'x-simpul-workspace':workspace,...extra});
  const get=(who,scope,url)=>app.inject({url,headers:headers(who,scope)});
  const send=async(who,scope,method,url,payload,extra={})=>app.inject({method,url,headers:headers(who,scope,extra),payload});
  const status=(r,expected)=>{assert.equal(r.statusCode,expected,r.body);assert.equal(r.headers['cache-control'],'no-store');return r;};
  try{
    assert.equal(status(await get('owner',alpha,'/api/workspace/mode'),200).json().mode,'records');
    const results=await Promise.all([get('owner',alpha,'/api/records/item?id=same-id'),get('other',beta,'/api/records/item?id=same-id')]);
    assert.equal(status(results[0],200).json().record.name,'Alpha only');
    assert.equal(status(results[1],200).json().record.name,'Beta only');
    assert.equal(status(await get('viewer',alpha,'/api/records/snapshot'),200).json().records[0].record.name,'Alpha only');
    assert.equal(status(await get('other',beta,'/api/records/changes?after=0'),200).json().batches[0].changes[0].record.name,'Beta only');
    status(await send('owner',alpha,'POST','/api/records/operations',opA),200);
    status(await send('other',beta,'POST','/api/records/operations',opB),200);
    status(await send('viewer',alpha,'POST','/api/records/operations',opA),403);
    status(await send('owner',beta,'POST','/api/records/operations',opB),403);
    for(const path of ['/api/workspace/mode','/api/records/snapshot','/api/records/item?id=same-id','/api/records/changes?after=0','/api/records/files/'+hash,'/api/records/files/'+imageHash+'/thumbnail']){
      status(await get('owner',beta,path),403);
    }
    const file='/api/records/files/'+hash;
    assert.deepEqual(status(await get('viewer',alpha,file),200).rawPayload,bytes);
    status(await send('viewer',alpha,'HEAD',file,undefined),204);
    status(await send('owner',beta,'HEAD',file,undefined),403);
    status(await get('other',beta,file),404);
    const uploadHeaders={'content-type':'application/octet-stream','x-simpul-source':sourceA};
    status(await send('viewer',alpha,'PUT',file,bytes,uploadHeaders),403);
    status(await send('owner',beta,'PUT',file,bytes,{...uploadHeaders,'x-simpul-source':sourceB}),403);
    status(await send('owner',alpha,'PUT',file,bytes,uploadHeaders),204);
    const thumbnail=status(await get('viewer',alpha,'/api/records/files/'+imageHash+'/thumbnail'),200);
    assert.match(thumbnail.headers['content-type'],/image\/webp/);
    status(await get('other',beta,'/api/records/files/'+imageHash+'/thumbnail'),404);
    status(await send('other',beta,'GET','/api/records/snapshot',undefined,{'x-simpul-account':'qa-owner'}),403);
    await db.query("UPDATE simpul_external_identity SET active=false WHERE issuer=$1 AND subject='qa-viewer-subject'",[issuer]);
    status(await get('viewer',alpha,'/api/records/snapshot'),401);
    await db.query("UPDATE simpul_external_identity SET active=true WHERE issuer=$1 AND subject='qa-viewer-subject'",[issuer]);
    console.log('AUTHENTICATED API PASS: all nine routes, concurrent scope, replay, files, viewer denial and identity unlink/revocation');
  }finally{await app.close()}
}
