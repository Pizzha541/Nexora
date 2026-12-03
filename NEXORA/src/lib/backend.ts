import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { createProfile, localBootstrap, NEXORA_PRESET_FILES } from "./defaults";
import type { BootstrapState, ButtonEvent, DeviceMode, InstalledPlugin, KeyConfig, MacroDefinition, ObsCatalog, Profile, UpdateStatus, VisualAsset, VisualSettings, VoxoraCatalog } from "../types";

const clone = <T,>(value: T): T => structuredClone(value);
const invoke = <T,>(command: string, args?: Record<string, unknown>): Promise<T> =>
  window.nexoraDesktop?.invoke<T>(command, args) ?? tauriInvoke<T>(command, args);

export async function getBootstrapState(): Promise<BootstrapState> {
  try {
    return await invoke<BootstrapState>("get_bootstrap_state");
  } catch {
    return clone(localBootstrap);
  }
}

export async function readBuiltinInitialScreen(): Promise<string> {
  try {
    return await invoke<string>("read_builtin_initial_screen");
  } catch {
    return `${import.meta.env.BASE_URL}assets/noxorabanner.png`;
  }
}

export async function setOnboardingCompleted(completed: boolean): Promise<boolean> {
  try {
    return await invoke<boolean>("set_onboarding_completed", { completed });
  } catch {
    localStorage.setItem("nexora.onboardingCompleted", String(completed));
    return completed;
  }
}

export async function saveProfile(profile: Profile): Promise<Profile> {
  try {
    return await invoke<Profile>("save_profile", { profile });
  } catch {
    localStorage.setItem(`nexora.profile.${profile.id}`, JSON.stringify(profile));
    return profile;
  }
}

export async function createBackendProfile(name: string): Promise<Profile> {
  try {
    return await invoke<Profile>("create_profile", { name });
  } catch {
    return createProfile(name);
  }
}

export async function duplicateBackendProfile(profileId: string): Promise<Profile> {
  return invoke<Profile>("duplicate_profile", { profileId });
}

export async function deleteBackendProfile(profileId: string): Promise<string> {
  return invoke<string>("delete_profile", { profileId });
}

export async function saveBackendMacro(macroDefinition: MacroDefinition): Promise<MacroDefinition> {
  return invoke<MacroDefinition>("save_macro", { macroDefinition });
}

export async function deleteBackendMacro(macroId: string): Promise<void> {
  await invoke("delete_macro", { macroId });
}

export async function executeBackendMacro(macroId: string): Promise<string> {
  return invoke<string>("execute_macro", { macroId });
}

export async function stopBackendMacros(): Promise<string> {
  return invoke<string>("stop_macros");
}

export async function setActiveProfile(profileId: string): Promise<void> {
  try {
    await invoke("set_active_profile", { profileId });
  } catch {
    localStorage.setItem("nexora.activeProfile", profileId);
  }
}

export async function setProfileOrder(profileIds: string[]): Promise<void> {
  await invoke("set_profile_order", { profileIds });
}

export async function exportBackendProfile(profileId: string): Promise<string> {
  return invoke<string>("export_profile", { profileId });
}

export async function importBackendProfile(): Promise<Profile | null> {
  return invoke<Profile | null>("import_profile");
}

export async function setTheme(theme: BootstrapState["theme"]): Promise<BootstrapState["theme"]> {
  return invoke<BootstrapState["theme"]>("set_theme", { theme });
}

export async function setDeviceMode(mode: DeviceMode): Promise<BootstrapState["device"]> {
  try {
    return await invoke("set_device_mode", { mode });
  } catch {
    return { connected: mode === "simulation", mode, name: mode === "simulation" ? "DisplayPad simulado" : "Mountain DisplayPad" };
  }
}

export async function setAutoDetectDevice(enabled: boolean): Promise<boolean> {
  try {
    return await invoke<boolean>("set_auto_detect_device", { enabled });
  } catch {
    localStorage.setItem("nexora.autoDetectDevice", String(enabled));
    return enabled;
  }
}

export async function refreshDeviceStatus(): Promise<BootstrapState["device"]> {
  try {
    return await invoke("refresh_device_status");
  } catch {
    return { connected: false, mode: "hardware", name: "Mountain DisplayPad", lastError: "El backend Tauri no está disponible" };
  }
}

export async function listenForButtonEvents(durationMs = 15_000): Promise<ButtonEvent[]> {
  return invoke<ButtonEvent[]>("listen_for_button_events", { durationMs });
}

export async function testObsConnection(url: string, password: string): Promise<string> {
  return invoke<string>("test_obs_connection", { url, password });
}

export async function forgetObsConnection(): Promise<string> {
  return invoke<string>("obs_forget_connection");
}

export async function executeObsAction(action: string, settings: Record<string, unknown> = {}): Promise<string> {
  return invoke<string>("obs_action", { action, settings });
}

export async function getObsScenes(): Promise<{ current: string; scenes: string[] }> {
  return invoke("obs_get_scenes");
}

export async function getObsCatalog(): Promise<ObsCatalog> {
  return invoke("obs_get_catalog");
}

export async function getVoxoraCatalog(): Promise<VoxoraCatalog> {
  return invoke("voxora_get_catalog");
}

export async function executeVoxoraAction(action: string, settings: Record<string, unknown> = {}): Promise<string> {
  return invoke<string>("voxora_action", { action, settings });
}

export async function authorizeTwitch(clientId: string): Promise<string> {
  return invoke<string>("twitch_authorize", { clientId });
}

export async function forgetTwitchConnection(): Promise<string> {
  return invoke<string>("twitch_forget");
}

export async function executeTwitchAction(action: string, settings: Record<string, unknown> = {}): Promise<string> {
  return invoke<string>("twitch_action", { action, settings });
}

export async function pickFile(): Promise<string | undefined> {
  return (await invoke<string | null>("pick_file")) ?? undefined;
}

export async function executeConfiguredKey(key: KeyConfig): Promise<string> {
  return invoke<string>("execute_key_action", { key, keyIndex: key.index });
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  return invoke("update_get_status");
}

export async function checkForAppUpdate(): Promise<UpdateStatus> {
  return invoke("update_check");
}

export async function installAppUpdate(): Promise<UpdateStatus> {
  return invoke("update_install");
}

export async function importVisualAsset(file: File): Promise<VisualAsset> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
  const base64Data = dataUrl.slice(dataUrl.indexOf(",") + 1);
  try {
    return await invoke<VisualAsset>("import_visual_asset", {
      name: file.name,
      mimeType: file.type,
      base64Data,
    });
  } catch (error) {
    const local: VisualAsset = {
      id: crypto.randomUUID(),
      name: file.name,
      mimeType: file.type,
      fileName: file.name,
      sizeBytes: file.size,
      animated: file.type === "image/gif",
      importedAt: new Date().toISOString(),
    };
    localStorage.setItem(`nexora.asset.${local.id}`, dataUrl);
    if (String(error).includes("Formato") || String(error).includes("12 MB")) throw error;
    return local;
  }
}

export async function readVisualAsset(assetId: string): Promise<string> {
  const preset = NEXORA_PRESET_FILES.find(([id]) => id === assetId);
  if (preset && !window.nexoraDesktop) return `${import.meta.env.BASE_URL}assets/presets/${preset[1]}`;
  const local = localStorage.getItem(`nexora.asset.${assetId}`);
  if (local) return local;
  return invoke<string>("read_visual_asset", { assetId });
}

export async function deleteVisualAsset(assetId: string): Promise<void> {
  if (NEXORA_PRESET_FILES.some(([id]) => id === assetId)) throw new Error("Las imágenes incluidas con NEXORA no se eliminan; puedes dejar de usarlas en cualquier tecla.");
  localStorage.removeItem(`nexora.asset.${assetId}`);
  await invoke("delete_visual_asset", { assetId });
}

export async function importBaseCampAssets(): Promise<{ imported: number; total: number; source: string }> {
  return invoke("import_basecamp_assets");
}

export async function saveVisualSettings(visualSettings: VisualSettings): Promise<VisualSettings> {
  try {
    return await invoke<VisualSettings>("save_visual_settings", { visualSettings });
  } catch {
    localStorage.setItem("nexora.visualSettings", JSON.stringify(visualSettings));
    return visualSettings;
  }
}

export async function applyHardwarePage(keys: Profile["keys"]): Promise<string> {
  return invoke<string>("hardware_apply_page", { keys });
}

export async function applyHardwareKey(key: Profile["keys"][number]): Promise<string> {
  return invoke<string>("hardware_apply_key", { key });
}

export async function applyInitialScreen(): Promise<string> {
  return invoke<string>("hardware_apply_initial");
}

const fileToBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
  reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el paquete"));
  reader.readAsDataURL(file);
});

export async function installPluginPackage(file: File, options: { declaredLicense?: string; sourceUrl?: string } = {}): Promise<InstalledPlugin> {
  return invoke<InstalledPlugin>("plugin_install_package", {
    approvedInstall: true,
    base64Data: await fileToBase64(file),
    declaredLicense: options.declaredLicense,
    sourceUrl: options.sourceUrl,
    free: true,
  });
}

export async function installCatalogPlugin(catalogId: string): Promise<InstalledPlugin> {
  return invoke<InstalledPlugin>("plugin_install_catalog", { catalogId, approvedInstall: true });
}

export async function setPluginExecutionApproval(pluginId: string, approved: boolean): Promise<InstalledPlugin> {
  return invoke<InstalledPlugin>("plugin_set_execution_approval", { pluginId, approved });
}

export async function executePluginAction(pluginId: string, actionId: string, settings: Record<string, unknown>, keyIndex = 0): Promise<string> {
  return invoke<string>("plugin_execute_action", { pluginId, actionId, settings, keyIndex });
}

export async function openPluginPropertyInspector(pluginId: string, actionId: string, settings: Record<string, unknown>, contextId: string, keyIndex: number): Promise<string> {
  return invoke<string>("plugin_open_property_inspector", { pluginId, actionId, settings, contextId, keyIndex });
}

export async function uninstallPlugin(pluginId: string): Promise<string> {
  return invoke<string>("plugin_uninstall", { pluginId, confirmed: true });
}

