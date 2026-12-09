import {replicatePhoto} from './photo-backup.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,ID=/^[a-zA-Z0-9_-]{1,100}$/;
export async function commitPhoto(input,{download,backupKey,transport,keyId}){
 if(!input||typeof input.tripId!=='string'||!UUID.test(input.tripId)||typeof input.photoId!=='string'||!ID.test(input.photoId)||typeof input.sha256!=='string'||!/^[0-9a-f]{64}$/.test(input.sha256))throw Error('invalid_photo_request');
 const bytes=await download(input.tripId,input.photoId);
 if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes.length>512000)throw Error('invalid_source');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==input.sha256)throw Error('source_digest_mismatch');
 const key=await backupKey();
 const confirmed=await replicatePhoto(input.tripId,input.photoId,bytes,key,keyId,transport);
 if(confirmed!==hash)throw Error('backup_verification_failed');
 return {state:'verified',sha256:hash};
}
