import { Capacitor, registerPlugin } from '@capacitor/core';

export interface KeepAliveStatus {
  running: boolean;
  ignoringBattery: boolean;
  canNotify: boolean;
}

interface KeepAlivePlugin {
  start(): Promise<KeepAliveStatus>;
  stop(): Promise<KeepAliveStatus>;
  setText(o: { text: string }): Promise<void>;
  status(): Promise<KeepAliveStatus>;
  requestNotificationPermission(): Promise<void>;
  requestBatteryExemption(): Promise<KeepAliveStatus>;
}

export const KeepAlive = registerPlugin<KeepAlivePlugin>('KeepAlive');

export const isNative = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

/** 启动前台服务并申请通知 + 电池豁免（原生返回状态；浏览器空操作） */
export async function armKeepAlive(): Promise<KeepAliveStatus | null> {
  if (!isNative()) return null;
  await KeepAlive.requestNotificationPermission();
  const st = await KeepAlive.start();
  if (!st.ignoringBattery) await KeepAlive.requestBatteryExemption();
  return KeepAlive.status();
}

export async function disarmKeepAlive(): Promise<KeepAliveStatus | null> {
  if (!isNative()) return null;
  return KeepAlive.stop();
}

export async function pushKeepAliveText(text: string): Promise<void> {
  if (!isNative()) return;
  try {
    await KeepAlive.setText({ text });
  } catch {
    /* 服务未起时忽略 */
  }
}

export async function keepAliveStatus(): Promise<KeepAliveStatus | null> {
  if (!isNative()) return null;
  try {
    return await KeepAlive.status();
  } catch {
    return null;
  }
}
