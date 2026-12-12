'use client';

import { PALETTES, cleanLink, isKitEmpty } from '@/lib/creative';
import type { ClientImage, CreativeKit } from '@/lib/types';

function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname !== '/' ? u.pathname : ''}`;
  } catch {
    return url;
  }
}

function LinkList({ links: raw }: { links: string[] }) {
  const links = raw.map((l) => cleanLink(l)).filter((l): l is string => Boolean(l));
  return (
    <ul className="mt-1.5 space-y-1">
      {links.map((l) => (
        <li key={l}>
          <a
            href={l}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-[14px] text-[var(--g)] underline underline-offset-2"
          >
            {hostOf(l)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Pictures({ images, label }: { images: ClientImage[]; label: string }) {
  if (images.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label={label}>
      {images.map((img, i) => (
        <li key={img.id}>
          <a href={img.dataUrl} target="_blank" rel="noopener noreferrer" title="Open full size">
            {/* eslint-disable-next-line @next/next/no-img-element -- small data pictures from the client */}
            <img
              src={img.dataUrl}
              alt={`${label} ${i + 1}`}
              className="h-24 w-24 border border-[var(--line)] bg-white object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-[var(--line)] py-3.5 last:border-b-0">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--mute)] uppercase">{title}</p>
      {children}
    </div>
  );
}

/** What the client shared about their brand and the look they like, shown as they sent it. */
export function BrandPanel({
  kit,
  images,
  pastWork,
}: {
  kit: CreativeKit | null;
  images: ClientImage[];
  pastWork: string[];
}) {
  const safe = images.filter((i) => /^data:image\/(jpeg|png|webp);base64,/.test(i.dataUrl));
  const brandImages = safe.filter((i) => i.kind === 'brand');
  const inspoImages = safe.filter((i) => i.kind === 'inspo');
  const empty = isKitEmpty(kit) && images.length === 0;
  const palette = PALETTES.find((p) => p.id === kit?.palette);
  const customColour = kit?.customColour && /^#[0-9a-f]{6}$/i.test(kit.customColour) ? kit.customColour : undefined;

  return (
    <section aria-labelledby="brand-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ink)] pb-2.5">
        <h2 id="brand-heading" className="serif text-[27px] font-semibold">
          Their brand and the look they like
        </h2>
        <span className="text-[12.5px] text-[var(--mute)]">Sent by the client from your link</span>
      </div>

      {empty ? (
        <p className="py-4 text-sm text-[var(--mute)]">
          Nothing here yet. Once your client answers your link, their brand, photos, favourite websites
          and colours appear here.
          {pastWork.length === 0 && ' Tip: add links to your own past websites in step 2, so the client can pick the ones they like.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-x-14 lg:grid-cols-2">
          <div>
            {kit?.brand && (
              <Row title="About the product and brand">
                <p className="serif mt-1 text-[18px] leading-snug text-[var(--ink)]">“{kit.brand}”</p>
              </Row>
            )}
            {(brandImages.length > 0 || kit?.brandPhotosLink) && (
              <Row title="Brand pictures">
                <Pictures images={brandImages} label="Brand picture" />
                {kit?.brandPhotosLink && <LinkList links={[kit.brandPhotosLink]} />}
              </Row>
            )}
            {kit && kit.pastWorkLiked.length > 0 && (
              <Row title="Your past work they liked">
                <LinkList links={kit.pastWorkLiked} />
              </Row>
            )}
          </div>
          <div>
            {kit && kit.inspoLinks.length > 0 && (
              <Row title="Websites they like">
                <LinkList links={kit.inspoLinks} />
              </Row>
            )}
            {inspoImages.length > 0 && (
              <Row title="Pictures of websites they like">
                <Pictures images={inspoImages} label="Inspiration picture" />
              </Row>
            )}
            {kit && kit.styles.length > 0 && (
              <Row title="Styles they like">
                <ul className="mt-1.5 flex flex-wrap gap-2">
                  {kit.styles.map((st) => (
                    <li key={st} className="border border-[var(--g)] bg-[var(--g4)] px-2.5 py-1 text-[13px] text-[var(--g)]">
                      {st}
                    </li>
                  ))}
                </ul>
              </Row>
            )}
            {(palette || customColour) && (
              <Row title="Colours they like">
                <div className="mt-2 flex flex-wrap items-center gap-5">
                  {palette && (
                    <span className="flex items-center gap-2 text-[14px]">
                      <span className="flex" aria-hidden="true">
                        {palette.swatches.map((c) => (
                          <span key={c} className="h-6 w-6 border border-[var(--line)]" style={{ background: c }} />
                        ))}
                      </span>
                      {palette.name}
                    </span>
                  )}
                  {customColour && (
                    <span className="flex items-center gap-2 text-[14px]">
                      <span
                        aria-hidden="true"
                        className="h-6 w-6 border border-[var(--line)]"
                        style={{ background: customColour }}
                      />
                      Their colour {customColour}
                    </span>
                  )}
                </div>
              </Row>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
