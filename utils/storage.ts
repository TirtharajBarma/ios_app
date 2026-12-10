let AsyncStorageInstance: any = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  AsyncStorageInstance = require("@react-native-async-storage/async-storage").default;
} catch {
  console.warn("AsyncStorage native module not found, using memory fallback.");
}

const memoryCache: Record<string, string> = {};
const memoryStorage = {
  getItem: async (key: string): Promise<string | null> => memoryCache[key] ?? null,
  setItem: async (key: string, value: string): Promise<void> => {
    memoryCache[key] = value;
  },
  removeItem: async (key: string): Promise<void> => {
    delete memoryCache[key];
  },
  multiRemove: async (keys: string[]): Promise<void> => {
    await Promise.all(keys.map((key) => memoryStorage.removeItem(key)));
  },
  clear: async (): Promise<void> => {
    Object.keys(memoryCache).forEach((key) => delete memoryCache[key]);
  },
};

// Keep browser/native persistence when available, but do not let static rendering
// fail when the web adapter touches `window` before a browser exists.
const safeGetItem = async (key: string): Promise<string | null> => {
  try {
    return await AsyncStorageInstance.getItem(key);
  } catch {
    return memoryStorage.getItem(key);
  }
};

const safeSetItem = async (key: string, value: string): Promise<void> => {
  try {
    await AsyncStorageInstance.setItem(key, value);
  } catch {
    await memoryStorage.setItem(key, value);
  }
};

const safeRemoveItem = async (key: string): Promise<void> => {
  try {
    await AsyncStorageInstance.removeItem(key);
  } catch {
    await memoryStorage.removeItem(key);
  }
};

const safeMultiRemove = async (keys: string[]): Promise<void> => {
  try {
    await AsyncStorageInstance.multiRemove(keys);
  } catch {
    await memoryStorage.multiRemove(keys);
  }
};

const safeClear = async (): Promise<void> => {
  try {
    await AsyncStorageInstance.clear();
  } catch {
    await memoryStorage.clear();
  }
};

const safeStorage = AsyncStorageInstance
  ? {
      getItem: safeGetItem,
      setItem: safeSetItem,
      removeItem: safeRemoveItem,
      multiRemove: safeMultiRemove,
      clear: safeClear,
    }
  : memoryStorage;

export default safeStorage;
