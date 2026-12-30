import { readWorkerImplementation, assertWorkerOwnership } from '../tests/helpers/worker-source.mjs';
// HAVANA CLOUD — immutable React release boundaries against approved 40/60.
// This checks actual Git blob identity, not timestamps or file naming guesses.
// Any intentional API/Android/SW release must update this independent baseline.
// Approved 2026-11-06: secondary OPFS video Worker and v2 shell are
// independent of the original Drive, Android native sources and photo cache.
// The 2026-11-10 AUDIO-only session cleanup and 10GB MP3 admission with 8MiB
// chunking are approved backend exceptions. The 2026-11-11 AUDIO-only
// recycle bin, restore, root move, and original MP3 download are approved.
// No gallery, photo/video, OPFS, native or R2 code is allowed to change.
// 2026-11-10 approved Android 1.1.16 exception: MP3-only SAF chooser,
// capability handshake and version bump. All other native/OPFS/Drive files
// must retain exact pre-existing blob identity.
// All other protected files retain exact Git blob identity until separately approved.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const baselineCommit='ed57e30a36e9a0ce72a32163a88335aab4c95a94';
// 2026-11-29: explicit baseline reconciliation for previously authorized
// Books, MP3/M4A 3GB, native recovery and adaptive transfers (APK 1.1.20).
// All other protected hashes remain unchanged. Preserve all behavioral assertions.
// 2026-11-30 G phase 2: reviewed DNS interface fix and bounded orphan reclamation
// (b28110fe, APK #71). Only these four native blobs change; every other
// protected path and behavioral assertion remains identical.
// G phase 3: persisted Wi-Fi stop barrier, non-destructive SQLite v3 migration.
// G phase 4: shared physical/reserved capacity gate and ticket credit, four reviewed native blobs.
// G phase 5: preserve previous verified native digest on network repair.
// G phase 6: receipt/ticket atomic reconciliation and new candidate version 1.1.26.
// Candidate 1.1.26: derive build output version from Gradle, retain exact signer checks.
// G phase 7: expire abandoned repair reservations only, not verified photo retention.
// G phase 8: shared receipt integrity preflight and private path alias rejection.
// G phase 9: bounded configurable photo quota, additive SQLite v4 and origin-scoped settings.
// G phase 10: common physical/reservation counters for quota and profile.
// H phase 1: shared verified byte writer; existing photo inventory remains owner.
// H phase 2: additive original receipt inventory and canonical media identity.
// H phase 3: shared volume admission and original lease/receipt owner delegation.
// H phase 4: authenticated selected-original worker, shared network transport and explicit cancellation.
// H phase 5: durable cancellation generation and original profile controls.
// H phase 6: session-bound receipt and single-use local playback grant.
// H phase 7: bounded original maintenance and fresh-catalog reconciliation.
// 2026-12-03: native catalog resume event and mechanical upload notification extraction.
// 2026-12-03: extract unchanged SQLite creation/migrations; retain single native DB owner.
// 2026-12-03: isolated offline cleanup, video presentation and WebView configuration.
// 2026-12-03: native read-only queries, poster decoder and AUDIO chooser classification.
// 2026-12-03: video-only architecture, source/cache factory, presentation and single load control.
// 2026-12-03: native video Media3 event adapter and shared media item construction.
// 2026-12-03: original inventory read-only queries and record values under same owner.
// 2026-12-03: final original inventory cleanup ownership and formatting only.
// 2026-12-05: upload-only candidate; native Google bounded 16 MiB video and Drime one-part local lookahead.
// 2026-12-09 SQL audit A: anonymous diagnostic counts only; no storage query, auth or media delivery changes.
// 2026-12-09 B: bounded verified snapshot reuse and unchanged-revision proof renewal.
// 2026-12-09 B3: no-op duplicate metadata and unchanged post-trash quota observations.
// 2026-12-09 C1: reuse only current verified duplicate preflight catalog; retain exact comparison and legacy fallback.
// 2026-12-09 C2-C4: verified legacy locators, OPFS absence proof, idempotent AUDIO confirmation.
// Authorized inactive native direct transport candidate: no runtime call site.
// Authorized inactive direct-v2 journal and window; legacy hashes unchanged.
// 2026-12-16: explicit Android queue handoff repair, guarded sleeping-chain wake only; preserve every other hash.
// SO-N01: reviewed private photo receipt read by identity; existing upload and backend hashes remain pinned.
// SO-N02: bounded private staging for native photo chunks; no upload/backend mutation.
// SO-A03: reviewed native photo capacity/temporary write failure handling and physical file tests only.
const expected={
  "android/app/src/test/java/com/havananice/cloud/NativeOfflineHierarchyTest.kt": "e510b3aa6d850f551af499cae9289fa519af05dc",
  "android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineHierarchy.kt": "b0fe0ae47179475773370a366e893f2598712937",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoPressureTest.kt": "a50cd4c5934ee3ac48906c1c2e76672140bb8139",
  'worker/audio/store.ts':'b63cee91005bc580316c2adb937e8b0043e4d7e0',
  'worker/auth/store.ts':'b93cbe543be84f104e2dd8c73be8b4df5eebff6b',
  'worker/books/routes.ts':'237259748078493ffe58bfb00ef6616c525a90e8',
  'worker/books/store.ts':'edad6805ed73b3d902996ac9afbffffe00c924be',
  'worker/catalog/admin-routes.ts':'7d204a084149f23ff5275eb3e407842229eb7373',
  'worker/catalog/duplicate-routes.ts':'e486b2c2b64fe9fbcd5c38a5df8248542693efaa',
  'worker/catalog/folder-routes.ts':'44d56a8099eef4ce0e5f17f7af6d86e95d9d5160',
  'worker/catalog/folder-store.ts':'2182b25fa1257c5118c98df3e17881de1b6c7277',
  'worker/catalog/read-routes.ts':'7b221f858bdffeaed2cb30329d589d91c7551893',
  'worker/catalog/read-store.ts':'180de0cc1687768096b40e743c79f94819a9e378',
  'worker/catalog/register-store.ts':'b525310aad10230daf13af32de1216ef3e9fada8',
  'worker/catalog/selection-routes.ts':'e208e3d0969c96c90bf5053616810f332067e005',
  'worker/catalog/trash-routes.ts':'866a1a4eae5bc6e6182c42c44434ea24fb0b98aa',
  'worker/catalog/write-store.ts':'74dfc9a6a6a7fc07a42c13abfc6786abe12c441d',
  'worker/contracts/env.ts':'10777b7f4b7c9d6b21962e8382b4ee9b2cd22b7f',
  'worker/drime/read-store.ts':'34846891a07956a99240917120f6076566e9c4bb',
  'worker/drime/storage-routes.ts':'cc96243f365739fa43a9414eb60ec3582e6381ad',
  'worker/drime/store.ts':'8dbb371349952a6b89976623572b0f0d2ace022d',
  'worker/drime/upload-routes.ts':'e980185afb3243b7ea72015e3c0231f8b21adb2f',
  'worker/google/account-routes.ts':'1e4e2fecd7b16a4d988a275888a4cb0aea4f3f94',
  'worker/google/account-store.ts':'972a31fb189f0f5597dffacc684780efb440b989',
  'worker/google/sync-routes.ts':'0d18661bb990cc8491ba90e3c76fdafa2bd72e81',
  'worker/google/sync-store.ts':'901074f0d149cb1bb3e35f6d3ff58805aa7aca3b',
  'worker/google/upload-routes.ts':'043aec2e43d3ac65098daddacb3b5039c3f96f7c',
  'worker/http/usage-routes.ts':'3305a307ce31358f6a64b1e0ea5c5d103c0cdd03',
  'worker/media/delivery-routes.ts':'242dacb9a8c390964e4adfee55bff1c8ffe01b6c',
  'worker/opfs/routes.ts':'6ee98b85c7a9c8cbb13250917e9c08fb15e9d77e',
  'worker/opfs/store.ts':'aa1ace4b4866b4b3a5d44c03576f7e76001ae639',
  'worker/storage/gallery-core.ts':'6956d947af10181f8a0a131055c657404b03777c',
  'worker/storage/keys.ts':'1079ebcb30f272b41fb149405d83dbcbc6fd2be1',
  'worker/storage/lookup.ts':'45ab457c0fdc80aff7bdfe958548f54212b2003e',
  'worker/storage/owner.ts':'896e57d30a93d82a5add8dd02f961e03dceb394e',
  'worker/storage/rpc.ts':'4735ca840d318b14568b5197aafdc09d1c54c370',
  'worker/audio/routes.ts':'1dd2d56903059304253ddc85d37110e89c7a616a',
  // M02: server-only owner extraction; no API, persistence or policy change.
  'worker/auth/routes.ts':'9a7875c99e38fe90b69fb4d64ea6f7a0eed4f8ab',
  'worker/auth/session.ts':'4b677aaa8fe0cc95934352c09f17be5b732ca762',
  'worker/google/transport.ts':'a77cc1a18a69935b79c00b42e4175818551c1eb1',
  'worker/contracts/records.ts':'6f3717a89925377e797f2de470fdebc0baef33e7',
  'worker/http/response.ts':'5c239d2967c8dff7e3de9193d6eab9c5ec5ade14',
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoChunkTransfer.kt": "a2c4633207b905f8d7fba6faaf4274a8450fe23a",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimePosterTimeTest.kt": "70f9cbb07bca6f4461bf212fef86d6a36c49ffdb",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimeDirectEngineTest.kt": "6dffc34a56d9d6965c09c99ee04269cbf310939d",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectEngine.kt": "ffa698a41720f753909a15a8883f8f46dedd99a9",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectJournal.kt": "cc3431e2df31ad70ae615982cc76612a2b39cc7e",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimeDirectJournalTest.kt": "95387455965d93f436522a46545805447011e82f",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectTransport.kt": "e09f9417121464aab90924e4884e55e14d0fd9d1",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectApi.kt": "1f78e81907a019ae98919145b3995234a8dd4c0d",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeThumbnailWorker.kt": "2dea753664bab063ce9fb68bc81024a300f27200",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDerivativeRecoveryWorker.kt": "e8ee2517c3f6a1a1c2dfe64026e920adf1f9e2fc",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimeDirectTransportTest.kt": "c548b683d2050c87d93fed7074c99a4aae53d459",
  "worker/sql-audit.ts": "ab062a88ac80c75a08c7d795b53eb5211afa5784",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimePartPreparation.kt": "c4237bd4b202ae071ee2a19e46d3fc73afe67ec1",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimePartPreparationTest.kt": "186b3f5550cc41b73f37946a84203e44916afd0a",
  "worker/catalog-revision-journal.ts": "9c7d96b262c5ea78072534e5ed308c11fce0ea92",
  // NAT-SQL-01: authenticated saved-video maintenance only; transport unchanged.
  "worker/native-maintenance.ts": "3a19a73db9859d93107ecd6d0abcb312e7f315fd",
  "worker/catalog-durable-history.ts": "509b3332b46fe5001d52dac2b2382cfa3a6f1239",
  "android/app/src/test/java/com/havananice/cloud/NativeGoogleQuotaBatchTest.kt": "88db1088f975271bb8979db3537a7492222f1b16",
  "android/app/src/main/java/com/havananice/cloud/providers/google/NativeGoogleQuotaBatch.kt": "d8c5d9ff1c76571f2b357ff16ba4a90cf96be8df",
  "worker/catalog-read-coalescer.ts": "8b0ec0bec7e78bbbfcedacd7fc3ef018ee5f1412",
  "worker/legacy-media-lookup.ts": "e65c7e94539a193cc55bcbdd06f51d8d28561050",
  "android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt": "e64aea65eab15bfd2c841eb3bf1b29faa652c265",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoRecordValues.kt": "972182572615dbf4fc4f66517bd606708d9d9d37",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueries.kt": "631e252fd6ba4df5cec1e4ce89289b42fe75622f",
  "android/app/src/main/java/com/havananice/cloud/providers/google/NativeGoogleUpload.kt": "ed6ac5cc8c6bc64950e6a95fd74c7917eae40992",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalRecordValues.kt": "3787ee633793cba15400c9b8b937787c7083168d",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoEvents.kt": "14855eb1387583e1a35342f4f5876e93aa7c4ead",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoSources.kt": "b4f4773891629a002f3c6532fb18b8512e31890f",
  "android/app/src/main/java/com/havananice/cloud/app/NativeAudioChooserPolicy.kt": "8433585dbfdde4aa98c83744f8edcaf47433143d",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoPoster.kt": "6f7e1eb898acb0db3dec2685eb2a1b167fe02c9c",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalQueries.kt": "b1fa0571ab74f223de7d0729cb01b8b8fc6a393e",
  "android/app/src/main/java/com/havananice/cloud/app/NativeWebViewSettings.kt": "2c2a21430ca0fcca3376c91a51d728d43625f8e9",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoPresentation.kt": "24995b700b66f80b900510ab2eca9ab7875f46a7",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalCleanup.kt": "8f4f66a89366dbfdb8618aaa7d6e284ee03923b5",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadWorkerNotifications.kt": "3dc619424cbf99ec88a343247f72c9442d5f5530",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimePolicyTest.kt": "8d3d110159f847c9fe4082c00d4babbdf0d46ef2",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoLayout.kt": "fc5f0a1f181ab8e0780bdf647430a5824584c717",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadErrors.kt": "e7d9501013fb3bd0c78c40aa356ee864290d651b",
  "android/app/src/main/java/com/havananice/cloud/providers/google/GoogleDriveUploadApi.kt": "fa4b288dae2cbd84f3f0a5697e3e1e536adf6c39",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeUpload.kt": "aee77b2ba16d08e64a1d00e33984b84d2ca7fe7c",
  "android/app/src/test/java/com/havananice/cloud/NativeDrimeDirectUploadTest.kt": "fc41f26371417ae7fb2cf39ae8330dc06f15b821",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectUpload.kt": "a400564ddfa47413be6c2ece8f18fcb98583fffb",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeThumbnail.kt": "7b28d73bba1ca60c264e121b5ef956ef9515490b",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeSource.kt": "61e4d886e523dfbd801cae1a19a461473a319035",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimePolicy.kt": "a8a4e0120e8947c5b76705d4a6f70beaf7bdd0ea",
  "android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeApi.kt": "82ffe3ab73fb9fbd95d62b662163ab6b113fbcc9",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalFilePaths.kt": "94def84c4c327d3a58e8810bda05e53a681429a4",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoPlaylist.kt": "80d9cf05219c9e172699c67f0d76ac97f276a512",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoTime.kt": "b7245b80c8c9294a6e811ea637cd7c3748746b9c",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoPlayerFactory.kt": "68986a742c2150927aa972391d82eaca3fca1057",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalSchema.kt": "436e282ec9273b00fae66759c8c66660ddd6b34d",
  "android/app/src/test/java/com/havananice/cloud/NativeVideoPresentationTest.kt": "6b16b8dab938a5d71d7bd4e59b2a884ad779e1ab",
  "android/app/src/test/java/com/havananice/cloud/NativeCompressedVideoTest.kt": "f9ca5a3747cd70bb634cb21933492163cd8343a2",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeCompressedVideo.kt": "7fce6b553726973885e76c2d4c429aea3093c303",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalMaintenanceWorker.kt": "b0e88e713f82bc9055ec47f690936c8cda18b207",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalMaintenanceFlight.kt": "bb9b266a2c789ca4ecb997020b0e23019b06ab9c",
  "android/app/src/test/java/com/havananice/cloud/NativeOriginalMaintenanceFlightTest.kt": "6af2d072f5c214c83d7e3b36919c339f25494b42",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalAuthorization.kt": "6e1a410b07db11a44e585806e5085e08f43ff6c8",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalPlayback.kt": "fe6c42e34ed989e3c3df30ad7b0d0e84c9f9b965",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOfflineNetwork.kt": "30537cb41b23b33c204b3aa26ad2f735142c3a8f",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalDownloadWorker.kt": "4f320028c500e5740bf09174db7c307faed97ac3",
  "android/app/src/test/java/com/havananice/cloud/NativeOriginalSelectionTest.kt": "98286aa6c537972eb5d869baa3b85bdbab410fa6",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalPolicy.kt": "e0431da3359d25d433497bf7c15cdb20fa17e7e9",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalInventory.kt": "68cf3bfece2b2cdfbffe2bdf66aebf94c987adc4",
  "android/app/src/test/java/com/havananice/cloud/NativeOriginalPolicyTest.kt": "8d74480adb7c068a4b1ae4041058c5dc7e80f6cb",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalMedia.kt": "cc1a75e56e618780b50c87dc819cfbe1ee75d1f9",
  "android/app/src/test/java/com/havananice/cloud/NativeOriginalMediaTest.kt": "e84840983b009988671fad419c19d98d123665f3",
  "android/app/src/main/java/com/havananice/cloud/offline/NativeOfflineFiles.kt": "52528b995f0e909cb623359d0e2529d02a5cbc87",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoRepairWorker.kt": "09b7c7d7502fca01a9be4d38763966743a82a1e2",
  // SN-01 release receipt/generation gate; SN-02 candidate adds read-only free-space field only.
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt": "a0e1839979bea957cef8f992e6db36b8308cd758",
  "android/app/src/main/java/com/havananice/cloud/photos/NativeOfflinePreferences.kt": "6e61c4499748ecdc0e99f7a872a4ac344f2ca061",
  "android/app/src/test/java/com/havananice/cloud/NativeOfflinePreferencesTest.kt": "940140c1bdd93ae88611a5f4f64597c3d9949988",
  "android/app/src/main/java/com/havananice/cloud/security/NativeDeviceCredential.kt": "ff0d80d194183407ed45c1a4826dcf6815842935",
  "android/app/src/main/java/com/havananice/cloud/security/NativeDeviceEnrollment.kt": "5a88e4d3c65def77a98ee6425a4420d4995248be",
  "android/app/src/main/java/com/havananice/cloud/security/NativeEnrollmentView.kt": "ec059acd9a8c93f2716b5122aacc0c7092a1893b",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoSyncJournal.kt": "32cd7cbe47e1fc8cab6d95e28dddf80873f7c2a1",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoSyncJournalTest.kt": "97dc3b3f0264ce5b0cecd82d64f1cbac056c4e45",
  "android/app/src/main/java/com/havananice/cloud/security/NativeOfflineAccess.kt": "5095a1ab8373d290ca18e1c35892de6c5081b236",
  "android/app/src/test/java/com/havananice/cloud/NativeOfflineAccessTest.kt": "d0e96b6ce79574b1f8e3cba8318bccf46f72815d",
  "android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt": "42a84d6ae71defc57903fb3ed3effd6e3e649386",
  "android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt": "13f8a6511c5501cb49bbc727b32407768972d0c9",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPlanner.kt": "72824651513fce78018a68ded31efb1807ff64b3",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPendingPlan.kt": "f7a9b08030192429f746b38aac3567451c2680e8",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoPendingPlanTest.kt": "066b96ab35e99fbc371801d8cb31e8d755e89e33",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoFilesTest.kt": "dfed12358405ddfad0e398f88a47ad163a944abb",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoStore.kt": "fa84285fc17d9104095d97cabafcd7585f808157",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoSourcePolicy.kt": "536a495ae3a9d6b98f5b2c66649313f475a7d7d7",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoTransfer.kt": "a244e45469319c4755c85df1a023e5f20a0102f6",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoTransferTest.kt": "30921d447c2e8a0fb0d1207c823a14d3e450a58e",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoLoopbackTransferTest.kt": "a64fe5213c77c769137c4fbfe10daffebc3025f6",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQualityRetry.kt": "4b32ac045506b5ec953f3f99759f1a0b142d972e",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueue.kt": "a61c4a0754ea7c4bf8d93d4a1142c2256062b74b",
  // SN-04E2: run-scoped native credential exchange; no production activation.
  "android/app/src/main/java/com/havananice/cloud/photos/NativeCatalogBootstrap.kt": "e00ec764201e7d5b1ce7bbf754819d228e193036",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoRunSession.kt": "54725c424afdb6ef4a066a03912f167ceac82cda",
  "android/app/src/test/java/com/havananice/cloud/NativePhotoRunSessionTest.kt": "fb62d7a8caa239c89375f44ab9b25b113471ea21",
  // SN-04E3: bounded native thumbnail intake; queue still disabled.
  "android/app/src/main/java/com/havananice/cloud/photos/NativeThumbnailRetention.kt": "c8aa0e65d67d36d68f5a056f9e578a955c8dba0b",
  "android/app/src/test/java/com/havananice/cloud/NativeThumbnailRetentionTest.kt": "c131f9793141dd7a26d19aa9468e7248d28a0ca4",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueueController.kt": "845960d108356f34e557bb23ed072fd15c4bbda0",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoSchema.kt": "e057562ee90091cb064e187fba7f4ff934a38c8d",
  "android/app/src/main/java/com/havananice/cloud/photos/NativePhotoFiles.kt": "d7d8c29de6ddc3d566745e47aaae45f0c833f98e",
  "android/app/src/test/java/com/havananice/cloud/NativeUrlPolicyTest.kt": "eb9cbcacb21c6a40ad4626e9441a6dde8bed167a",
  "android/app/src/main/java/com/havananice/cloud/security/NativeUrlPolicy.kt": "d8ffacb1219da2fca706db7f50b0c55d7db72531",
  "android/app/src/test/java/com/havananice/cloud/NativeAudioPolicyTest.kt": "dba42068964531528f9876254c3e01226a389348",
  "android/app/src/main/java/com/havananice/cloud/uploads/NativeAudioPolicy.kt": "cbb4f665703290f24f243ae1f6b4d653345a7e71",
  "worker/book-api.ts": "91db5f6607d02bc628154adf556ce0a6e81c48b4",
  "android/app/src/test/java/com/havananice/cloud/UploadTransferPolicyTest.kt": "d5019467e9a7084c54f9ab5590ae37e47a03d849",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadTransferPolicy.kt": "204cbf8430170cae25496f1f6e67c47ae6f6d9f0",
  "android/.gitignore": "09e7fa09cf9a217f2b881764557ea6839dce4704",
  // 2026-12-10: approved same-signer, non-debug candidate build only; stable version unchanged.
  "android/app/build.gradle": "6283ce5beb1ed2cc3feae00372ae40e001d2ab2d",
  "android/app/proguard-rules.pro": "b005845ea332ca7a30ac7beac3db4f280abefbe0",
  "android/app/src/main/AndroidManifest.xml": "5bc04bcc649579d0b078daa63208d2cb430bb9e9",
  "android/app/src/main/java/com/havananice/cloud/app/AppConfig.kt": "7628f18b37986943aa475227ce78b231f5885319",
  "android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt": "d28af0696ec48c85c40ed02f4ece7c0e898321a3",
  "android/app/src/main/java/com/havananice/cloud/bridges/NativeDiagnosticsBridge.kt": "35f4b523c9aa67b78cfd5febccb45598efd84a79",
  "android/app/src/main/java/com/havananice/cloud/bridges/NativeDownloadBridge.kt": "bd531fd8aaf559b441c16ad48f16ca26b6559853",
  "android/app/src/main/java/com/havananice/cloud/bridges/NativeMediaBridge.kt": "2e91bedfddad8bf5d669560c9be85644a5898643",
  // SN-03A candidate: explicit catalog-authority capability; upload bridge unchanged otherwise.
  "android/app/src/main/java/com/havananice/cloud/bridges/NativeUploadBridge.kt": "80da8dbfd3bce8ff30cac303569cceaf995735c2",
  "android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt": "2c0a6ca24cd8f74adaa582027035c4b38a922658",
  "android/app/src/main/java/com/havananice/cloud/uploads/QueueItem.kt": "4b33b63567bda97f73ae271f5914f43e86e35e15",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadNotificationGuard.kt": "83d114e59047948f429844931d462c2dea16dc88",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadScheduler.kt": "461e497f4939a4a105dc823cd28ff4b82e501389",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadStore.kt": "fd724ca1d547e076fb2acac9017aebd2edb099a9",
  "android/app/src/main/java/com/havananice/cloud/uploads/UploadWorker.kt": "abc2588d6ddac6f3de30a5c489b136bcbb651a8c",
  "android/app/src/main/java/com/havananice/cloud/uploads/NativeUploadJobService.kt": "e663c43cdf0d7cf1777903b6f5d48f7c886d4ecb",
  "android/app/src/main/java/com/havananice/cloud/uploads/UriChunkRequestBody.kt": "8ece1fa9130f396bc2662ed6ce6150dbc9185285",
  "android/app/src/main/java/com/havananice/cloud/diagnostics/VideoDiagnostics.kt": "0c68e760d1b242b497d65d00b0a73e98d1ff856e",
  "android/build-media3-apk.sh": "6ea8a5be1edd392c186ed464213bff5bd41b73c5",
  "android/build.gradle": "5e85eee0cdc5577b9e2a0455ca9fd5a10d8cec71",
  "android/gradle.properties": "e6961679fc95d6da9ab1dc56ee2e9d98ecbe6e63",
  "android/settings.gradle": "0d0bd06ca094a3d798f60acf546a3790de284420",
  "package.json": "5ed1af515e9eb92c7143db36112fbbd68e86fd9a",
  "public/_headers": "3d04407cebaebf5040fbdab41d1851f1bd29f117",
  "public/about.html": "158477291ec53da7d9ef2df122f30e62ea5d5c69",
  "public/cloud-info.css": "a0821da7dc6eab5b1c69fd9e1b138600fd7c323a",
  "public/icon.svg": "880cd4dcfcae9dce2e62cc720fefe34d9f41c0c0",
  "public/manifest.webmanifest": "fc0f7b4f469b0cb0534cf176258e8a9c267bce79",
  "public/privacy.html": "ad6f32891e79708832f609029839a378d28898c6",
  "public/sw.js": "84612883523f44153885ad77bfadce89a55b7440",
  "public/terms.html": "1ae00d6846f745a42d881bbd8bb635cd5ffb66e9",
  "vite.config.ts": "c6a39c0c6be91024090997381a5cac04ed37ff62",
  "worker/audio-folder-policy.ts": "589599ddb59a0a9029e348c666c398c77fe66fe1",
  "worker/audio-upload-policy.ts": "afabd03bb1168b126d4113389fd85570d8d493ad",
  "worker/account-quota.ts": "9fa72a40a4f36539077d0b9772820623be500013",
  "worker/account-views.ts": "dc2174cec0f5f038a6246b54e8bca442b2bceef7",
  "worker/bootstrap-catalog.ts": "dc848147967ea5f031279831c0997efab0e31a62",
  "worker/catalog-views.ts": "9a410ee3861117086669c47c4239062b75691ff3",
  "worker/cloudflare-usage.ts": "e0a1405a4f010847fcf927e5b07a3286e33e87bf",
  "worker/drive-run-cache.ts": "d1d0e50965f024d12c593fccc37d9cf365c473e6",
  "worker/drive-sync-projections.ts": "341e6811438b5b0cf062762038c064e83e3cd122",
  "worker/duplicate-groups.ts": "c00cddcdfe9f9d3d55c1030c4fc5e4760dbe0b9c",
  "worker/folder-validation.ts": "9736424d8fbe123d983470371305a2ec91828123",
  "worker/media-selection.ts": "ed2df373a41a2214ab91ec64040a1bf1c1eb9010",
  "worker/opfs-video-api.ts": "c5045b6ce7861ac475f4e4938732cd5dbdb2b5f8",
  "worker/opfs-session-views.ts": "7a7b40ea2319515fe1c43d0225e71144de72ba4d",
  "worker/upload-request-projections.ts": "70cd6c19c6973db88cfc52f52ef21ccf4f388feb",
  "worker/media-delivery-projections.ts": "83b1b268a814423cbb69c6b1441f5ca9ece5ddcb",
  // Approved SQL incremental rollout: only CATALOG_DELTA_ENABLED=1 added; all prior settings retained.
  "wrangler.jsonc": "5f06ef3c39ef14051d92022262c835c2097b4d43"
};
// Approved package C foundation: native AUDIO session and idempotent finalization only.
// 2026-12-01 P0 quota: only direct folder/account reads on upload admission/registration.
// 2026-12-02 Drime: optional private RPC quota endpoint, existing auth, no Google mutation.
// Drime provider identity: canonical media type, distinct index; no uploads activated.
// Drime read-only streaming dispatch before Google account lookup; no admission.
// Drime local-only restore and fail-closed permanent deletion until durable coordination.
// Independent Drime thumbnail dispatch; no provider admission.
// Drime gated durable operation coordinator; keep all legacy Drive routes.
// Drime receipt-first verification and explicit capacity flag.
// Drime quota normalization only; no legacy Drive route changes.
// Drime internal read-only transfer audit; no legacy upload mutation.
// Durable Drime multipart receipts and bounded read-only legacy probe.
// Catalog revision push only; existing provider storage remains canonical.
// Approved native module reorganization and independent Drime admission gate.
// 2026-12-06: approved Drime-only read admission, existing DO memory, no catalog/storage mutation.
// Drime-only adaptive admission and bounded private memory after authentication.
// Drime-only authenticated edge derivative cache, no Google or original mutation.
// Drime HD internal gate OFF; durable receipt candidate and fail-closed deletion guard.
// HD derivative-first gated deletion, existing original intent retained.
// Separate authenticated HD delivery, no writes or original changes.
// Gated post-catalogued optional display upload, no activation.
// Explicit gated HD receipt recovery, no automatic scan or original mutation.
// 2026-12-08: authorized isolated Drime derivative admission and scoped catalog response consolidation.
// Approved isolated Drime conditional private derivative revalidation; Google routes untouched.
// Approved authenticated Drime image URL descriptor, exact identity checks unchanged.
// 2026-12-08: authorized D/E and G1-G3 SQL optimizations; retain exact hash enforcement.
 // Approved extraction of legacy read-only admission + inactive direct-v2 reservation RPC.
// Approved direct-v2 creation lifecycle, internal and disabled.
// Direct-v2 internal authorization/reconciliation RPC (disabled).
// Candidate direct-v2 finish and shared catalog publication; no HTTP activation.
// 2026-12-26 DR-R05: authenticated Drime originals/thumbnail receipt route only.
// Exact Worker blob reviewed against the preceding protected release; all other pins remain unchanged.
const approvedWorkerBlob='3a1a67b9060caa3a9b5827e39bb4a4791b2b8d6e';
// SN-04E4: candidate-only legacy display witness, no change to default reads.
assert.equal(execFileSync('git',['hash-object','--','integrations/drime/delivery.ts'],{cwd:root,encoding:'utf8'}).trim(),'5c102c85dac0c2c44f7b317ae439666c43c209ca');
const paths=Object.keys(expected);
const getTracked = () => execFileSync('git',
  ['ls-files','--','android','worker','public','wrangler.jsonc','package.json','vite.config.ts'],
  {cwd:root,encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean);
const tracked=getTracked();
assert.deepEqual(tracked.sort(),[...paths,'worker/index.ts'].sort(),
  'Only the explicitly approved production/native/secondary-OPFS files may exist');
for(const path of paths) {
  const current=execFileSync('git',['hash-object','--',path],{cwd:root,encoding:'utf8'}).trim();
  assert.equal(current,expected[path],'Protected runtime file changed unexpectedly: ' + path);
}
// Approved change set: removed obsolete external-app reservation; later
// consolidated three identical legacy thumbnail fallbacks into one helper
// (2026-11-04) without modifying API response behavior. Later gallery
// requests gained a bounded ?v revision key for fresh edge thumbnails.
// Legacy unversioned Android and offline copies retain the same URL.
assertWorkerOwnership();
const worker=readWorkerImplementation();
const audioRoutes=readFileSync(resolve(root,'worker/audio/routes.ts'),'utf8');
assert.ok(worker.indexOf('await handleAudioRequest(')>worker.indexOf('if (!authenticated) {'));
// AUDIO is a separate authenticated catalog: files are kept in Drive but
// never indexed as visual media or in OPFS. The attached original Android
// APK keeps its original photo/video-only picker and upload queue;
// the approved 1.1.16 addition is an isolated HTML audio chooser.
const audioPolicy=readFileSync(resolve(root,'worker/audio-upload-policy.ts'),'utf8');
const audioFolderPolicy=readFileSync(resolve(root,'worker/audio-folder-policy.ts'),'utf8');
assert.match(audioFolderPolicy,/export const AUDIO_FOLDER_PREFIX/);
assert.match(audioFolderPolicy,/export function normalizeAudioFolderName/);
assert.match(worker,/async listAudioFolders\(\): Promise<AudioFolderRecord\[\]>/);
assert.match(worker,/async moveAudio\(key: string, folderKey: string \| null\)/);
assert.match(audioRoutes,/url.pathname === '\/api\/audio\/move' && request.method === 'POST'/);
assert.match(audioRoutes,/await googleStore\(env\).moveAudio\(key, folderKey\)/);
assert.match(worker,/async createAudioFolder\(name: string, parentKey: string \| null = null\)/);
assert.match(audioRoutes,/await googleStore\(env\).createAudioFolder\(name, parentKey\)/);
assert.doesNotMatch(audioFolderPolicy,/\bfetch\(|\bcaches\.|\bindexedDB\b|\blocalStorage\b/);
assert.match(worker,/async listAudio\(\): Promise<AudioRecord\[\]>/);
assert.match(worker,/async getAudio\(key: string\): Promise<AudioRecord \| null>/);
assert.match(audioRoutes,/audioContentMatch && request.method === 'GET'/);
assert.match(audioRoutes,/await store.getAudio\(audioKey\)/);
assert.match(audioRoutes,/driveHeaders.set\('range', requestedRange\)/);
assert.match(audioRoutes,/'cache-control': 'private, no-store, no-transform'/);
assert.match(worker,/async registerAudioIdempotent\(record: AudioRecord\)/);
assert.match(worker,/matchesAudioUploadRoute\(upload\.category, audioChunk\)/);
assert.match(worker,/audioUpload && !isAllowedAudioUpload\(name, size, type\)/);
assert.match(audioPolicy,/export function isAllowedAudioUpload/);
assert.match(audioPolicy,/export function matchesAudioUploadRoute/);
assert.doesNotMatch(audioPolicy,/\bfetch\(|\blocalStorage\b|\bindexedDB\b|\.storage\.|\.put\(|\.delete\(/);
// One approved batch of ten read-only Drive catalog sync responsibilities.
// Durable Object retains all reads, writes, run snapshots and revisions.
const driveSyncPolicy=readFileSync(resolve(root,'worker/drive-sync-projections.ts'),'utf8');
for (const symbol of [
  'driveAccountFolderKey', 'driveFolderKey', 'allowDriveAutoImport',
  'projectDriveAccountRootFolder', 'resolveDriveParent', 'projectSyncedDriveFolder',
  'isVisualDriveMimeType', 'isManuallyPlacedDriveMedia', 'safeDriveMediaSize',
  'projectUpdatedDriveMedia', 'projectNewDriveMedia',
]) {
  assert.ok(driveSyncPolicy.includes('export function '+symbol),'missing Drive sync projection: '+symbol);
  assert.match(worker,new RegExp('\\b'+symbol+'\\('));
}
assert.match(worker, /this\.driveRunCache\.getOrLoad\(account\.id, runId/);
assert.match(worker, /if\(!this.historyEnabled\(\)\)\{if \(wroteRoot \|\| wroteEntries\) await this\.catalogChanged\(\);\}/);
const syncOwner=worker.slice(worker.indexOf('  async syncDriveBatch('),worker.indexOf('  async finishDriveSync('));
assert.match(syncOwner,/if\(this.historyEnabled\(\)\)await this.writeFolderCatalog\(\{\[FOLDER_PREFIX\+accountFolderKey\]:accountFolder\}\)/);
assert.match(syncOwner,/commitTrackedMediaChange\(this.ctx.storage,CATALOG_REVISION_KEY,projectSyncHistoryKeys\(pendingWrites,MEDIA_PREFIX\),tx=>tx.put\(pendingWrites\)\)/);
assert.match(syncOwner,/await tx.put\(pendingWrites\);\s*if \(Object.keys\(indexWrites\).length\) await tx.put\(indexWrites\);\s*if\(this.historyEnabled\(\)\)await this.atomicMediaRevision\(tx,projectSyncHistoryKeys\(pendingWrites,MEDIA_PREFIX\)\)/);
// Ten pure cleanup policies for final Drive reconciliation; existing DO
// still owns all writes, reads, deletion precedence and catalog revision.
for (const symbol of [
  'remoteDriveFolderIdFromKey', 'expandHiddenDriveDescendants',
  'projectHiddenDriveSyncFlags', 'isOwnedLiveDriveMedia',
  'shouldRemoveHiddenDriveMedia', 'shouldRemoveStaleDriveMedia',
  'isOwnedDriveFolder', 'shouldRemoveHiddenDriveFolder',
  'shouldRemoveStaleDriveFolder', 'projectFinishedDriveSyncAccount',
]) assert.ok(driveSyncPolicy.includes('export function '+symbol),'missing cleanup projection '+symbol);
for (const call of [
  'expandHiddenDriveDescendants(', 'projectHiddenDriveSyncFlags(',
  'shouldRemoveHiddenDriveMedia(', 'shouldRemoveStaleDriveMedia(',
  'shouldRemoveHiddenDriveFolder(', 'shouldRemoveStaleDriveFolder(',
  'projectFinishedDriveSyncAccount(',
]) assert.ok(worker.includes(call),'missing store cleanup owner '+call);
const finishOwner=worker.slice(worker.indexOf('  async finishDriveSync('),worker.indexOf('  async registerUploadSession('));
assert.match(finishOwner,/if\(!this.historyEnabled\(\)\)\{if \(removedMedia \|\| removedFolders\) await this\.catalogChanged\(\);\}/);
assert.match(finishOwner,/if\(this.historyEnabled\(\)\)await this.writeFolderCatalog\(newHidden\);else await this.ctx.storage.put\(newHidden\)/);
assert.equal((finishOwner.match(/if\(this.historyEnabled\(\)\)await this.writeFolderCatalog\(\[storageKey\]\);else await this.ctx.storage.delete\(storageKey\)/g)||[]).length,2);
assert.doesNotMatch(driveSyncPolicy,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
// 2026-11-05 intentional, audited Worker change for the single legacy PDF
// stuck in Trash: expose the actual Google Drive HTTP status on failed
// restore/delete. This may improve diagnosis but NEVER bypasses a failed
// request, clears an unverified catalog record, or changes the existing
// verified Drive DELETE 404 behavior. Approved new blob recorded above.
assert.match(worker, /if \(!driveResponse\.ok && driveResponse\.status !== 404\)\s*\{\s*failed\.push\(\{ key, error: 'google_delete_http_' \+ driveResponse\.status \}\);/);
assert.match(worker, /if \(!driveResponse\.ok\)\s*\{\s*failed\.push\(\{ key, error: 'google_restore_http_' \+ driveResponse\.status \}\);/);
// Confirm source invariants with cloudflare-core-contracts.test.mjs.
// Approved change set removes only the obsolete external application reservation:
 // no remaining Worker route, Durable Object status reader or backend module.

// Approved surgical extraction: only read-only bootstrap response policy,
 // never the catalog reads, authentication, Drive, OPFS, or Durable Object writes.
// Approved read-only catalog visibility/trash projection extraction.
 // All Durable Object reads, 100-entry orphan repair writes, media deletion,
 // hidden folders, revision bumps and Drive indexing remain in their canonical storage owners.
const catalogViews=readFileSync(resolve(root,'worker/catalog-views.ts'),'utf8');
// Account list projection is read-only. Public responses must never include
// Google refresh tokens; internal list retains the original records and order.
const accountViews=readFileSync(resolve(root,'worker/account-views.ts'),'utf8');
assert.match(worker, /return projectPublicGoogleAccounts\(records\)/);
assert.match(worker, /return projectSortedStoredGoogleAccounts\(records\)/);
assert.match(accountViews, /export function projectPublicGoogleAccounts/);
assert.match(accountViews, /export function projectSortedStoredGoogleAccounts/);
assert.match(accountViews, /\{ refreshToken: _refreshToken, \.\.\.account \}/);
assert.doesNotMatch(accountViews, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
assert.match(worker, /projectVisibleCatalogMedia\(records, validFolderKeys\)/);
assert.match(worker, /projectTrashedCatalogMedia\(records\)/);
assert.match(worker, /projectCatalogRepairEntries\(repairRecords, MEDIA_PREFIX\)/);
assert.match(worker, /repairEntries\.slice\(index, index \+ 100\)/);
const repairOwner=worker.slice(worker.indexOf('  async listMedia('),worker.indexOf('  async listTrashedMedia('));
assert.match(repairOwner,/if\(this.historyEnabled\(\)\)\{this.driveRunCache.clear\(\);await this.writeFolderCatalog\(writes\);\}\s+else await this.ctx.storage.put\(writes\)/);
assert.match(repairOwner,/if\(!this.historyEnabled\(\)\)await this.catalogChanged\(\)/);
assert.match(catalogViews, /export function projectVisibleCatalogMedia/);
assert.match(catalogViews, /export function projectTrashedCatalogMedia/);
assert.match(catalogViews, /export function projectCatalogRepairEntries/);
// Idempotent registration retains legacy field precedence; the store still
// owns remote-id lookup, authoritative writes and revision invalidation.
assert.match(worker, /mergeIdempotentMediaRecord\(existing, record\)/);
assert.match(worker, /await this\.registerMedia\(merged\)/);
assert.match(catalogViews, /export function mergeIdempotentMediaRecord/);
// Legacy indexed media recovery retains the Durable Object as the only owner
// of stored index reads, stale-entry deletions and index backfill writes.
assert.match(worker, /findLegacyMediaByRemoteId\(/);
assert.match(worker, /await this\.ctx\.storage\.put\(indexKey, legacy\.key\)/);
assert.match(worker, /await this\.ctx\.storage\.delete\(indexKey\)/);
assert.match(catalogViews, /export function findLegacyMediaByRemoteId/);
// Media move/trash projections are pure; Durable Object still owns I/O,
// original key selection cap, catalog revisions and Drive cache invalidation.
assert.equal(worker.split('projectMediaMutationKeys(keys)').length,3);
const mediaProjectionOwner=worker.slice(worker.indexOf('  private async changeMediaRows('),worker.indexOf('  async trashMediaFast('));
assert.match(mediaProjectionOwner,/this\.driveRunCache\.clear\(\)/);
assert.match(mediaProjectionOwner,/projectMediaMutationKeys\(keys\)/);
assert.match(mediaProjectionOwner,/applyTrackedMediaProjection\(this.ctx.storage,CATALOG_REVISION_KEY,MEDIA_PREFIX,selected,project,/);
assert.match(mediaProjectionOwner,/await this\.ctx\.storage\.put\(storageKey, updated\)/);
assert.match(mediaProjectionOwner,/if\(changed.length\)await this.catalogChanged\(\)/);
const duplicateTrashStart=worker.indexOf('  async trashExactDuplicateCopies(');
const duplicateTrashEnd=worker.indexOf('  async moveMedia(',duplicateTrashStart);
assert.ok(duplicateTrashStart>0&&duplicateTrashEnd>duplicateTrashStart);
const duplicateTrash=worker.slice(duplicateTrashStart,duplicateTrashEnd);
assert.match(duplicateTrash,/this\.ctx\.storage\.transaction\(/);
assert.match(duplicateTrash,/sameExactDuplicate\(keep,item\)/);
assert.match(duplicateTrash,/if\(result.length\)await this.atomicMediaRevision\(tx,result.map\(item=>item.key\)\)/);
assert.match(worker,/return writeAtomicMediaRevision\(tx,CATALOG_REVISION_KEY,this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1',keys\)/);
assert.match(duplicateTrash,/this\.notifyCatalogChanged\(\)/);
assert.match(worker, /projectTrashedMediaRecord\(record, trashedAt, clearFolderOnRestore\)/);
assert.match(worker, /projectMovedMediaRecord\(record, folderKey\)/);
assert.match(catalogViews, /export function projectMediaMutationKeys/);
assert.match(catalogViews, /export function projectTrashedMediaRecord/);
assert.match(catalogViews, /export function projectMovedMediaRecord/);
// Media registration and indexed deletion key layouts are pure; persistence,
// stale-index recovery and revision bumps stay in the original Durable Object.
assert.match(worker, /projectMediaRegistrationWrites\(/);
assert.match(worker, /projectMediaIndexedDeleteKeys\(/);
const registrationOwner=worker.slice(worker.indexOf('  async registerMedia('),worker.indexOf('  /** Internal maintenance RPC only.'));
assert.match(registrationOwner,/this\.ctx\.storage\.transaction\(async tx =>/);
assert.match(registrationOwner,/await tx\.put\(writes\)/);
assert.match(registrationOwner,/else await tx\.put\(CATALOG_REVISION_KEY, to\)/);
assert.ok(registrationOwner.indexOf('await tx.put(writes)')<registrationOwner.indexOf('this.notifyCatalogChanged()'));
assert.match(worker, /await this\.ctx\.storage\.delete\(keys\)/);
assert.match(catalogViews, /export function projectMediaRegistrationWrites/);
assert.match(catalogViews, /export function projectMediaIndexedDeleteKeys/);
assert.doesNotMatch(catalogViews, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
const bootstrapPolicy=readFileSync(resolve(root,'worker/bootstrap-catalog.ts'),'utf8');
assert.match(worker, /classifyBootstrapStorageFailure\(error\)/);
assert.match(worker, /buildBootstrapCatalogResponse\(\{/);
assert.match(bootstrapPolicy, /catalogIntegrity: buildBootstrapCatalogIntegrity\(etag,/);
assert.match(bootstrapPolicy, /export function classifyBootstrapStorageFailure\(/);
assert.match(bootstrapPolicy, /export function buildBootstrapCatalogIntegrity\(/);
assert.match(bootstrapPolicy, /export function buildBootstrapCatalogResponse/);
assert.doesNotMatch(bootstrapPolicy, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
// Approved non-mutating duplicate-group projection extraction.
 // The authorized Worker still owns every catalog read, digest enrichment,
 // Google token refresh, and the entire duplicate upload-check endpoint.
const duplicatePolicy=readFileSync(resolve(root,'worker/duplicate-groups.ts'),'utf8');
assert.match(worker, /buildExactDuplicateCatalogProjection\(items, enriched\)/);
assert.match(worker, /await store\.updateMedia\(updated\)/);
assert.match(duplicatePolicy, /export function buildExactDuplicateCatalogProjection\(/);
assert.match(worker, /normalizeDuplicateUploadCheck\(body\)/);
assert.match(worker, /buildDuplicateUploadCheckProjection\(files, existing\)/);
assert.match(duplicatePolicy, /export function normalizeDuplicateUploadCheck\(/);
assert.match(duplicatePolicy, /export function buildDuplicateUploadCheckProjection\(/);
assert.doesNotMatch(duplicatePolicy, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
// Approved non-mutating folder hierarchy and reorder policy extraction.
 // Authenticated routes still own every catalog read, folder mutation,
 // trash operation and response status. Never perform storage I/O in this owner.
const folderPolicy=readFileSync(resolve(root,'worker/folder-validation.ts'),'utf8');
assert.match(worker, /folderParentChangeError\(key, parentKey, folders\)/);
assert.match(worker, /buildFolderReorderProjection\(body, folders\)/);
assert.match(folderPolicy, /export function folderParentChangeError\(/);
assert.match(folderPolicy, /export function buildFolderReorderProjection/);
assert.match(worker, /nextFolderSiblingOrder\(folders, parentKey\)/);
assert.match(worker, /buildFolderGroupProjection\(/);
assert.match(worker, /await store\.updateFolders\(grouping\.updates\)/);
assert.match(folderPolicy, /export function nextFolderSiblingOrder\(/);
assert.match(folderPolicy, /export function buildFolderGroupProjection/);
assert.match(worker, /normalizeFolderCreateInput\(body\)/);
assert.match(worker, /normalizeFolderUpdateInput\(body, existing\)/);
assert.match(worker, /normalizeFolderGroupKeys\(body\)/);
assert.match(worker, /buildFolderReparentProjection\(/);
assert.match(folderPolicy, /export function normalizeFolderCreateInput\(/);
assert.match(folderPolicy, /export function normalizeFolderUpdateInput\(/);
assert.match(folderPolicy, /export function normalizeFolderGroupKeys\(/);
assert.match(folderPolicy, /export function buildFolderReparentProjection/);
assert.match(worker, /wrapperDraft, compareFolderDisplayOrder/);
assert.doesNotMatch(worker, /function compareFolderDisplayOrder/);
assert.match(folderPolicy, /export function compareFolderDisplayOrder\(/);
// Approved catalog-only ordering projection. The Durable Object still owns
// folder reads and persistence; exact parent-first/locale sort stays unchanged.
assert.match(worker, /return projectSortedCatalogFolders\(/);
assert.match(folderPolicy, /export function projectSortedCatalogFolders/);
// Hidden Drive folder keys are projected without any storage I/O or mutation.
// The original store alone controls cache invalidation, writes and revision.
assert.match(worker, /buildHiddenDriveFolderWrites\(folders, HIDDEN_DRIVE_FOLDER_PREFIX\)/);
assert.match(worker, /projectHiddenDriveFolderIds\(entries\.keys\(\), prefix\)/);
assert.match(worker, /await this\.writeFolderCatalog\(updates\)/);
const accountOwner=worker.slice(worker.indexOf('  async upsertGoogleAccount('),worker.indexOf('  async getStoredGoogleAccountsByIds('));
assert.match(accountOwner,/await this\.writeFolderCatalog\(\{\[ACCOUNT_PREFIX\+account.id\]:account\}\)/);
assert.match(accountOwner,/beginUntrackedMutation\(account.id.startsWith\('drime:'\)\?'all':'google-only'\)/);
assert.match(folderPolicy, /export function buildHiddenDriveFolderWrites/);
assert.match(folderPolicy, /export function projectHiddenDriveFolderIds/);
// Bulk folder update and delete key planning is pure; Durable Object retains
// original persistence, cache invalidation and catalog revision ownership.
assert.match(worker, /projectFolderStorageWrites\(records, FOLDER_PREFIX\)/);
assert.match(worker, /projectFolderStorageDeleteKeys\(keys, FOLDER_PREFIX\)/);
assert.match(worker, /await this\.writeFolderCatalog\(writes\)/);
assert.match(worker, /await this\.writeFolderCatalog\(storageKeys\)/);
const folderWriter=readFileSync(resolve(root,'worker/catalog-durable-history.ts'),'utf8');
assert.match(worker,/await writeFolderStructure\(this.ctx.storage,CATALOG_REVISION_KEY,writes,this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)/);
assert.match(folderWriter,/if\(Array.isArray\(writes\)\)await tx.delete\(writes\);else await tx.put\(writes\)/);
assert.match(folderWriter,/if\(enabled\)await storage.transaction\(async tx=>\{await mutate\(tx\);await writeAtomicStructureRevision/);
assert.match(folderWriter,/else\{await mutate\(storage\);await storage.put\(revisionKey,crypto.randomUUID\(\)\);\}/);
assert.match(folderPolicy, /export function projectFolderStorageWrites/);
assert.match(folderPolicy, /export function projectFolderStorageDeleteKeys/);
assert.doesNotMatch(folderPolicy, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
// Approved pure media selection normalization for existing group/move APIs.
 // Exact media reads, authorized writes, rollback on failed media grouping,
 // trash and all offline/cache/OPFS code remain in their current owners.
const mediaSelection=readFileSync(resolve(root,'worker/media-selection.ts'),'utf8');
assert.match(worker, /normalizeMediaGroupRequest\(body\)/);
assert.match(worker, /normalizeMediaMoveRequest\(body\)/);
assert.match(worker, /await store\.moveMedia\(keys, folderKey\)/);
assert.match(worker, /await store\.moveMedia\(moveKeys, folder\.key\)/);
assert.match(mediaSelection, /export function normalizeMediaGroupRequest/);
assert.match(mediaSelection, /export function normalizeMediaMoveRequest/);
assert.match(worker, /validateMediaGroupCatalog\(keys, sourceItems, target\)/);
assert.match(worker, /folderKey && !await store\.getFolder\(folderKey\)/);
const moveRoute=worker.slice(worker.indexOf("if (url.pathname === '/api/media/move' && request.method === 'POST')"),worker.indexOf("    if (url.pathname === '/api/audio' || url.pathname.startsWith('/api/audio/')) {",worker.indexOf("if (url.pathname === '/api/media/move' && request.method === 'POST')")));
assert.doesNotMatch(moveRoute,/store\.listFolders\(/);
assert.match(mediaSelection, /export function validateMediaGroupCatalog\(/);
assert.match(mediaSelection, /export function mediaMoveTargetExists\(/);
assert.doesNotMatch(mediaSelection, /\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
const catalogReadRoutes=readFileSync(resolve(root,'worker/catalog/read-routes.ts'),'utf8');
const catalogReadStore=readFileSync(resolve(root,'worker/catalog/read-store.ts'),'utf8');
assert.match(catalogReadRoutes,/import \{ clientHasCurrentCatalogVersion, validSnapshotCertificate \} from '\.\.\/\.\.\/src\/services\/catalog-conditional-version'/);
assert.match(catalogReadStore,/import \{ hasReadableCatalogShape \} from '\.\.\/\.\.\/src\/services\/catalog-conditional-version'/);
assert.equal(worker.split("from '../../src/services/catalog-conditional-version'").length,3,
  'HTTP and storage owners must import the same canonical catalog contract, with no extra implementation');
for(const retired of ['/api/havana-nice-app/status','getHavanaNiceAppStatus',
  'HAVANA_APP_MEDIA_PREFIX','havana-v2-app-space']) {
  assert.equal(worker.includes(retired),false,'Obsolete external integration survived: '+retired);
}
const calculatedBlob=execFileSync('git',['hash-object','--','worker/index.ts'],
  {cwd:root,encoding:'utf8'}).trim();
assert.equal(calculatedBlob,approvedWorkerBlob,
  'Protected Worker source changed beyond approved audio, Books, native recovery and isolated Drime lifecycle releases');
// Video-only secondary API must never substitute for the primary gallery
// account. The SW must still bypass every API and preserve Smart Offline photos.
const opfsApi=readFileSync(resolve(root,'worker/opfs-video-api.ts'),'utf8');
// Pure secondary-OPFS session keys and views; primary and secondary storage
// and atomic lease transactions still have their single existing DO owner.
const opfsSessionViews=readFileSync(resolve(root,'worker/opfs-session-views.ts'),'utf8');
// Share read-only upload input, account ranking and completion logic across
// fast, native and chunked endpoints; keep Google I/O in this Worker.
const uploadPolicy=readFileSync(resolve(root,'worker/upload-request-projections.ts'),'utf8');
// The ten media delivery projections stay read-only. Drive fetches, streaming,
// thumbnail shared cache and authorization remain in their original Worker route.
const mediaDelivery=readFileSync(resolve(root,'worker/media-delivery-projections.ts'),'utf8');
for (const symbol of [
  'isMediaCatalogQuotaFailure', 'mediaCatalogRetryAfterSeconds',
  'preferredMediaContentType', 'preferredMediaAcceptRanges',
  'mediaAttachmentDisposition', 'projectedDriveMediaResponseHeaders',
  'preferredDrivePreviewUrl', 'drivePreviewQuality',
  'isImagePreviewContentType', 'privateMediaPreviewHeaders',
]) assert.ok(mediaDelivery.includes('export function '+symbol),
  'missing media delivery projection: '+symbol);
for(const call of [
  'isMediaCatalogQuotaFailure(error)',
  'projectedDriveMediaResponseHeaders(driveResponse.headers)',
  'preferredDrivePreviewUrl(metadata.thumbnailLink)',
  'privateMediaPreviewHeaders(',
]) assert.ok(worker.includes(call),'lost media delivery owner: '+call);
assert.match(worker,/const thumbnailCache = caches\.default;/);
assert.match(worker,/await thumbnailCache\.match\(thumbnailCacheKey\)/);
assert.match(worker,/thumbnailCache\.put\(/);
assert.doesNotMatch(mediaDelivery,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
for (const symbol of [
  'normalizeDriveUploadName', 'normalizeDriveUploadSize',
  'normalizeDriveUploadMimeType', 'normalizeDriveUploadFolderKey',
  'normalizeDriveUploadEventName', 'isValidDriveUploadInput',
  'eligibleDriveUploadAccounts', 'projectDriveUploadAccountSummary',
  'projectDriveChunkResumeOffset', 'projectDriveUploadMediaRecord',
]) assert.ok(uploadPolicy.includes('export function '+symbol),
  'missing upload projection: '+symbol);
assert.equal(worker.split('eligibleDriveUploadAccounts(accounts, size)').length,4);
assert.equal(worker.split('projectDriveUploadAccountSummary(selected, eligible[0].freeBytes)').length,3);
assert.equal(worker.split('projectDriveUploadAccountSummary(selected, selectedFreeBytes)').length,2);
assert.equal(worker.split('projectDriveUploadMediaRecord(').length,3);
assert.match(worker,/await store\.registerUploadSession\(completedUpload\)/);
assert.match(worker,/await store\.registerMediaIdempotent\(record\)/);
assert.doesNotMatch(uploadPolicy,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
for (const symbol of [
  'uploadSessionStorageKey', 'opfsActiveUploadPointerKey',
  'projectSecondaryUploadWrites', 'matchesOpfsIndexedSession',
  'projectLatestLegacyOpfsSession', 'shouldDeleteOpfsActivePointer',
  'opfsVideoStorageKey', 'projectSortedOpfsVideoRecords',
  'opfsUploadInitializationLeaseKey', 'isActiveOpfsUploadLease',
  'projectOpfsUploadLease', 'isOwnedOpfsUploadLease',
]) assert.ok(opfsSessionViews.includes('export function '+symbol),
  'missing secondary OPFS pure policy: '+symbol);
assert.match(worker,/projectLatestLegacyOpfsSession\(sessions\.values\(\), sourceKey\)/);
assert.match(worker,/this\.ctx\.storage\.transaction\(async tx =>/);
assert.match(worker,/projectOpfsUploadLease\(token, Date\.now\(\)\)/);
assert.match(worker,/await this\.ctx\.storage\.delete\(uploadSessionStorageKey\(key, UPLOAD_PREFIX\)\)/);
assert.doesNotMatch(opfsSessionViews,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
const sw=readFileSync(resolve(root,'public/sw.js'),'utf8');
assert.match(worker, /getByName\('opfs-video-secondary'\)/);
assert.match(worker, /handleOpfsVideoRequest/);
assert.match(opfsApi, /if \(!url\.pathname\.startsWith\('\/api\/opfs\/video\/'\)\) return null;/);
assert.match(opfsApi, /getOpfsVideo\(sourceKey\)/);
assert.match(opfsApi, /claimOpfsUploadInitialization\(sourceKey\)/);
assert.match(opfsApi, /releaseOpfsUploadInitialization\(sourceKey, claim\)/);
assert.match(worker, /this\.ctx\.storage\.transaction\(async tx =>/);
assert.match(sw, /const SHELL = 'hn-cloud-shell-v2'/);
assert.match(sw, /const PHOTOS = 'hn-cloud-private-photos-v1'/);
assert.match(sw, /if \(url\.pathname\.startsWith\('\/api\/'\)\) return;/);
assert.doesNotMatch(sw, /caches\.delete\(PHOTOS\)/);

console.log('PRODUCTION SEPARATION AUDIT: ' + JSON.stringify({
  baselineCommit,protectedBlobs:paths.length,
  androidProtected:paths.filter(p=>p.startsWith('android/')).length,
  backendProtected:paths.filter(p=>p.startsWith('worker/')).length+1,
  publicProtected:paths.filter(p=>p.startsWith('public/')).length,
  workerIndexApprovedRemoval:true,
  productionDeploymentNotVerifiedBySourceCheck:true,
}));

