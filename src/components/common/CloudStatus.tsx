import type { ReactNode } from 'react';
import { explainCloudNotice } from '../../services/cloud-notice-explanation';

/** Existing status container reused across native upload, offline and Drive notifications. */
export default function CloudStatus({
  variant, children, detail,
}: {
  variant: 'success' | 'error';
  children: ReactNode;
  detail?: string;
}) {
  const explanation=explainCloudNotice(detail??(typeof children==='string'?children:''));
  return <div className={`status ${variant}`}>{children}{explanation&&<small style={{display:'block',marginTop:6}}>{explanation}</small>}</div>;
}
