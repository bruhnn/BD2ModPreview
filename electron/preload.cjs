const { contextBridge, ipcRenderer, webUtils } = require("electron")

contextBridge.exposeInMainWorld("electron", {
  invoke: (command, args) => ipcRenderer.invoke(command, args),
  getPathForFile: file => webUtils.getPathForFile(file),
  onAssetDownload: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on("asset-download", listener)
    return () => ipcRenderer.removeListener("asset-download", listener)
  },
  onLaunch: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on("launch", listener)
    return () => ipcRenderer.removeListener("launch", listener)
  },
})
