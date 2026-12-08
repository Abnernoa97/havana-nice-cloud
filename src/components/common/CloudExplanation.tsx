import { explainCloudNotice } from '../../services/cloudNoticeExplanation';
export default function CloudExplanation({message}:{message:string}){
 const explanation=explainCloudNotice(message);
 return explanation?<small style={{display:'block',marginTop:6}}>{explanation}</small>:null;
}
