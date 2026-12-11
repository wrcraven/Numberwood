/**
 * "Make your explorer": choose an animal and dress it up, with a live
 * close-up of the real 3D explorer behind the card. Cosmetic only.
 */
import {
  CLOTH, EYES, FUR, HATS, MARK_COLORS, NAMES, HAT_LABEL, MARKINGS, MARKING_LABEL, PACKS, PACK_COLORS, PACK_LABEL, SPECIES, SPECIES_LABEL,
  surpriseAppearance, type Appearance, type Swatch,
} from '../domain/avatar/appearance.ts';

export interface CreatorDeps {
  /** current look */
  get(): Appearance;
  /** live preview while choosing */
  preview(a: Appearance): void;
  /** Done pressed: keep this look */
  done(a: Appearance): void;
  random(): number;
}

type Row = { key: keyof Appearance; label: string; options: readonly { id: string; label: string; color?: number }[] };

const swatches = (list: readonly Swatch[]) => list.map((s) => ({ id: s.id, label: s.label, color: s.color }));
const ROWS: readonly Row[] = [
  { key: 'name', label: 'Pick a name', options: NAMES.map((id) => ({ id, label: id })) },
  { key: 'species', label: 'Animal', options: SPECIES.map((id) => ({ id, label: SPECIES_LABEL[id] })) },
  { key: 'fur', label: 'Fur or feathers', options: swatches(FUR) },
  { key: 'eyes', label: 'Eye colour', options: swatches(EYES) },
  { key: 'cloth', label: 'Scarf', options: swatches(CLOTH) },
  { key: 'hat', label: 'Hat', options: HATS.map((id) => ({ id, label: HAT_LABEL[id] })) },
  { key: 'hatColor', label: 'Hat colour', options: swatches(CLOTH) },
  { key: 'pack', label: 'Carry', options: PACKS.map((id) => ({ id, label: PACK_LABEL[id] })) },
  { key: 'packColor', label: 'Bag colour', options: swatches(PACK_COLORS) },
  { key: 'marking', label: 'Markings', options: MARKINGS.map((id) => ({ id, label: MARKING_LABEL[id] })) },
  { key: 'markColor', label: 'Marking colour', options: swatches(MARK_COLORS) },
];

const NAME_PAGE = 10;
const SWATCH_PAGE = 11;
const pageSize = (row: Row): number => (row.key === 'name' ? NAME_PAGE : row.options[0]?.color !== undefined ? SWATCH_PAGE : 99);

/** One tab per kind of choice keeps the card short on phones (no scrolling card). */
const TABS: readonly { id: string; label: string; rows: readonly (keyof Appearance)[] }[] = [
  { id: 'name', label: 'Name', rows: ['name'] },
  { id: 'animal', label: 'Animal', rows: ['species'] },
  { id: 'fur', label: 'Fur', rows: ['fur'] },
  { id: 'eyes', label: 'Eyes', rows: ['eyes'] },
  { id: 'scarf', label: 'Scarf', rows: ['cloth'] },
  { id: 'hat', label: 'Hat', rows: ['hat', 'hatColor'] },
  { id: 'carry', label: 'Carry', rows: ['pack', 'packColor'] },
  { id: 'marks', label: 'Markings', rows: ['marking', 'markColor'] },
];

/** A row only shows when it changes something you can see. */
function rowShown(key: keyof Appearance, a: Appearance): boolean {
  if (key === 'hatColor') return ['mushroom_cap', 'knit_beanie', 'star_hood', 'flower_crown'].includes(a.hat);
  if (key === 'packColor') return a.pack === 'satchel' || a.pack === 'backpack';
  if (key === 'markColor') return a.marking !== 'plain';
  return true;
}

export class Creator {
  readonly el = document.getElementById('creator')!;
  private current: Appearance;
  private tab = 'animal';
  /** long lists are shown a page at a time so the card never needs to scroll */
  private pages = new Map<keyof Appearance, number>();
  private readonly deps: CreatorDeps;

  constructor(deps: CreatorDeps) {
    this.deps = deps;
    this.current = deps.get();
    document.getElementById('btn-creator-surprise')!.addEventListener('click', () => {
      this.current = surpriseAppearance(Math.floor(this.deps.random() * 2 ** 32), this.current.name);
      this.render();
      this.deps.preview(this.current);
    });
    document.getElementById('btn-creator-done')!.addEventListener('click', () => {
      this.el.hidden = true;
      document.body.classList.remove('creating');
      this.deps.done(this.current);
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.current = this.deps.get();
    this.tab = 'animal';
    this.pages.clear();
    for (const row of ROWS) {
      const i = row.options.findIndex((o) => o.id === this.current[row.key]);
      this.pages.set(row.key, Math.max(0, Math.floor(i / pageSize(row))));
    }
    this.render();
    this.el.hidden = false;
    document.body.classList.add('creating');
    this.el.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
  }

  private render(): void {
    const tabs = document.getElementById('creator-tabs')!;
    tabs.replaceChildren(
      ...TABS.map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'creator-tab';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(t.id === this.tab));
        b.dataset.tab = t.id;
        b.textContent = t.label;
        b.addEventListener('click', () => {
          this.tab = t.id;
          this.render();
          (document.querySelector(`#creator-tabs [data-tab="${t.id}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
        });
        return b;
      }),
    );
    const want = TABS.find((t) => t.id === this.tab)!.rows;
    const host = document.getElementById('creator-rows')!;
    host.replaceChildren(
      ...ROWS.filter((r) => want.includes(r.key) && rowShown(r.key, this.current)).map((row) => {
        const fs = document.createElement('fieldset');
        fs.className = 'creator-row';
        const lg = document.createElement('legend');
        lg.textContent = row.label;
        fs.append(lg);
        const list = document.createElement('div');
        list.className = 'creator-options';
        const size = pageSize(row);
        const page = this.pages.get(row.key) ?? 0;
        const paged = row.options.length > size;
        const shown = paged ? row.options.slice(page * size, (page + 1) * size) : row.options;
        for (const o of shown) {
          const label = document.createElement('label');
          label.className = o.color !== undefined ? 'swatch-choice' : 'chip-choice';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = `creator-${row.key}`;
          input.value = o.id;
          input.checked = this.current[row.key] === o.id;
          input.addEventListener('change', () => {
            this.current = { ...this.current, [row.key]: o.id };
            if (row.key === 'hat' || row.key === 'pack' || row.key === 'marking') this.render(); // a colour row appears or hides
            this.deps.preview(this.current);
          });
          const face = document.createElement('span');
          if (o.color !== undefined) {
            face.className = 'dot-swatch';
            face.style.background = `#${o.color.toString(16).padStart(6, '0')}`;
            const sr = document.createElement('span');
            sr.className = 'sr-only';
            sr.textContent = o.label;
            label.title = o.label;
            label.append(input, face, sr);
          } else {
            face.textContent = o.label;
            label.append(input, face);
          }
          list.append(label);
        }
        if (paged) {
          const pages = Math.ceil(row.options.length / size);
          const more = document.createElement('button');
          more.type = 'button';
          more.id = row.key === 'name' ? 'btn-creator-more-names' : `btn-creator-more-${row.key}`;
          more.className = 'chip-more';
          more.textContent = row.key === 'name' ? 'More names' : `More colours (${page + 1}/${pages})`;
          more.addEventListener('click', () => {
            this.pages.set(row.key, (page + 1) % pages);
            this.render();
            document.getElementById(more.id)?.focus({ preventScroll: true });
          });
          list.append(more);
        }
        fs.append(list);
        return fs;
      }),
    );
  }
}
