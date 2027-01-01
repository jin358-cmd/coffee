import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {backupStatus,handleCodeBackupStatus} from '../code-backup-status.mjs';
import {checkDriveFile,syncDrive} from '../scripts/sync-code-version.mjs';

const folderId='folder_test_12345',fileId='file_test_123456',commit='a'.repeat(40),date='2027-01-01T00:00:00Z',version='1.1.328';
const bytes=Buffer.from('synthetic archived source');
const hash=createHash('sha256').update(bytes).digest('hex');
const name='嘉恩咖啡-v'+version+'-原始碼備份.zip';
const permissions=[{type:'user',role:'owner'}];
const file={id:fileId,name,parents:[folderId],size:String(bytes.length),sha256Checksum:hash,modifiedTime:date,trashed:false,ownedByMe:true,shared:false,permissions};
const receipt={version,commit,archiveSha256:hash,verifiedAt:date,github:{repo:'jin358-cmd/coffee',branch:'uls-publish',tag:'v'+version,tagCommit:commit,branchCommit:commit,verifiedAt:date},drive:{folderId,fileId,name,size:bytes.length,sha256:hash,ownerOnly:true,verifiedAt:date,modifiedAt:date}};
const env=r=>({COFFEE_CODE_BACKUP_FOLDER_ID:folderId,COFFEE_CODE_BACKUP_RECEIPT:JSON.stringify(r)});

test('unconfigured, partial, wrong version, and valid historical receipt are distinct',()=>{
 assert.equal(backupStatus({},version).state,'unconfigured');
 assert.equal(backupStatus(env(receipt),'1.1.329').state,'version_mismatch');
 const result=backupStatus(env(receipt),version);
 assert.equal(result.state,'verified_at_receipt');
 assert.equal(result.drive.fileUrl,'https://drive.google.com/file/d/'+fileId+'/view');
 assert.equal(result.github.tagUrl,'https://github.com/jin358-cmd/coffee/tree/v'+version);
 assert.equal(backupStatus(env({...receipt,drive:{...receipt.drive,sha256:'b'.repeat(64)}}),version).state,'partial');
 assert.equal(backupStatus(env({...receipt,github:{...receipt.github,tagCommit:'b'.repeat(40)}}),version).state,'partial');
 assert.equal(backupStatus({...env(receipt),COFFEE_CODE_BACKUP_FOLDER_ID:'other_folder_123'},version).drive.verified,false);
 assert.equal(backupStatus(env({...receipt,drive:{...receipt.drive,ownerOnly:false}}),version).state,'partial');
});

test('private backup receipt cannot be read anonymously, by another store, or via POST',async()=>{
 const url='https://example.test/api/code-backup/status';
 for(const options of [{},{headers:{'X-Merchant-Store':'other'}},{headers:{'X-Merchant-Store':'jiaen-coffee'}}]){
  const response=await handleCodeBackupStatus(new Request(url,options),env(receipt));
  assert.equal(response.status,401);assert.equal((await response.text()).includes(folderId),false);
 }
 assert.equal((await handleCodeBackupStatus(new Request(url,{method:'POST'}),env(receipt))).status,405);
 const authEnv={...env(receipt),CHAOXI_STAGE_ENABLED:'true',CHAOXI_STAGE_APPROVED_ORIGIN:'https://example.test',MERCHANT_PAYMENT_ORIGIN:'https://example.test',CHAOXI_STAGE_MODE:'public_stage_fixture',CHAOXI_STAGE_PAYMENT_ADMIN_LIMIT:{limit:async()=>({success:true})},MERCHANT_PAYMENT_STORE:{idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})}};
 const signed=await handleCodeBackupStatus(new Request(url,{headers:{'X-Merchant-Store':'jiaen-coffee',Cookie:'__Host-coffee-merchant-jiaen-coffee='+'b'.repeat(64),'CF-Connecting-IP':'192.0.2.8'}}),authEnv);
 assert.equal(signed.status,200,await signed.clone().text());
 assert.equal(signed.headers.get('Cache-Control'),'no-store');
 assert.equal((await signed.json()).state,'verified_at_receipt');
});

test('Drive accepts only exact checksum, fixed parent, and owner-only permissions',()=>{
 assert.equal(checkDriveFile(file,{folderId,name,hash,size:bytes.length}),true);
 for(const patch of [{sha256Checksum:'b'.repeat(64)},{parents:['other_folder_123']},{shared:true},{permissions:[...permissions,{type:'anyone',role:'reader'}]}]){
  assert.equal(checkDriveFile({...file,...patch},{folderId,name,hash,size:bytes.length}),false);
 }
});

test('Drive upload reads back provider metadata; independent retries never overwrite',async()=>{
 let uploaded=false,writes=0,readbacks=0;
 const request=async(url,options)=>{
  const u=new URL(url);assert.equal(options.headers.Authorization,'Bearer synthetic_test');
  assert.equal(u.origin,'https://www.googleapis.com');
  if(u.pathname.endsWith('/'+folderId))return Response.json({id:folderId,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,permissions});
  if(u.pathname==='/drive/v3/files')return Response.json({files:uploaded?[file]:[]});
  if(options.method==='POST'){writes++;return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=synthetic'}});}
  if(options.method==='PUT'){assert.deepEqual(options.body,bytes);uploaded=true;return Response.json(file);}
  if(u.pathname.endsWith('/'+fileId)){readbacks++;return Response.json(file);}
  throw Error('unexpected');
 };
 const options={token:'synthetic_test',folderId,version,commit,bytes,request};
 assert.equal((await syncDrive(options)).sha256,hash);
 assert.equal((await syncDrive(options)).fileId,fileId);
 assert.equal(writes,1);assert.equal(readbacks,2);
 await assert.rejects(syncDrive({...options,bytes:Buffer.from('different')}),/drive_existing_mismatch/);
});

test('Drive private destination and upload session origin must be validated',async()=>{
 const request=async(url,options)=>{
  const u=new URL(url);
  if(u.pathname.endsWith('/'+folderId))return Response.json({id:folderId,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,permissions});
  if(u.pathname==='/drive/v3/files')return Response.json({files:[]});
  if(options.method==='POST')return new Response(null,{headers:{Location:'https://other.example/upload'}});
  throw Error('unexpected');
 };
 await assert.rejects(syncDrive({token:'synthetic_test',folderId,version,commit,bytes,request}),/drive_upload_origin_denied/);
});
