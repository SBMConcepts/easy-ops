export interface FeatureFlags {
  enableWhatsappCheckIn: boolean
  enableAiForecasting: boolean
  enableSchoolFleet: boolean
  enableEdAdminSync: boolean
}

export const DEFAULT_FEATURE_FLAGS: Readonly<FeatureFlags> = Object.freeze({
  enableWhatsappCheckIn: import.meta.env.VITE_ENABLE_WHATSAPP === 'true',
  enableAiForecasting: import.meta.env.VITE_ENABLE_AI_FORECASTING === 'true',
  enableSchoolFleet: import.meta.env.VITE_ENABLE_SCHOOL_FLEET === 'true',
  enableEdAdminSync: import.meta.env.VITE_ENABLE_EDADMIN_SYNC === 'true',
})

export function isFeatureEnabled(
  flagName: keyof FeatureFlags,
  overrides?: Partial<Record<keyof FeatureFlags, boolean | undefined>>
): boolean {
  const override = overrides?.[flagName]
  if (typeof override === 'boolean') {
    return override
  }
  return DEFAULT_FEATURE_FLAGS[flagName]
}
