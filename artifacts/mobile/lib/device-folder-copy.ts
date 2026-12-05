import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { requireNativeModule } from "expo-modules-core";

type VituFolderModule = {
  copyUriAsync(fromUri: string, toUri: string): Promise<void>;
};

export async function copyIntoDeviceFolder(fromUri: string, toUri: string): Promise<void> {
  if (Platform.OS === "android") {
    const module = requireNativeModule<VituFolderModule>("VituFolder");
    await module.copyUriAsync(fromUri, toUri);
    return;
  }

  await FileSystem.copyAsync({ from: fromUri, to: toUri });
}
