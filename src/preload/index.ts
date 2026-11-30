import { contextBridge, ipcRenderer } from 'electron';

export interface Phase0SpikeApi {
  runSpikeRender: (opts?: { outPath?: string }) => Promise<{
    ok: boolean;
    path?: string;
    durationMs?: number;
    sizeBytes?: number;
    error?: string;
  }>;
  cancelSpikeRender: () => Promise<boolean>;
  onProgress: (cb: (progress: number) => void) => () => void;
}

const api: Phase0SpikeApi = {
  runSpikeRender: (opts) => ipcRenderer.invoke('phase0:render', opts ?? {}),
  cancelSpikeRender: () => ipcRenderer.invoke('phase0:cancel'),
  onProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: number) => cb(progress);
    ipcRenderer.on('phase0:progress', handler);
    return () => ipcRenderer.removeListener('phase0:progress', handler);
  },
};

contextBridge.exposeInMainWorld('promoSpike', api);
