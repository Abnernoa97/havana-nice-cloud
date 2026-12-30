export {};

// region native-bridges
declare global {
  interface Window {
    HavanaNativeUploads?: {
      isAvailable(): boolean;
      supportsAudioPicker?(): boolean;
      supportsNativeAudioUpload?(): boolean;
      pickAudioFiles?(folderKey: string, folderName: string): void;
      cancelAudioPending?(): void;
      supportsQueueRecovery?(): boolean;
      supportsNativeCatalogAuthority?(): boolean;
      supportsNativeOfflinePreferences?(): boolean;
      supportsNativeDeviceCredential?(): boolean;
      supportsNativePhotoSyncJournal?(): boolean;
      supportsNativeOfflineAccess?(): boolean;
      supportsNativePhotoPlanning?(): boolean;
      supportsNativePhotoQueue?(): boolean;
      retryPending?(): void;
      pickFiles(folderKey: string, folderName: string): void;
      getStatus(): string;
      cancelAll?(): void;
    };
    HavanaNativeMedia?: {
      isAvailable(): boolean;
      openVideos(payload: string): void;
    };
    HavanaNativeDownloads?: {
      isAvailable(): boolean;
      downloadItems(payload: string): number;
    };
    HavanaNativeDiagnostics?: {
      getPlaybackMetrics?: () => string;
      isAvailable(): boolean;
      getReport(): string;
      clearReport(): void;
      copyReport(): boolean;
    };
  }
}
// endregion native-bridges
