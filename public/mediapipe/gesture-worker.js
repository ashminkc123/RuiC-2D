// Hand-gesture recognition worker. Camera frames stay in this worker; only the
// gesture name and confidence go back to the page. Same pattern as tracking-worker.js.
const base = new URL(".", self.location.href).href.replace(/\/$/, "");
self.exports = {};
self.importScripts(`${base}/vision_bundle.js`);
const { GestureRecognizer, FilesetResolver } = self.exports;
let recognizer,
  last = -Infinity;
self.onmessage = async ({ data }) => {
  if (data.type === "init") {
    try {
      const files = await FilesetResolver.forVisionTasks(base);
      recognizer = await GestureRecognizer.createFromOptions(files, {
        baseOptions: { modelAssetPath: `${base}/gesture_recognizer.task`, delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 1,
      });
      self.postMessage({ type: "ready" });
    } catch (e) {
      self.postMessage({ type: "error", message: String(e?.message || e) });
    }
  } else if (data.type === "frame") {
    try {
      if (recognizer && data.timestamp > last) {
        last = data.timestamp;
        const r = recognizer.recognizeForVideo(data.frame, data.timestamp);
        const top = r.gestures?.[0]?.[0];
        self.postMessage({ type: "result", gesture: top?.categoryName || "None", score: top?.score || 0 });
      } else self.postMessage({ type: "result", gesture: "None", score: 0 });
    } catch {
      self.postMessage({ type: "result", gesture: "None", score: 0 });
    } finally {
      data.frame.close();
    }
  }
};
