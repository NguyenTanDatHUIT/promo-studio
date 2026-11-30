/// <reference types="vite/client" />
import type { PromoStudioBridge } from './ipc-contract';

declare global {
  interface Window {
    promoStudio?: PromoStudioBridge;
  }
}
