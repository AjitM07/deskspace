import type { DeskspaceApi } from '../../../preload/index';

declare global {
  interface Window {
    deskspace: DeskspaceApi;
  }
}

export {};
