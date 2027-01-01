import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const repo='jin358-cmd/coffee',branch='uls-publish';
const id=/^[A-Za-z0-9_-]{10,150}$/;
const sha=/^[a-f0-9]{40}$/;
const fields='id,name,parents,size,sha256Checksum,modifiedTime,trashed,ownedByMe,shared,permissions(type,role)';
const driveBase='https://www.googleapis.com/drive/v3/files';
const onlyOwner=f=>f?.ownedByMe===true&&f.shared===false&&Array.isArray(f.permissions)&&f.permissions.length===1&&f.permissions[0].type==='user'&&f.permissions[0].role==='owner';
const digest=b=>createHash('sha256').update(b).digest('hex');
const now=()=>new Date().toISOString();
const filename=v=>'嘉恩咖啡-v'+v+'-原始碼備份.zip';
const assert=(condition,code)=>{if(!condition)throw Error(code);};
const cleanError=message=>/^[a-z_0-9]+$/.test(message)?message:'sync_failed';
export function checkDriveFile(f,{folderId,name,hash,size}){
 return Boolean(f&&!f.trashed&&id.test(f.id||'')&&f.name===name&&f.parents?.length===1&&f.parents[0]===folderId&&f.sha256Checksum===hash&&Number(f.size)===size&&onlyOwner(f)&&Number.isFinite(Date.parse(f.modifiedTime)));
}
export async function syncDrive({token,folderId,version,commit,bytes,request=fetch}){
 assert(id.test(folderId||'')&&token,'drive_not_configured');
 const auth={Authorization:'Bearer '+token};
 const name=filename(version),hash=digest(bytes);
 const get=async(url,options={})=>{
  const r=await request(url,{...options,headers:{...auth,...options.headers},redirect:'error',signal:AbortSignal.timeout(120000)});
  assert(r.ok,'drive_http_'+r.status);return r;
 };
 const folder=await (await get(driveBase+'/'+folderId+'?fields=id,mimeType,trashed,ownedByMe,shared,permissions(type,role)')).json();
 assert(folder.id===folderId&&folder.mimeType==='application/vnd.google-apps.folder'&&!folder.trashed&&onlyOwner(folder),'drive_folder_not_private');
 const search=new URL(driveBase);
 search.searchParams.set('q',"'"+folderId+"' in parents and trashed = false and name = '"+name+"'");
 search.searchParams.set('fields','nextPageToken,files('+fields+')');
 search.searchParams.set('pageSize','100');
 const list=await(await get(search.href)).json();
 assert(!list.nextPageToken&&Array.isArray(list.files)&&list.files.length<=1,'drive_duplicate_or_incomplete');
 let file=list.files[0];
 if(file)assert(checkDriveFile(file,{folderId,name,hash,size:bytes.length}),'drive_existing_mismatch');
 else{
  const init=await get('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields='+encodeURIComponent(fields),{
    method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/zip','X-Upload-Content-Length':String(bytes.length)},
    body:JSON.stringify({name,parents:[folderId],appProperties:{releaseVersion:version,gitCommit:commit,sha256:hash}})});
  const location=init.headers.get('Location');
  const upload=new URL(location||'https://invalid.example');
  assert(upload.origin==='https://www.googleapis.com'&&upload.pathname.startsWith('/upload/drive/v3/files'),'drive_upload_origin_denied');
  file=await(await get(upload.href,{method:'PUT',headers:{'Content-Type':'application/zip','Content-Length':String(bytes.length)},body:bytes})).json();
 }
 assert(id.test(file?.id||''),'drive_upload_no_id');
 const verified=await(await get(driveBase+'/'+file.id+'?fields='+encodeURIComponent(fields))).json();
 assert(checkDriveFile(verified,{folderId,name,hash,size:bytes.length}),'drive_readback_mismatch');
 return {folderId,fileId:verified.id,name,sha256:hash,size:bytes.length,ownerOnly:true,modifiedAt:verified.modifiedTime,verifiedAt:now()};
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024}).trim();
export async function main(){
 assert(process.argv.length===3&&process.argv[2]==='--sync','usage_run_npm_run_sync_code_version');
 assert(git('status','--porcelain')==='','working_tree_not_clean');
 const origin=git('remote','get-url','origin');
 assert(git('remote','get-url','--push','origin')===origin,'wrong_github_push_remote');
 assert(['https://github.com/'+repo+'.git','https://github.com/'+repo,'git@github.com:'+repo+'.git'].includes(origin),'wrong_github_remote');
 const commit=git('rev-parse','HEAD');
 const {version}=JSON.parse(readFileSync('package.json','utf8'));
 assert(sha.test(commit)&&/^\d+\.\d+\.\d+$/.test(version),'invalid_release');
 assert(readFileSync('RELEASE-'+version+'.md','utf8').includes('v'+version),'release_notes_missing');
 const paths=git('ls-tree','-r','--name-only',commit).split('\n');
 assert(!paths.some(p=>/(^|\/)(\.env[^/]*|\.dev\.vars[^/]*|node_modules|[^/]*\.pem|[^/]*\.key|[^/]*\.pfx|[^/]*\.dump|[^/]*\.zip|docs\/private)(\/|$)/i.test(p)),'sensitive_tracked_path');
 const ref='refs/tags/v'+version;
 const remoteRefs=()=>new Map(git('ls-remote','origin','refs/heads/'+branch,ref,ref+'^{}').split('\n').filter(Boolean).map(x=>{const [hash,key]=x.split(/\s+/);return [key,hash];}));
 const existing=remoteRefs();
 assert(!existing.has(ref)||existing.get(ref)===commit&&!existing.has(ref+'^{}'),'github_tag_conflict');
 // git archive is restricted to committed code; never archive runtime data or local .env.
 const bytes=execFileSync('git',['archive','--format=zip','--prefix=coffee-v'+version+'/','HEAD'],{maxBuffer:100*1024*1024});
 const drive=await syncDrive({token:process.env.GOOGLE_DRIVE_ACCESS_TOKEN,folderId:process.env.COFFEE_CODE_BACKUP_FOLDER_ID,version,commit,bytes});
 // No force, no branch rewinding, no overwrite of an existing tag.
 git('push','--atomic','origin',commit+':refs/heads/'+branch,commit+':'+ref);
 const verified=remoteRefs();
 assert(verified.get('refs/heads/'+branch)===commit&&verified.get(ref)===commit,'github_readback_mismatch');
 const receipt={version,commit,archiveSha256:digest(bytes),verifiedAt:now(),github:{repo,branch,tag:'v'+version,branchCommit:commit,tagCommit:commit,verifiedAt:now()},drive};
 process.stdout.write(JSON.stringify(receipt,null,2)+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(error=>{console.error(cleanError(error.message));process.exitCode=1;});
}
