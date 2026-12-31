// Minimal ambient declarations for the Chrome MV3 APIs used by AegisMask.
// Keeps the extension dependency-free without requiring @types/chrome.

declare namespace chrome {
  namespace storage {
    interface StorageChange<T = unknown> {
      oldValue?: T;
      newValue?: T;
    }
    interface LocalStorageArea {
      get(
        keys?: string | string[] | Record<string, unknown> | null
      ): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const local: LocalStorageArea;
    const onChanged: {
      addListener(
        callback: (
          changes: Record<string, StorageChange>,
          areaName: string
        ) => void
      ): void;
    };
  }

  namespace action {
    function setIcon(details: {
      path: Record<string, string>;
    }): Promise<void>;
    function setTitle(details: { title: string }): Promise<void>;
  }

  namespace runtime {
    const id: string;
    interface MessageSender {
      url?: string;
    }
    function sendMessage(message: unknown): Promise<unknown>;
    const onInstalled: {
      addListener(callback: () => void): void;
    };
    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void
        ) => boolean | void
      ): void;
    };
  }
}
