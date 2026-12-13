import { useRef, useState } from 'react';
import type { DuplicateGroup, DuplicateScanResponse } from '../../services/duplicate-types';

/** Only state and in-flight guard for the existing duplicate scan.
 * The single App coordinator still owns all server requests and mutations.
 */
export default function useDuplicatesState() {
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  const duplicateScanInFlightRef = useRef<AbortController|null>(null);
  const [duplicateScan, setDuplicateScan] = useState<DuplicateScanResponse | null>(null);
  const [duplicateKeepKeys, setDuplicateKeepKeys] = useState<Record<string, string>>({});
  return {
    showDuplicates, setShowDuplicates,
    duplicateGroups, setDuplicateGroups,
    duplicateBusy, setDuplicateBusy,
    duplicateScanInFlightRef,
    duplicateScan, setDuplicateScan,
    duplicateKeepKeys, setDuplicateKeepKeys,
  };
}
