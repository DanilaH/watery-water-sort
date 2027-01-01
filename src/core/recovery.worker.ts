import {findRecovery} from './recoverySearch';

// A separate short-lived worker keeps a multi-step rollback off the render thread.
self.onmessage=({data})=>self.postMessage(findRecovery(data));
