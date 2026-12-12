import { z } from 'zod';
import { color, glassSchema, presets, qualities } from './glass';

export const id = z.uuid();
export const instant = z.iso.datetime().transform(value => new Date(value).toISOString());
export const codeFormat = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/);
export const httpsUrl = z.url({ protocol: /^https$/ }).max(2048).refine(v => { const u = new URL(v); return !u.username && !u.password; });
export const layouts = ['Standard article', 'Wide document', 'Compact resources', 'Full-width'] as const;
export const contentFormats = ['markdown', 'html'] as const;
export type ContentFormat = typeof contentFormats[number];
export const draftSchema = z.strictObject({
  title: z.string().trim().min(1).max(180), description: z.string().max(1500),
  // `markdown` stores the active document source for both formats; `format` selects the renderer.
  markdown: z.string().max(1048576), tags: z.array(z.string().trim().min(1).max(48)).max(30),
  layout: z.enum(layouts), format: z.enum(contentFormats).default('markdown'),
});
export function formatOf(value: { format?: string } | null | undefined): ContentFormat { return value?.format === 'html' ? 'html' : 'markdown'; }
export type Draft = z.infer<typeof draftSchema>;
export const versionSchema = draftSchema.extend({
  _id: id, pageId: id, number: z.int().positive(), mediaIds: z.array(id),
  createdAt: instant, summary: z.string().max(240),
});
export type Version = z.infer<typeof versionSchema>;
export const pageSchema = z.strictObject({
  _id: id, draft: draftSchema, draftRev: z.int().positive(), accessRev: z.int().nonnegative(),
  sequence: z.int().nonnegative(), publishedId: id.nullable(), scheduledId: id.nullable(),
  publishAt: instant.nullable(), unpublishAt: instant.nullable(), maintenance: z.boolean(),
  archived: z.boolean(), deletedAt: instant.nullable(), mediaIds: z.array(id), createdAt: instant, updatedAt: instant,
});
export type Page = z.infer<typeof pageSchema>;
export const codeInput = z.strictObject({
  pageId: id, code: codeFormat.optional(), enabled: z.boolean().default(true),
  expiresAt: instant.nullable().optional(), maximum: z.int().min(1).max(100000000).nullable().optional(),
  label: z.string().max(120).default(''), notes: z.string().max(1000).default(''),
});
export const codePatch = z.strictObject({
  pageId:id.optional(), code:codeFormat.optional(), enabled:z.boolean().optional(),
  expiresAt:instant.nullable().optional(), maximum:z.int().min(1).max(100000000).nullable().optional(),
  label:z.string().max(120).optional(), notes:z.string().max(1000).optional(),
});
export const codeSchema = codeInput.extend({
  _id: id, code: codeFormat, count: z.int().nonnegative(), revision: z.int().positive(), expiresAt: instant.nullable(),
  maximum: z.int().positive().nullable(), lastUsedAt: instant.nullable(), createdAt: instant, updatedAt: instant,
});
export type AccessCode = z.infer<typeof codeSchema>;
export const mediaSchema = z.strictObject({
  _id: id, fileId: z.string().regex(/^[\da-f]{24}$/), thumbnailId: z.string().regex(/^[\da-f]{24}$/).nullable(),
  filename: z.string().min(1).max(180), mime: z.string().max(100), size: z.int().nonnegative(),
  thumbnailBytes: z.int().nonnegative(), checksum: z.string().regex(/^[\da-f]{64}$/),
  width: z.int().positive().nullable(), height: z.int().positive().nullable(), alt: z.string().max(500),
  visibility: z.enum(['protected', 'branding']), createdAt: instant, updatedAt: instant,
});
export type Media = z.infer<typeof mediaSchema>;
export const analyticsSchema = z.strictObject({ _id: z.string().max(100), day: z.iso.date(), pageId: id, codeId: id, count: z.int().positive() });
export const logSchema = z.strictObject({ _id: id, action: z.string().max(150), resource: z.string().max(180), summary: z.string().max(240), outcome: z.enum(['success', 'denied', 'failure']), at: instant });
export type Activity = z.infer<typeof logSchema>;
export function references(content: string): string[] {
  return [...new Set(Array.from(content.matchAll(/(?:media:|::(?:audio|video|pdf|file)\[(?:media:)?)([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})/gi), match => match[1].toLowerCase()))];
}
export function safeLink(value: string): boolean {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
}
const short = z.string().max(240);
const presetName = z.string().regex(/^[A-Za-z0-9][ A-Za-z0-9_-]{0,39}$/).refine(v => !['constructor','prototype','toString'].includes(v));
export const assignments = ['global', 'homepage', 'navigation', 'card', 'control', 'dialog'] as const;
const asset = z.union([z.literal(''), id, httpsUrl]);
export const appearanceSchema = z.strictObject({
  quality: z.enum(qualities), theme: z.enum(['dark', 'light', 'system']),
  customPresets: z.record(presetName, glassSchema).refine(p => Object.keys(p).length <= 40),
  assign: z.strictObject({ global: presetName, homepage: presetName, navigation: presetName, card: presetName, control: presetName, dialog: presetName }),
  background: z.enum(['Aurora', 'Gradient', 'Solid', 'Image']), wallpaper: asset,
  backgroundColor: color, gradientEnd: color, position: z.enum(['center', 'top', 'bottom']),
  sizing: z.enum(['cover', 'contain']), overlay: z.number().min(0).max(.9), opacity: z.number().min(0).max(1), animated: z.boolean(),
  font: z.enum(['System sans', 'Humanist', 'Serif', 'Monospace']), fontSize: z.number().min(14).max(22),
  headingScale: z.number().min(.8).max(1.4), lineHeight: z.number().min(1.3).max(2.2), letterSpacing: z.number().min(-.04).max(.12),
  readingWidth: z.int().min(500).max(1280), alignment: z.enum(['center', 'left', 'right']), panelWidth: z.int().min(340).max(680),
  header: z.boolean(), footer: z.boolean(), logoSize: z.int().min(40).max(96), spacing: z.enum(['Compact', 'Comfortable', 'Spacious']),
  cells: z.enum(['Rounded', 'Square', 'Underline']), customCss: z.string().max(6000),
}).superRefine((v, ctx) => {
  for (const [slot, name] of Object.entries(v.assign)) if (!(Object.hasOwn(presets, name) || Object.hasOwn(v.customPresets, name) || (slot !== 'global' && name === 'Inherit'))) ctx.addIssue({ code: 'custom', message: `Unknown preset for ${slot}` });
});
export type Appearance = z.infer<typeof appearanceSchema>;
const mb = (max: number) => z.int().min(1024).max(max * 1048576);
export const settingsSchema = z.strictObject({
  name: z.string().trim().min(1).max(60), tagline: short, welcome: short, footerText: short, copyright: short,
  logo: asset, favicon: asset, language: z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/).refine(v => { try { new Intl.Locale(v); return true; } catch { return false; } }),
  timezone: z.string().max(80).refine(v => { try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; } }),
  announcement: short, unlockLabel: z.string().min(1).max(60), errorMessage: z.string().min(1).max(240),
  themeSwitch: z.boolean(), maintenance: z.boolean(), maintenanceMessage: short,
  defaultExpiryDays: z.int().min(0).max(3650), defaultMaximum: z.int().min(0).max(100000000),
  visitorMinutes: z.int().min(1).max(480), defaultLayout: z.enum(layouts),
  math: z.boolean(), diagrams: z.boolean(), embeds: z.boolean(), externalImages: z.boolean(), media: z.boolean(),
  updatedTimestamp: z.boolean(), progress: z.boolean(), imageQuality: z.int().min(40).max(95),
  storageMB: z.int().min(1).max(500), markdownBytes: mb(1), imageBytes: mb(10), attachmentBytes: mb(20), pdfBytes: mb(30), audioBytes: mb(30), videoBytes: mb(50),
  versionRetention: z.int().min(1).max(100), recycleDays: z.int().min(1).max(365), analyticsDays: z.int().min(1).max(1830), logDays: z.int().min(1).max(730),
  appearance: appearanceSchema,
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaults: Settings = {
  name: 'UniGate', tagline: 'One code. Endless possibilities.', welcome: '', footerText: 'Private content gateway', copyright: '',
  logo: '', favicon: '', language: 'en', timezone: 'Asia/Kolkata', announcement: '', unlockLabel: 'Unlock Content',
  errorMessage: 'This code cannot be used. Check the six characters and try again.', maintenance: false,
  maintenanceMessage: 'The gateway is temporarily under maintenance.', themeSwitch: true, defaultExpiryDays: 0,
  defaultMaximum: 0, visitorMinutes: 480, defaultLayout: 'Standard article', math: true, diagrams: true, embeds: true,
  externalImages: true, media: true, updatedTimestamp: true, progress: true, imageQuality: 82, storageMB: 100,
  markdownBytes: 1048576, imageBytes: 5242880, attachmentBytes: 10485760, pdfBytes: 15728640, audioBytes: 15728640,
  videoBytes: 26214400, versionRetention: 20, recycleDays: 30, analyticsDays: 365, logDays: 90,
  appearance: {
    quality: 'Automatic', theme: 'dark', customPresets: {},
    assign: { global: 'Crystal Clear', homepage: 'Inherit', navigation: 'Dark Liquid', card: 'Subtle Glass', control: 'Subtle Glass', dialog: 'Dark Liquid' },
    background: 'Aurora', wallpaper: '', backgroundColor: '#0a1718', gradientEnd: '#32614d', position: 'center', sizing: 'cover',
    overlay: .08, opacity: 1, animated: false, font: 'System sans', fontSize: 16, headingScale: 1, lineHeight: 1.7,
    letterSpacing: 0, readingWidth: 800, alignment: 'center', panelWidth: 484, header: true, footer: true, logoSize: 64,
    spacing: 'Comfortable', cells: 'Rounded', customCss: '',
  },
};
export function publicSettings(s: Settings) {
  const { name, tagline, welcome, footerText, copyright, logo, favicon, language, timezone, announcement, unlockLabel,
    themeSwitch, maintenance, maintenanceMessage, math, diagrams, embeds, externalImages, media, updatedTimestamp, progress, appearance } = s;
  return { name, tagline, welcome, footerText, copyright, logo, favicon, language, timezone, announcement, unlockLabel,
    themeSwitch, maintenance, maintenanceMessage, math, diagrams, embeds, externalImages, media, updatedTimestamp, progress, appearance };
}
export type PublicSettings = ReturnType<typeof publicSettings>;
export const assetUrl = (v: string) => !v || safeLink(v) ? v : `/api/v1/public/assets/${encodeURIComponent(v)}`;
export function pageState(p: Page) {
  return p.deletedAt ? 'Deleted' : p.archived ? 'Archived' : p.maintenance ? 'Maintenance' : p.scheduledId ? 'Scheduled' : p.publishedId ? 'Published' : 'Draft';
}
export function codeState(c: AccessCode, published: boolean) {
  return !c.enabled ? 'Disabled' : c.expiresAt && Date.parse(c.expiresAt) <= Date.now() ? 'Expired' :
    c.maximum !== null && c.count >= c.maximum ? 'Exhausted' : !published ? 'Unpublished page' : 'Active';
}
