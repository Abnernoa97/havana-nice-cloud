import type {MediaRecord} from './media-types';
import {mediaSourceUrl} from './original-media-url';
import {drimeCachedSnapshotHint} from '../../integrations/drime/edge-thumbnail';

/** Native Media3 and HTML video cannot set the derivative request header.
 * Use the existing same-origin thumbnail route, exact immutable locator,
 * no token, no signed URL and no original-size fallback. Offline retains
 * the canonical receipt path. Google URLs are unchanged. */
export function mediaPosterUrl(item:MediaRecord,connected=true):string{
 const url=mediaSourceUrl(item,'thumbnail',connected);
 if(!url.includes('?drimeId='))return url;
 const hint=drimeCachedSnapshotHint(item);
 return hint?url+'&drimePoster='+encodeURIComponent(hint):url;
}
