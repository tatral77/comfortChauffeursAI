'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FUEL_LABELS, TRANSMISSION_LABELS, VEHICLE_FUEL_TYPES, VEHICLE_TRANSMISSIONS } from '@comfort-chauffeurs/contracts';
import type { VehicleImage } from '@comfort-chauffeurs/contracts';
import {
  AdminListing,
  checkImageFile,
  createListing,
  deleteImage,
  getListing,
  reorderImages,
  setPrimaryImage,
  updateImageAlt,
  updateListing,
  uploadImage
} from '@/lib/fleetAdmin';
import { Area, Check, Grid, Notice, Section, Select, Text, buttonGhost, buttonGold, lines, penceToPounds, poundsToPence } from './fleetForm';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

interface PendingImage {
  key: string;
  file: File;
  preview: string;
  alt: string;
}

interface FormState {
  slug: string;
  displayName: string;
  category: string;
  shortDescription: string;
  fullDescription: string;
  features: string;
  bestFor: string;
  fuelType: string;
  transmission: string;
  hourly: string;
  minHours: string;
  seatLabel: string;
  bagLabel: string;
  verifiedCap: string;
  maxLarge: string;
  maxCabin: string;
  luggageRules: string;
  opReview: boolean;
  active: boolean;
  displayOrder: string;
  seoTitle: string;
  seoDescription: string;
  day: string;
  excess: string;
  mile: string;
  lhr: string;
  gatwick: string;
  stansted: string;
  luton: string;
}

const EMPTY: FormState = {
  slug: '', displayName: '', category: '', shortDescription: '', fullDescription: '', features: '', bestFor: '', fuelType: '', transmission: '',
  hourly: '', minHours: '6', seatLabel: '', bagLabel: '', verifiedCap: '', maxLarge: '', maxCabin: '', luggageRules: '', opReview: true, active: true,
  displayOrder: '100', seoTitle: '', seoDescription: '', day: '', excess: '', mile: '', lhr: '', gatwick: '', stansted: '', luton: ''
};

const fromListing = (l: AdminListing): FormState => ({
  slug: l.slug,
  displayName: l.displayName,
  category: l.category,
  shortDescription: l.shortDescription,
  fullDescription: l.fullDescription,
  features: (l.features || []).join('\n'),
  bestFor: (l.bestFor || []).join('\n'),
  fuelType: l.fuelType || '',
  transmission: l.transmission || '',
  hourly: penceToPounds(l.publishedHourlyRatePence),
  minHours: String(l.publishedMinHours ?? 6),
  seatLabel: l.publishedSeatLabel,
  bagLabel: l.publishedBagLabel,
  maxLarge: l.maxLargeSuitcases == null ? '' : String(l.maxLargeSuitcases),
  maxCabin: l.maxCabinBags == null ? '' : String(l.maxCabinBags),
  verifiedCap: l.verifiedPassengerCapacity === null || l.verifiedPassengerCapacity === undefined ? '' : String(l.verifiedPassengerCapacity),
  luggageRules: l.verifiedLuggageRules || '',
  opReview: !!l.operationalReviewRequired,
  active: !!l.active,
  displayOrder: String(l.displayOrder ?? 100),
  seoTitle: l.seoTitle || '',
  seoDescription: l.seoDescription || '',
  day: penceToPounds(l.priceSchedule?.tenHourDayPence),
  excess: penceToPounds(l.priceSchedule?.excessHourPence),
  mile: penceToPounds(l.priceSchedule?.outsideLondonPerMilePence),
  lhr: penceToPounds(l.priceSchedule?.airportTransfersToMayfair?.lhrPence),
  gatwick: penceToPounds(l.priceSchedule?.airportTransfersToMayfair?.gatwickPence),
  stansted: penceToPounds(l.priceSchedule?.airportTransfersToMayfair?.stanstedPence),
  luton: penceToPounds(l.priceSchedule?.airportTransfersToMayfair?.lutonPence)
});

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

interface GroupForm {
  title: string;
  items: string;
}

const toPayload = (f: FormState, groups: GroupForm[]) => ({
  slug: f.slug.trim(),
  displayName: f.displayName.trim(),
  category: f.category.trim(),
  shortDescription: f.shortDescription.trim(),
  fullDescription: f.fullDescription.trim(),
  features: lines(f.features),
  bestFor: lines(f.bestFor),
  featureGroups: groups
    .filter((g) => g.title.trim() && lines(g.items).length > 0)
    .map((g) => ({ title: g.title.trim(), items: lines(g.items) })),
  fuelType: f.fuelType || null,
  transmission: f.transmission || null,
  publishedHourlyRatePence: poundsToPence(f.hourly),
  publishedMinHours: parseInt(f.minHours || '6', 10),
  publishedSeatLabel: f.seatLabel.trim(),
  publishedBagLabel: f.bagLabel.trim(),
  verifiedPassengerCapacity: f.verifiedCap === '' ? null : Math.max(1, parseInt(f.verifiedCap, 10)),
  verifiedLuggageRules: f.luggageRules.trim() || null,
  maxLargeSuitcases: f.maxLarge === '' ? null : Math.max(0, parseInt(f.maxLarge, 10)),
  maxCabinBags: f.maxCabin === '' ? null : Math.max(0, parseInt(f.maxCabin, 10)),
  operationalReviewRequired: f.opReview,
  active: f.active,
  displayOrder: parseInt(f.displayOrder || '100', 10),
  seoTitle: f.seoTitle.trim() || null,
  seoDescription: f.seoDescription.trim() || null,
  priceSchedule: {
    tenHourDayPence: poundsToPence(f.day),
    excessHourPence: poundsToPence(f.excess),
    outsideLondonPerMilePence: poundsToPence(f.mile),
    airportTransfersToMayfair: {
      lhrPence: poundsToPence(f.lhr),
      gatwickPence: poundsToPence(f.gatwick),
      stanstedPence: poundsToPence(f.stansted),
      lutonPence: poundsToPence(f.luton)
    }
  }
});

interface Props {
  /** 'new' to create a listing, otherwise the listing id. */
  listingId: string;
  /** Called after a listing is created or saved. */
  onSaved?: (listing: AdminListing) => void;
}

/** Everything shown on the website for a vehicle (cards and detail page), plus its photo gallery. */
export default function ListingEditor({ listingId, onSaved }: Props) {
  const dlg = useDialogs();
  const isNew = listingId === 'new';
  const [id, setId] = useState<string | null>(isNew ? null : listingId);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [images, setImages] = useState<VehicleImage[]>([]);
  const [groups, setGroups] = useState<GroupForm[]>([]);
  const [fleetCount, setFleetCount] = useState(0);
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [primaryPendingKey, setPrimaryPendingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [busyImage, setBusyImage] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async (lid: string) => {
    const l = await getListing(lid);
    setForm(fromListing(l));
    setImages(l.images || []);
    setGroups((l.featureGroups || []).map((g) => ({ title: g.title, items: g.items.join('\n') })));
    setFleetCount(l.fleetCount || 0);
    return l;
  }, []);

  useEffect(() => {
    if (isNew) return;
    load(listingId)
      .catch((e) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, [isNew, listingId, load]);

  useEffect(() => () => pending.forEach((p) => URL.revokeObjectURL(p.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------------ images */

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files);
    const problems = list.map(checkImageFile).filter(Boolean) as string[];
    const ok = list.filter((f) => !checkImageFile(f));
    if (problems.length) setMsg({ type: 'error', text: problems.join(' ') });

    if (!id) {
      // Not saved yet: hold the files and upload them when the listing is created.
      const next = ok.map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, preview: URL.createObjectURL(file), alt: '' }));
      setPending((p) => [...p, ...next]);
      if (!primaryPendingKey && next[0]) setPrimaryPendingKey(next[0].key);
      return;
    }
    for (const file of ok) {
      setBusyImage('upload');
      try {
        await uploadImage(id, file, form.displayName);
      } catch (e: any) {
        setMsg({ type: 'error', text: `${file.name}: ${e.message}` });
      }
    }
    setBusyImage(null);
    const l = await load(id);
    onSaved?.(l);
    if (ok.length) setMsg({ type: 'success', text: `${ok.length} image${ok.length > 1 ? 's' : ''} uploaded.` });
  }

  async function run(imageId: string, fn: () => Promise<unknown>, done: string) {
    if (!id) return;
    setBusyImage(imageId);
    try {
      await fn();
      const l = await load(id);
      onSaved?.(l);
      setMsg({ type: 'success', text: done });
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusyImage(null);
    }
  }

  const move = (imageId: string, dir: -1 | 1) => {
    const ids = images.map((i) => i.id);
    const at = ids.indexOf(imageId);
    const to = at + dir;
    if (to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    return run(imageId, () => reorderImages(id!, ids), 'Image order saved.');
  };

  /* ------------------------------------------------------------ save */

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const payload = toPayload(form, groups);
      let saved: AdminListing;
      if (!id) {
        saved = await createListing(payload);
        setId(saved.id);
        // Upload the held photos, the chosen primary first so it becomes the main image.
        const ordered = [...pending].sort((a, b) => (a.key === primaryPendingKey ? -1 : b.key === primaryPendingKey ? 1 : 0));
        const failed: string[] = [];
        for (const p of ordered) {
          try {
            await uploadImage(saved.id, p.file, p.alt || payload.displayName);
          } catch (err: any) {
            failed.push(`${p.file.name}: ${err.message}`);
          }
        }
        pending.forEach((p) => URL.revokeObjectURL(p.preview));
        setPending([]);
        saved = await load(saved.id);
        window.history.replaceState(null, '', window.location.pathname.replace(/\/new$/, `/${saved.id}`));
        setMsg(failed.length ? { type: 'error', text: `Listing created, but some images failed: ${failed.join(' ')}` } : { type: 'success', text: 'Listing created.' });
      } else {
        await updateListing(id, payload);
        saved = await load(id);
        setMsg({ type: 'success', text: 'Listing saved. The website updates within a minute.' });
      }
      onSaved?.(saved);
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState message="Loading listing..." />;

  const hasPhotos = images.length > 0 || pending.length > 0;

  return (
    <form onSubmit={save}>
      {msg && <Notice type={msg.type}>{msg.text}</Notice>}
      {fleetCount > 1 && (
        <Notice type="success">
          This listing is shared by {fleetCount} fleet vehicles, so changes here apply to all of them on the website.
        </Notice>
      )}

      <Section title="Listing details" hint="Shown on the fleet page card and the vehicle detail page.">
        <Grid>
          <Text
            label="Display name *"
            required
            value={form.displayName}
            onChange={(e) => {
              set('displayName', e.target.value);
              if (!slugTouched) set('slug', slugify(e.target.value));
            }}
            placeholder="e.g. Mercedes Benz S-Class (S 350)"
          />
          <Text
            label="Page address (slug) *"
            required
            value={form.slug}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            title="Lower-case letters, numbers and single hyphens"
            onChange={(e) => {
              setSlugTouched(true);
              set('slug', e.target.value);
            }}
            hint={`Website address: /our-fleet/${form.slug || 'slug'}`}
          />
          <Text label="Category *" required value={form.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Luxury Saloon" />
        </Grid>
        <Area label="Short description *" required maxLength={500} value={form.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} hint="One line shown on the fleet cards." />
        <div style={{ height: '14px' }} />
        <Area label="Full description *" required maxLength={5000} style={{ minHeight: '140px' }} value={form.fullDescription} onChange={(e) => set('fullDescription', e.target.value)} hint="Shown on the vehicle detail page." />
        <div style={{ height: '14px' }} />
        <Grid cols={2}>
          <Area label="Key features (one per line)" value={form.features} onChange={(e) => set('features', e.target.value)} placeholder={'Premium leather seating\nOnboard Wi-Fi'} />
          <Area label={'"Well suited to" tags (one per line)'} value={form.bestFor} onChange={(e) => set('bestFor', e.target.value)} placeholder={'Business trips\nAirport transfers'} />
        </Grid>
      </Section>

      <Section title="Photos" hint="Add several photos. The primary photo is the one shown on the fleet cards; every photo appears in the gallery on the detail page.">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
          }}
          style={{ border: '1px dashed #4B5563', borderRadius: '8px', padding: '18px', textAlign: 'center', color: '#9CA3AF', marginBottom: '16px' }}
        >
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button type="button" style={buttonGold} onClick={() => fileInput.current?.click()} disabled={busyImage === 'upload'}>
            {busyImage === 'upload' ? 'Uploading...' : 'Add photos'}
          </button>
          <div style={{ fontSize: '0.8rem', marginTop: '8px' }}>
            or drop files here. JPEG, PNG or WebP, up to 8 MB each. Wide photos (about 2:1) look best.
            {!id && ' Photos are uploaded when you save the listing.'}
          </div>
        </div>

        {!hasPhotos && <div style={{ color: '#9CA3AF', fontSize: '0.88rem' }}>No photos yet. The website shows a placeholder until one is added.</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '14px' }}>
          {images.map((img, i) => (
            <div key={img.id} style={{ background: '#1A2127', border: `1px solid ${img.isPrimary ? '#D7B65D' : '#374151'}`, borderRadius: '8px', overflow: 'hidden', opacity: busyImage === img.id ? 0.5 : 1 }}>
              <div style={{ position: 'relative', aspectRatio: '800/402', background: '#0E1215' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.altText} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                {img.isPrimary && (
                  <span style={{ position: 'absolute', top: 8, left: 8, background: '#D7B65D', color: '#0E1217', fontWeight: 700, fontSize: '0.7rem', padding: '3px 8px', borderRadius: '4px' }}>
                    PRIMARY
                  </span>
                )}
              </div>
              <div style={{ padding: '10px' }}>
                <input
                  aria-label="Image description"
                  defaultValue={img.altText}
                  placeholder="Describe the photo"
                  onBlur={(e) => {
                    if (e.target.value !== img.altText) run(img.id, () => updateImageAlt(id!, img.id, e.target.value), 'Description saved.');
                  }}
                  style={{ width: '100%', padding: '6px 8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '5px', fontSize: '0.8rem' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  {!img.isPrimary && (
                    <button type="button" style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem', color: '#D7B65D', borderColor: '#D7B65D' }} onClick={() => run(img.id, () => setPrimaryImage(id!, img.id), 'Primary image changed.')}>
                      Make primary
                    </button>
                  )}
                  <button type="button" aria-label="Move earlier" style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem' }} disabled={i === 0} onClick={() => move(img.id, -1)}>
                    &larr;
                  </button>
                  <button type="button" aria-label="Move later" style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem' }} disabled={i === images.length - 1} onClick={() => move(img.id, 1)}>
                    &rarr;
                  </button>
                  <button
                    type="button"
                    style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem', color: '#F87171', borderColor: '#7F1D1D', marginLeft: 'auto' }}
                    onClick={async () => {
                      if (await dlg.confirm({ title: 'Remove this photo', message: 'Remove this photo from the vehicle?', confirmLabel: 'Remove', danger: true })) run(img.id, () => deleteImage(id!, img.id), 'Photo removed.');
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}

          {pending.map((p) => (
            <div key={p.key} style={{ background: '#1A2127', border: `1px solid ${p.key === primaryPendingKey ? '#D7B65D' : '#374151'}`, borderRadius: '8px', overflow: 'hidden' }}>
              <div style={{ position: 'relative', aspectRatio: '800/402', background: '#0E1215' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <span style={{ position: 'absolute', top: 8, left: 8, background: p.key === primaryPendingKey ? '#D7B65D' : '#374151', color: p.key === primaryPendingKey ? '#0E1217' : '#E5E7EB', fontWeight: 700, fontSize: '0.7rem', padding: '3px 8px', borderRadius: '4px' }}>
                  {p.key === primaryPendingKey ? 'PRIMARY' : 'NOT SAVED YET'}
                </span>
              </div>
              <div style={{ padding: '10px', display: 'flex', gap: '6px' }}>
                {p.key !== primaryPendingKey && (
                  <button type="button" style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem', color: '#D7B65D', borderColor: '#D7B65D' }} onClick={() => setPrimaryPendingKey(p.key)}>
                    Make primary
                  </button>
                )}
                <button
                  type="button"
                  style={{ ...buttonGhost, padding: '4px 8px', fontSize: '0.75rem', color: '#F87171', borderColor: '#7F1D1D', marginLeft: 'auto' }}
                  onClick={() => {
                    URL.revokeObjectURL(p.preview);
                    setPending((list) => {
                      const rest = list.filter((x) => x.key !== p.key);
                      if (primaryPendingKey === p.key) setPrimaryPendingKey(rest[0]?.key ?? null);
                      return rest;
                    });
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Specifications and full feature list"
        hint="Shown on the vehicle detail page as a specifications table and as grouped feature lists. Leave a field blank to leave it out."
      >
        <Grid cols={2}>
          <Select label="Fuel type" value={form.fuelType} onChange={(e) => set('fuelType', e.target.value)} hint="Also used by the fleet page filters.">
            <option value="">Not stated</option>
            {VEHICLE_FUEL_TYPES.map((f) => <option key={f} value={f}>{FUEL_LABELS[f]}</option>)}
          </Select>
          <Select label="Transmission" value={form.transmission} onChange={(e) => set('transmission', e.target.value)}>
            <option value="">Not stated</option>
            {VEHICLE_TRANSMISSIONS.map((t) => <option key={t} value={t}>{TRANSMISSION_LABELS[t]}</option>)}
          </Select>
        </Grid>

        <div style={{ fontSize: '0.8rem', color: '#9CA3AF', margin: '10px 0 8px' }}>
          Feature groups (for example Interior, Technology, Safety). One feature per line. Empty groups are not shown.
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {groups.map((g, i) => (
            <div key={i} style={{ background: '#1A2127', border: '1px solid #374151', padding: '12px' }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 220px' }}>
                  <Text
                    label={`Group ${i + 1} title`}
                    maxLength={80}
                    value={g.title}
                    onChange={(e) => setGroups((cur) => cur.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))}
                    placeholder="e.g. Safety and Assistance Systems"
                  />
                </div>
                <button type="button" aria-label="Move group up" style={{ ...buttonGhost, padding: '8px 10px' }} disabled={i === 0}
                  onClick={() => setGroups((cur) => { const c = [...cur]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>&uarr;</button>
                <button type="button" aria-label="Move group down" style={{ ...buttonGhost, padding: '8px 10px' }} disabled={i === groups.length - 1}
                  onClick={() => setGroups((cur) => { const c = [...cur]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; return c; })}>&darr;</button>
                <button type="button" style={{ ...buttonGhost, padding: '8px 12px', color: '#F87171', borderColor: '#7F1D1D' }}
                  onClick={() => setGroups((cur) => cur.filter((_, k) => k !== i))}>Remove group</button>
              </div>
              <div style={{ height: '8px' }} />
              <Area
                label="Features (one per line)"
                value={g.items}
                onChange={(e) => setGroups((cur) => cur.map((x, k) => (k === i ? { ...x, items: e.target.value } : x)))}
              />
            </div>
          ))}
        </div>
        <div style={{ marginTop: '12px' }}>
          <button type="button" style={buttonGhost} disabled={groups.length >= 12} onClick={() => setGroups((cur) => [...cur, { title: '', items: '' }])}>
            + Add feature group
          </button>
        </div>
      </Section>

      <Section title="Rates and capacity" hint="Published rates in pounds. Final quotes are still confirmed by the office.">
        <Grid cols={4}>
          <Text label="Hourly rate (£) *" required type="number" min="0" step="0.01" value={form.hourly} onChange={(e) => set('hourly', e.target.value)} />
          <Text label="Minimum hourly booking, hours (shown and enforced everywhere) *" required type="number" min="1" max="24" value={form.minHours} onChange={(e) => set('minHours', e.target.value)} />
          <Text label="Seats label *" required maxLength={50} value={form.seatLabel} onChange={(e) => set('seatLabel', e.target.value)} placeholder="3 Passengers" />
          <Text label="Bags label *" required maxLength={50} value={form.bagLabel} onChange={(e) => set('bagLabel', e.target.value)} placeholder="2 Bags" />
        </Grid>
        <Grid cols={4}>
          <Text label="Daily hire, 10 hours (£) *" required type="number" min="0" step="0.01" value={form.day} onChange={(e) => set('day', e.target.value)} />
          <Text label="Excess hour (£) *" required type="number" min="0" step="0.01" value={form.excess} onChange={(e) => set('excess', e.target.value)} />
          <Text label="Outside London per mile (£) *" required type="number" min="0" step="0.01" value={form.mile} onChange={(e) => set('mile', e.target.value)} />
        </Grid>
        <div style={{ fontSize: '0.8rem', color: '#9CA3AF', margin: '4px 0 8px' }}>Airport transfers to Mayfair (£)</div>
        <Grid cols={4}>
          <Text label="Heathrow *" required type="number" min="0" step="0.01" value={form.lhr} onChange={(e) => set('lhr', e.target.value)} />
          <Text label="Gatwick *" required type="number" min="0" step="0.01" value={form.gatwick} onChange={(e) => set('gatwick', e.target.value)} />
          <Text label="Stansted *" required type="number" min="0" step="0.01" value={form.stansted} onChange={(e) => set('stansted', e.target.value)} />
          <Text label="Luton *" required type="number" min="0" step="0.01" value={form.luton} onChange={(e) => set('luton', e.target.value)} />
        </Grid>
        <Grid cols={2}>
          <Text label="Number of passenger seats *" required type="number" min="1" max="16" value={form.verifiedCap} onChange={(e) => set('verifiedCap', e.target.value)} hint="Passengers only, not the chauffeur. A booking for this vehicle cannot have more passengers than this." />
          <Text label="Verified luggage rules" value={form.luggageRules} onChange={(e) => set('luggageRules', e.target.value)} placeholder="Up to 2 large suitcases ..." />
        </Grid>
        <Grid cols={2}>
          <Text label="Most large suitcases" type="number" min="0" max="50" value={form.maxLarge} onChange={(e) => set('maxLarge', e.target.value)} hint="A booking cannot ask for more. Leave empty for no limit." />
          <Text label="Most cabin bags" type="number" min="0" max="50" value={form.maxCabin} onChange={(e) => set('maxCabin', e.target.value)} hint="A booking cannot ask for more. Leave empty for no limit." />
        </Grid>
        <Check label="Operations must review capacity and luggage before confirming bookings" checked={form.opReview} onChange={(v) => set('opReview', v)} />
      </Section>

      <Section title="Publishing and search">
        <Grid>
          <Text label="Display order" type="number" min="0" max="10000" value={form.displayOrder} onChange={(e) => set('displayOrder', e.target.value)} hint="Lower numbers appear first." />
          <Text label="Search page title" maxLength={255} value={form.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} hint="Optional. Defaults to the vehicle name." />
          <Text label="Search description" maxLength={500} value={form.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} hint="Optional. Defaults to the short description." />
        </Grid>
        <Check label="Published on the website" checked={form.active} onChange={(v) => set('active', v)} hint="Untick to hide this vehicle from the fleet page, booking and search without deleting it." />
      </Section>

      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '24px' }}>
        <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>
          {saving ? 'Saving...' : id ? 'Save listing' : 'Create listing'}
        </button>
        {id && form.active && (
          <a href={`/our-fleet/${form.slug}`} target="_blank" rel="noreferrer" style={{ color: '#D7B65D', fontSize: '0.88rem' }}>
            View on website &rarr;
          </a>
        )}
      </div>
    </form>
  );
}
