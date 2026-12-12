import { createElement, useLayoutEffect, useRef } from 'react';
import { t } from '@/i18n';
import { Input } from '@/components/ui/Input';

type Choice = { id: string; label: string; keywords: string };
type Picker = HTMLElement & {
  editing: boolean;
  index: number;
  filtered: Choice[];
  highlight(): void;
  field: HTMLInputElement;
  clear: HTMLButtonElement;
  setItems(items: Choice[]): void;
};
type Props = {
  query: string; label: string; placeholder: string; items: Choice[];
  onQuery: (value: string) => void; onOpen: (id: string) => void;
};

// The URL owns the list filter. Never turn a partial query into a project ID.
export function ProjectPicker({query, label, placeholder, items, onQuery, onOpen}: Props) {
  const ref = useRef<Picker | null>(null);
  const initial = useRef(query);
  const highlighted = useRef<string | undefined>(undefined);
  const previousItems = useRef<Choice[]>([]);
  useLayoutEffect(() => {
    const picker = ref.current;
    if (!picker) return undefined;
    const {field, clear} = picker;
    const display = (value: string) => {
      field.value = value;
      clear.hidden = !value;
    };
    // Unrelated renders and background refetches must not reset the highlighted option.
    const before = previousItems.current;
    if (before.length !== items.length || items.some((item, index) =>
      item.id !== before[index].id || item.label !== before[index].label || item.keywords !== before[index].keywords)) {
      highlighted.current = picker.filtered?.[picker.index]?.id ?? highlighted.current;
      picker.setItems(items);
      if (picker.editing && highlighted.current) {
        const index = picker.filtered.findIndex(item => item.id === highlighted.current);
        if (index >= 0) { picker.index = index; picker.highlight(); }
      }
      previousItems.current = items;
    }
    field.placeholder = placeholder;
    field.setAttribute('aria-label', label);
    clear.setAttribute('aria-label', t("Zoekopdracht wissen"));
    if (!picker.editing) display(query);
    const start = () => { highlighted.current = undefined; initial.current = query; };
    const input = (event: Event) => {
      highlighted.current = undefined;
      onQuery((event as CustomEvent<string>).detail);
    };
    const choose = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (items.some(item => item.id === id)) onOpen(id);
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      const previous = initial.current;
      onQuery(previous);
      queueMicrotask(() => display(previous));
    };
    const blur = () => display(query);
    field.addEventListener('focus', start);
    field.addEventListener('keydown', cancel, true);
    picker.addEventListener('cws-query', input);
    picker.addEventListener('cws-project', choose);
    picker.addEventListener('focusout', blur);
    return () => {
      field.removeEventListener('focus', start);
      field.removeEventListener('keydown', cancel, true);
      picker.removeEventListener('cws-query', input);
      picker.removeEventListener('cws-project', choose);
      picker.removeEventListener('focusout', blur);
    };
  }, [items, label, onOpen, onQuery, placeholder, query]);

  if (typeof customElements === 'undefined' || !customElements.get('cws-project-search')) {
    return <Input aria-label={label} value={query} onChange={event => onQuery(event.target.value)} placeholder={placeholder} />;
  }
  return createElement('cws-project-search', {ref, label, placeholder, style:{width:'100%', minWidth:0}});
}
