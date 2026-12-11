'use client';

import { useState } from 'react';
import {
  CREATIVE_TEXT,
  MAX_IMAGES_PER_KIND,
  MAX_LINKS,
  PALETTES,
  STYLE_OPTIONS,
  cleanLink,
} from '@/lib/creative';
import { shrinkImage } from '@/lib/resize-image';
import type { ClientImageKind, CreativeKit } from '@/lib/types';

export type PendingImage = { id: string; kind: ClientImageKind; dataUrl: string };

const T = {
  en: {
    brandLabel: 'Your answer',
    photosCloud: 'Add up to 3 pictures: your logo, products or shop.',
    photosLocal:
      'Have a Google Drive or Google Photos folder? Paste its link here. Or send the pictures in your WhatsApp chat after you send these answers.',
    photosLinkLabel: 'Link to your photos folder (optional)',
    sitesLabel: 'Websites you like',
    addLink: '+ Add another link',
    badLink: 'This does not look like a website link. Try something like https://example.com',
    picsLabel: 'Pictures of websites you like',
    picsCloud: 'Add up to 3 screenshots.',
    picsLocal: 'Send screenshots in your WhatsApp chat after you send these answers.',
    stylesLabel: 'Styles you like (tap all that fit)',
    coloursLabel: 'Colours you like',
    ownColour: 'My own colour',
    pastLabel: 'My past work: tap the ones you like',
    addPics: 'Add pictures',
    remove: 'Remove',
    picError: 'Could not use this picture. Please try a JPG or PNG.',
    picLimit: 'You can add up to 3 pictures here.',
  },
  hinglish: {
    brandLabel: 'Aapka jawab',
    photosCloud: '3 photos tak add kijiye: logo, products ya shop.',
    photosLocal:
      'Google Drive ya Google Photos folder hai? Uska link yahan paste kijiye. Ya jawab bhejne ke baad photos WhatsApp chat mein bhej dijiye.',
    photosLinkLabel: 'Photos folder ka link (optional)',
    sitesLabel: 'Pasand ki websites',
    addLink: '+ Ek aur link',
    badLink: 'Ye website link nahi lag raha. Aise likhiye: https://example.com',
    picsLabel: 'Pasand ki websites ki photos',
    picsCloud: '3 screenshots tak add kijiye.',
    picsLocal: 'Jawab bhejne ke baad screenshots WhatsApp chat mein bhej dijiye.',
    stylesLabel: 'Pasand ke styles (jitne chahe tap kijiye)',
    coloursLabel: 'Pasand ke colours',
    ownColour: 'Mera apna colour',
    pastLabel: 'Mera pichla kaam: jo pasand ho tap kijiye',
    addPics: 'Photos add kijiye',
    remove: 'Hataiye',
    picError: 'Ye photo use nahi ho payi. JPG ya PNG try kijiye.',
    picLimit: 'Yahan 3 photos tak add kar sakte hain.',
  },
} as const;

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname !== '/' ? u.pathname : ''}`;
  } catch {
    return url;
  }
}

function PicturePicker({
  kind,
  images,
  onChange,
  label,
  t,
}: {
  kind: ClientImageKind;
  images: PendingImage[];
  onChange: (next: PendingImage[]) => void;
  label: string;
  t: (typeof T)['en'] | (typeof T)['hinglish'];
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = images.filter((i) => i.kind === kind);
  const inputId = `pics-${kind}`;

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError('');
    setBusy(true);
    const added: PendingImage[] = [];
    for (const file of Array.from(files)) {
      if (mine.length + added.length >= MAX_IMAGES_PER_KIND) {
        setError(t.picLimit);
        break;
      }
      try {
        const dataUrl = await shrinkImage(file);
        added.push({ id: `${kind}-${Date.now()}-${added.length}`, kind, dataUrl });
      } catch {
        setError(t.picError);
      }
    }
    setBusy(false);
    if (added.length > 0) onChange([...images, ...added]);
  }

  return (
    <div className="mt-2">
      {mine.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label={label}>
          {mine.map((img, i) => (
            <li key={img.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
              <img
                src={img.dataUrl}
                alt={`${label} ${i + 1}`}
                className="h-20 w-20 border border-[var(--line)] object-cover"
              />
              <button
                type="button"
                onClick={() => onChange(images.filter((x) => x.id !== img.id))}
                className="mt-1 block text-[12px] text-[var(--g)] underline"
              >
                {t.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      {mine.length < MAX_IMAGES_PER_KIND && (
        <label
          htmlFor={inputId}
          className="flex min-h-12 cursor-pointer items-center justify-center border-2 border-dashed border-[var(--g)] px-4 py-3 text-[14px] font-medium text-[var(--g)] focus-within:outline focus-within:outline-2"
        >
          {busy ? '…' : `${t.addPics} (${mine.length}/${MAX_IMAGES_PER_KIND})`}
          <input
            id={inputId}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[13px] text-[var(--ink)]">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * "About your brand" and "Drop your inspos" on the client answer page. With cloud sync the
 * client can add pictures; with the plain WhatsApp link pictures go in the chat instead.
 */
export function CreativeSection({
  language,
  kit,
  onChange,
  pastWork,
  cloud,
  images,
  onImagesChange,
  startNumber,
}: {
  language: 'en' | 'hinglish';
  kit: CreativeKit;
  onChange: (kit: CreativeKit) => void;
  pastWork: string[];
  cloud: boolean;
  images: PendingImage[];
  onImagesChange: (images: PendingImage[]) => void;
  startNumber: number;
}) {
  const t = T[language];
  const c = CREATIVE_TEXT[language];
  const [linkDrafts, setLinkDrafts] = useState<string[]>(kit.inspoLinks.length > 0 ? kit.inspoLinks : ['']);
  const [badLinks, setBadLinks] = useState<Record<number, boolean>>({});
  const [photosDraft, setPhotosDraft] = useState(kit.brandPhotosLink ?? '');
  const [photosBad, setPhotosBad] = useState(false);
  const [useOwnColour, setUseOwnColour] = useState(Boolean(kit.customColour));

  function updateLinks(drafts: string[]) {
    setLinkDrafts(drafts);
    const clean = drafts.map((d) => cleanLink(d)).filter((x): x is string => Boolean(x));
    onChange({ ...kit, inspoLinks: [...new Set(clean)].slice(0, MAX_LINKS) });
  }

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  return (
    <>
      <li className="border-t border-[var(--ink)] pt-6">
        <p className="text-[12px] tracking-[0.1em] text-[var(--mute)] uppercase">
          {startNumber} · {language === 'hinglish' ? 'Aapka brand' : 'Your brand'}
        </p>
        <p className="mt-1 text-[17px] leading-snug font-semibold">{c.brandQuestion}</p>
        <p className="mt-0.5 text-[13px] text-[var(--mute)]">{c.brandHint}</p>
        <label className="mt-3 block text-[13px] text-[var(--mute)]">
          {t.brandLabel}
          <textarea
            rows={3}
            maxLength={800}
            value={kit.brand ?? ''}
            onChange={(e) => onChange({ ...kit, brand: e.target.value })}
            className="br-input mt-1 w-full"
          />
        </label>

        <p className="mt-5 text-[15px] font-semibold">{c.brandPhotos}</p>
        {cloud ? (
          <>
            <p className="text-[13px] text-[var(--mute)]">{t.photosCloud}</p>
            <PicturePicker kind="brand" images={images} onChange={onImagesChange} label={c.brandPhotos} t={t} />
          </>
        ) : (
          <>
            <p className="text-[13px] text-[var(--mute)]">{t.photosLocal}</p>
            <label className="mt-2 block text-[13px] text-[var(--mute)]">
              {t.photosLinkLabel}
              <input
                type="url"
                inputMode="url"
                value={photosDraft}
                placeholder="https://drive.google.com/…"
                onChange={(e) => {
                  setPhotosDraft(e.target.value);
                  const link = cleanLink(e.target.value);
                  setPhotosBad(Boolean(e.target.value.trim()) && !link);
                  const { brandPhotosLink: _drop, ...rest } = kit;
                  void _drop;
                  onChange(link ? { ...rest, brandPhotosLink: link } : rest);
                }}
                className="br-input mt-1 w-full"
              />
            </label>
            {photosBad && <p className="mt-1 text-[13px]">{t.badLink}</p>}
          </>
        )}
      </li>

      <li className="border-t border-[var(--ink)] pt-6">
        <p className="text-[12px] tracking-[0.1em] text-[var(--mute)] uppercase">
          {startNumber + 1} · Inspos
        </p>
        <p className="serif mt-1 text-[26px] leading-tight font-semibold">{c.inspoTitle} ✨</p>
        <p className="mt-0.5 text-[13px] text-[var(--mute)]">{c.inspoHint}</p>

        <p className="mt-5 text-[15px] font-semibold">{t.sitesLabel}</p>
        <div className="mt-1 space-y-2">
          {linkDrafts.map((d, i) => (
            <div key={i}>
              <label className="sr-only" htmlFor={`inspo-link-${i}`}>
                {t.sitesLabel} {i + 1}
              </label>
              <input
                id={`inspo-link-${i}`}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={d}
                onChange={(e) => {
                  const next = linkDrafts.map((x, j) => (j === i ? e.target.value : x));
                  setBadLinks((b) => ({ ...b, [i]: Boolean(e.target.value.trim()) && !cleanLink(e.target.value) }));
                  updateLinks(next);
                }}
                className="br-input w-full"
              />
              {badLinks[i] && <p className="mt-1 text-[13px]">{t.badLink}</p>}
            </div>
          ))}
        </div>
        {linkDrafts.length < MAX_LINKS && (
          <button
            type="button"
            onClick={() => setLinkDrafts([...linkDrafts, ''])}
            className="mt-2 min-h-10 text-[14px] font-medium text-[var(--g)]"
          >
            {t.addLink}
          </button>
        )}

        <p className="mt-5 text-[15px] font-semibold">{t.picsLabel}</p>
        {cloud ? (
          <>
            <p className="text-[13px] text-[var(--mute)]">{t.picsCloud}</p>
            <PicturePicker kind="inspo" images={images} onChange={onImagesChange} label={t.picsLabel} t={t} />
          </>
        ) : (
          <p className="text-[13px] text-[var(--mute)]">{t.picsLocal}</p>
        )}

        <p className="mt-5 text-[15px] font-semibold">{t.stylesLabel}</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t.stylesLabel}>
          {STYLE_OPTIONS.map((opt) => {
            const value = opt.en;
            const on = kit.styles.includes(value);
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ ...kit, styles: toggle(kit.styles, value) })}
                className="br-chip"
              >
                {on ? '✓ ' : ''}
                {opt[language]}
              </button>
            );
          })}
        </div>

        <p className="mt-5 text-[15px] font-semibold">{t.coloursLabel}</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label={t.coloursLabel}>
          {PALETTES.map((p) => {
            const on = kit.palette === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const { palette: _p, ...rest } = kit;
                  void _p;
                  onChange(on ? rest : { ...rest, palette: p.id });
                }}
                className="br-chip flex items-center gap-3 text-left"
              >
                <span className="flex shrink-0" aria-hidden="true">
                  {p.swatches.map((sw) => (
                    <span key={sw} className="h-6 w-6 border border-black/10" style={{ background: sw }} />
                  ))}
                </span>
                {on ? '✓ ' : ''}
                {p.name}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-pressed={useOwnColour}
            onClick={() => {
              const next = !useOwnColour;
              setUseOwnColour(next);
              const { customColour: _c, ...rest } = kit;
              void _c;
              onChange(next ? { ...rest, customColour: kit.customColour ?? '#93c572' } : rest);
            }}
            className="br-chip"
          >
            {useOwnColour ? '✓ ' : ''}
            {t.ownColour}
          </button>
          {useOwnColour && (
            <label className="flex items-center gap-2 text-[13px] text-[var(--mute)]">
              <input
                type="color"
                value={kit.customColour ?? '#93c572'}
                onChange={(e) => onChange({ ...kit, customColour: e.target.value.toLowerCase() })}
                className="h-10 w-14 cursor-pointer border border-[var(--line)] bg-white"
                aria-label={t.ownColour}
              />
              {kit.customColour}
            </label>
          )}
        </div>

        {pastWork.length > 0 && (
          <>
            <p className="mt-5 text-[15px] font-semibold">{t.pastLabel}</p>
            <div className="mt-2 flex flex-col gap-2" role="group" aria-label={t.pastLabel}>
              {pastWork.map((link) => {
                const on = kit.pastWorkLiked.includes(link);
                return (
                  <div key={link} className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onChange({ ...kit, pastWorkLiked: toggle(kit.pastWorkLiked, link) })}
                      className="br-chip flex-1 text-left"
                    >
                      {on ? '♥ ' : '♡ '}
                      {hostOf(link)}
                    </button>
                    <a
                      href={link}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-[13px] text-[var(--g)] underline"
                    >
                      {language === 'hinglish' ? 'Dekhiye' : 'Open'}
                    </a>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </li>
    </>
  );
}
