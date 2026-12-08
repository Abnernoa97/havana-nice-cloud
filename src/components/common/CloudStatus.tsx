import { lazy, Suspense, type ReactNode } from 'react';
const CloudExplanation=lazy(()=>import('./CloudExplanation'));

/** Existing status container reused across native upload, offline and Drive notifications. */
export default function CloudStatus({
  variant, children, detail,
}: {
  variant: 'success' | 'error';
  children: ReactNode;
  detail?: string;
}) {
  const message=detail??(typeof children==='string'?children:'');
  return <div className={`status ${variant}`}>{children}{message&&<Suspense fallback={null}><CloudExplanation message={message}/></Suspense>}</div>;
}
