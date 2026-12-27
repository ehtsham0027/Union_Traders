// Run once in DevTools on your signed-in https://firms.mzpospro.com tab. No cookies/passwords are read or printed.
(async()=>{
 if(location.origin!=='https://firms.mzpospro.com')throw Error('Wrong website');
 if(window.__unionOcrFinalProbe)throw Error('This page has already started the one-shot test; do not submit twice');
 const me=await fetch('/api/v1/auth/me',{credentials:'same-origin'});if(!me.ok)throw Error('Sign in normally first');
 const profile=(await me.json()).profile;if(profile.role!=='super_admin')throw Error('This no-firm synthetic check requires the existing Super Admin session');
 const picker=document.createElement('input');picker.type='file';picker.accept='.pdf';
 picker.onchange=async()=>{try{
  const file=picker.files[0];if(!file)return;
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(file.size!==49051||digest!=='6852263112189bdf195a422d7f314a2f2fe1de15e018bdcbede512c84cbc66c3')throw Error('Choose only the supplied synthetic test PDF');
  if(window.__unionOcrFinalProbe)throw Error('Test already started');window.__unionOcrFinalProbe=true;
  const started=performance.now();
  const response=await fetch('/api/v1/business/purchase-orders/extract',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/pdf','X-File-Name':'Union_Traders_SYNTHETIC_OCR_TEST.pdf'},body:file,signal:AbortSignal.timeout(105000)});
  const body=await response.json();const result=body.result;const evidence=JSON.stringify(result||{});
  const summary={test:'Union Traders one-shot synthetic scanned OCR',http_status:response.status,elapsed_ms:Math.round(performance.now()-started),temporary:body.temporary===true,state:body.state,manual_review_required:result?.manual_review_required===true,auto_post_allowed:result?.auto_post_allowed,exact_120_01:evidence.includes('120.01'),exact_3000_25:evidence.includes('3000.25'),error:body.error?.message||null};
  summary.pass=response.ok&&summary.temporary&&summary.state==='Review Required'&&summary.manual_review_required&&summary.auto_post_allowed===false&&summary.exact_120_01&&summary.exact_3000_25;
  console.log('UNION_OCR_ACCEPTANCE '+JSON.stringify(summary));
 }catch(e){console.log('UNION_OCR_ACCEPTANCE '+JSON.stringify({pass:false,error:e.message}));}};
 picker.click();
})();
