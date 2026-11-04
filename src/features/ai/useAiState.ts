import { useRef, useState } from 'react';
import { loadAiVisualCache, type AiVisualFingerprint } from './fingerprint-cache';
import type { AiSimilarGroup } from './visual-analysis';

/** Unique AI view, semantic and fingerprint state owner.
 * No model startup, network requests or media mutations. Existing App
 * handlers still decide when to scan, index, save and clear.
 */
export default function useAiState<TReviewDetail>() {
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showSemanticSearch, setShowSemanticSearch] = useState(false);
  // The semantic-search worker runs independently of the older AI scan state.
  // Its flag must immediately block costly automatic cloud operations.
  const semanticIndexingRef = useRef(false);
  // Timers must see the latest view state, even before indexing begins.
  const aiPanelOpenRef = useRef(false);
  aiPanelOpenRef.current = showAiPanel;
  // Preserve the full semantic-search session when opening a result's album.
  // The component stays mounted but hidden; its AI worker pauses separately.
  const [semanticSessionMounted, setSemanticSessionMounted] = useState(false);
  const [aiFingerprints, setAiFingerprints] = useState<Record<string, AiVisualFingerprint>>(
    () => loadAiVisualCache(),
  );
  const [aiSimilarGroups, setAiSimilarGroups] = useState<AiSimilarGroup[]>([]);
  const [aiSimilarRefreshTick, setAiSimilarRefreshTick] = useState(0);
  const [aiScanning, setAiScanning] = useState(false);
  const [aiModuleRunning, setAiModuleRunning] = useState({ similar: false, quality: false });
  const [aiScanMessage, setAiScanMessage] = useState('');
  const [aiModuleMessages, setAiModuleMessages] = useState({ similar: '', quality: '' });
  const [aiRunMode, setAiRunMode] = useState<'all' | 'similar' | 'quality' | null>(null);
  const [aiExpandedModule, setAiExpandedModule] = useState<'duplicates' | 'similar' | 'quality' | null>(null);
  const [aiReviewDetail, setAiReviewDetail] = useState<TReviewDetail | null>(null);
  const [aiReviewSelectedKeys, setAiReviewSelectedKeys] = useState<string[]>([]);
  const aiFingerprintRef = useRef<Record<string, AiVisualFingerprint>>(loadAiVisualCache());
  const aiActiveModesRef = useRef<Set<'background' | 'all' | 'similar' | 'quality'>>(new Set());
  const aiFullScanInFlightRef = useRef(false);
  return {
    showAiPanel,
    setShowAiPanel,
    showSemanticSearch,
    setShowSemanticSearch,
    semanticIndexingRef,
    aiPanelOpenRef,
    semanticSessionMounted,
    setSemanticSessionMounted,
    aiFingerprints,
    setAiFingerprints,
    aiSimilarGroups,
    setAiSimilarGroups,
    aiSimilarRefreshTick,
    setAiSimilarRefreshTick,
    aiScanning,
    setAiScanning,
    aiModuleRunning,
    setAiModuleRunning,
    aiScanMessage,
    setAiScanMessage,
    aiModuleMessages,
    setAiModuleMessages,
    aiRunMode,
    setAiRunMode,
    aiExpandedModule,
    setAiExpandedModule,
    aiReviewDetail,
    setAiReviewDetail,
    aiReviewSelectedKeys,
    setAiReviewSelectedKeys,
    aiFingerprintRef,
    aiActiveModesRef,
    aiFullScanInFlightRef,
  };
}
