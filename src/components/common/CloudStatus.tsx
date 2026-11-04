import type { ReactNode } from 'react';

/** Existing status container reused across native upload, offline and Drive notifications. */
export default function CloudStatus({
  variant, children,
}: {
  variant: 'success' | 'error';
  children: ReactNode;
}) {
  return <div className={`status ${variant}`}>{children}</div>;
}
