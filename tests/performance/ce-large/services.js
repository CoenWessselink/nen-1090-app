// Only the isolated performance build imports these deterministic API responses.
const hash='a'.repeat(64);
const requirements=['project','inspections','wps','materials','qualifications','documents','findings'].map(key=>({key,label:key,satisfied:false,details:[]}));
const review={project_id:'p',revision:hash,source_hash:hash,status:'draft',requirements,blockers:[],latest_review:null,release:null};
export const useSession=()=>({user:{email:'fixture@example.test'}});
export const getDossierReview=async()=>review;
export const getCompanySettings=async()=>({company_name:'Benchmarkbedrijf'});
export async function fetchCeAggregate(){
  const welds=Array.from({length:400},(_,i)=>({id:'w'+i,weld_no:'BENCH-LAS-'+String(i+1).padStart(3,'0')}));
  const attachments=welds.slice(0,40).map((w,i)=>({id:'img'+i,filename:'testfoto-'+i+'.png',mime_type:'image/png',scope_type:'weld',scope_id:w.id,url:location.origin+'/fixture-photo.png?i='+i}));
  return {project:{id:'p',name:'Benchmark 400 lassen',client_name:'Testomgeving',code:'BENCH',execution_class:'EXC3'},source_hash:hash,review_state:review,welds,attachments,materials:[],inspections:[],wps:[],welders:[],completeness:{percentage:0,checks:[]},status:{label:'Concept'}};
}
