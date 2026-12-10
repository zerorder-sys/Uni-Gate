import { z } from 'zod';

export const profiles = ['convex-circle', 'convex-squircle', 'concave', 'lip'] as const;
export const qualities = ['Automatic', 'Ultra Liquid Glass', 'Balanced', 'Lightweight', 'Disabled'] as const;
export const color = z.string().regex(/^#[\da-f]{6}$/i);
export const glassRanges = {
  refractiveIndex: [1, 2.2, .01], refractionStrength: [0, 2, .05], thickness: [1, 40, 1],
  bezelWidth: [1, 40, 1], edgeCurvature: [.5, 2, .05], transparency: [0, 1, .01],
  blur: [0, 18, .5], saturation: [.5, 2, .05], borderRadius: [0, 64, 1],
  borderOpacity: [0, .8, .01], highlightIntensity: [0, 2, .05],
  highlightOpacity: [0, 1, .01], lightDirection: [-180, 180, 1],
  highlightWidth: [.5, 10, .5], rimSoftness: [.1, 1, .05], shadowIntensity: [0, 1, .02],
  animationIntensity: [0, 1, .05],
} as const;
type Numeric = keyof typeof glassRanges;
const numbers = Object.fromEntries(Object.entries(glassRanges).map(([key, [low, high]]) =>
  [key, z.number().finite().min(low).max(high)])) as Record<Numeric, z.ZodNumber>;
export const glassSchema = z.strictObject({ ...numbers, profile: z.enum(profiles), tint: color, secondaryHighlight: z.boolean() });
export type GlassConfig = z.infer<typeof glassSchema>;
export type Quality = typeof qualities[number];
const crystal: GlassConfig = {
  profile: 'convex-squircle', refractiveIndex: 1.5, refractionStrength: 1, thickness: 17, bezelWidth: 16,
  edgeCurvature: 1, transparency: .72, blur: 2, saturation: 1.14, tint: '#102b26', borderRadius: 30,
  borderOpacity: .18, highlightIntensity: 1.15, highlightOpacity: .65, lightDirection: -125,
  highlightWidth: 2, rimSoftness: .65, secondaryHighlight: true, shadowIntensity: .48, animationIntensity: .6,
};
export const presets: Record<string, GlassConfig> = {
  'Crystal Clear': crystal,
  'Soft Frosted': { ...crystal, blur: 10, transparency: .46, tint: '#293738' },
  'Dark Liquid': { ...crystal, transparency: .32, tint: '#0a1818', blur: 5 },
  'Light Liquid': { ...crystal, transparency: .83, tint: '#adbcb6', blur: 4 },
  'Deep Glass': { ...crystal, thickness: 30, bezelWidth: 25, refractionStrength: 1.5, tint: '#0c2830' },
  'Subtle Glass': { ...crystal, bezelWidth: 6, thickness: 8, blur: 3, borderRadius: 14, highlightOpacity: .38 },
  'Solid Minimal': { ...crystal, transparency: 0, refractionStrength: 0, blur: 0, highlightOpacity: 0, tint: '#182522' },
};
