import { fetchAndActivate, getRemoteConfig, getValue, type RemoteConfig } from "firebase/remote-config";
import { app } from "./firebase";

import { DEFAULTS } from "./configDefaults";

export { DEFAULTS };

export type ConfigKey = keyof typeof DEFAULTS;
type Value<K extends ConfigKey> = (typeof DEFAULTS)[K] extends number ? number : (typeof DEFAULTS)[K] extends boolean ? boolean : string;

let rc: RemoteConfig | undefined;

export function initConfig(): Promise<boolean> {
  try {
    rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : 3_600_000;
    rc.defaultConfig = { ...DEFAULTS };
    return fetchAndActivate(rc).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

export function cfg<K extends ConfigKey>(key: K): Value<K> {
  const d = DEFAULTS[key];
  if (!rc) return d as Value<K>;
  const v = getValue(rc, key);
  if (typeof d === "number") {
    const n = v.asNumber();
    return (Number.isFinite(n) && n > 0 ? n : d) as Value<K>;
  }
  if (typeof d === "boolean") return v.asBoolean() as Value<K>;
  return (v.asString() || d) as Value<K>;
}
