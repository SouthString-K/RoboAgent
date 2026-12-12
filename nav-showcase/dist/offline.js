// A script tag works on file:// even when fetch of a local binary is blocked.
// Hosted pages continue to request each model component only when needed.
if (location.protocol === "file:") {
  let loading;
  window.loadOfflineData = () => {
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "./assets/offline-data.js";
        script.onload = () => resolve(window.roboOfflineData);
        script.onerror = () => {
          loading = null;
          reject(new Error("Offline data unavailable"));
        };
        document.head.append(script);
      });
    }
    return loading;
  };
}
