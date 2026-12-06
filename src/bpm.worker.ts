import { estimateBpm } from "./bpm";
self.onmessage = (
  event: MessageEvent<{ samples: Float32Array; sampleRate: number }>,
) => {
  self.postMessage(estimateBpm(event.data.samples, event.data.sampleRate));
};
