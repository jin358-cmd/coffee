import {authorizeStore} from './merchant-payments/index.mjs';
import packageInfo from './package.json' with {type:'json'};

const repo='jin358-cmd/coffee',branch='uls-publish';
const githubRoot='https://github.com/'+repo;
const idPattern=/^[A-Za-z0-9_-]{10,150}$/;
const shaPattern=/^[a-f0-9]{40}$/;
const hashPattern=/^[a-f0-9]{64}$/;
const vPattern=/^\d{1,8}\.\d{1,8}\.\d{1,8}$/;
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

// This is a historical provider readback receipt, not a live availability probe.
export function backupStatus(env,version=packageInfo.version){
 const folderId=idPattern.test(env.COFFEE_CODE_BACKUP_FOLDER_ID||'')?env.COFFEE_CODE_BACKUP_FOLDER_ID:null;
 const result={version,state:'unconfigured',github:{repo,branch,url:githubRoot+'/tree/'+branch},drive:{folderUrl:folderId?'https://drive.google.com/drive/folders/'+folderId:null}};
 if(!folderId||!env.COFFEE_CODE_BACKUP_RECEIPT)return result;
 let r;
 try{r=JSON.parse(env.COFFEE_CODE_BACKUP_RECEIPT);}catch{return {...result,state:'invalid_receipt'};}
 if(!r||!vPattern.test(r.version)||!shaPattern.test(r.commit)||!validDate(r.verifiedAt))return {...result,state:'invalid_receipt'};
 const g=r.github,d=r.drive;
 const githubOk=g?.repo===repo&&g.branch===branch&&g.tag==='v'+r.version&&g.branchCommit===r.commit&&g.tagCommit===r.commit&&validDate(g.verifiedAt);
 const driveOk=d?.folderId===folderId&&idPattern.test(d.fileId||'')&&d.name==='嘉恩咖啡-v'+r.version+'-原始碼備份.zip'&&hashPattern.test(r.archiveSha256||'')&&d.sha256===r.archiveSha256&&Number.isSafeInteger(d.size)&&d.size>0&&d.ownerOnly===true&&validDate(d.verifiedAt)&&validDate(d.modifiedAt);
 result.receiptVersion=r.version;
 result.verifiedAt=r.verifiedAt;
 result.github={...result.github,verified:githubOk,...(githubOk?{commit:r.commit,tag:g.tag,tagUrl:githubRoot+'/tree/'+g.tag,verifiedAt:g.verifiedAt}:{})};
 result.drive={...result.drive,verified:driveOk,...(driveOk?{fileUrl:'https://drive.google.com/file/d/'+d.fileId+'/view',name:d.name,size:d.size,sha256:d.sha256,modifiedAt:d.modifiedAt,verifiedAt:d.verifiedAt}:{})};
 result.state=r.version!==version?'version_mismatch':githubOk&&driveOk?'verified_at_receipt':'partial';
 return result;
}
export async function handleCodeBackupStatus(request,env){
 if(request.method!=='GET')return json({error:'method_not_allowed'},405);
 if(request.headers.get('X-Merchant-Store')!=='jiaen-coffee')return json({error:'access_denied'},401);
 const identity=await authorizeStore(request,env).catch(()=>null);
 if(identity!=='jiaen-coffee')return json({error:'access_denied'},401);
 return json(backupStatus(env));
}
