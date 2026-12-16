/** Verification previews follow the configured .env mode, independently of PM2's runtime mode. */
export function shouldPreviewVerificationCode(runtimeMode: string, configuredMode?: string) {
  if (runtimeMode === "test") return true;
  return (configuredMode || runtimeMode) === "development";
}
