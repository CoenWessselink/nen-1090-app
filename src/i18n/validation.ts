import { getLanguage, subscribeLanguage } from './language';

const messages = {
  nl: { required: 'Vul dit veld in.', email: 'Vul een geldig e-mailadres in.', url: 'Vul een geldige URL in.', invalid: 'Controleer de waarde in dit veld.', short: 'Gebruik minimaal {value} tekens.', long: 'Gebruik maximaal {value} tekens.', min: 'Vul een waarde van minimaal {value} in.', max: 'Vul een waarde van maximaal {value} in.' },
  en: { required: 'Please fill in this field.', email: 'Enter a valid email address.', url: 'Enter a valid URL.', invalid: 'Check the value in this field.', short: 'Use at least {value} characters.', long: 'Use no more than {value} characters.', min: 'Enter a value of at least {value}.', max: 'Enter a value of at most {value}.' },
  de: { required: 'Bitte füllen Sie dieses Feld aus.', email: 'Geben Sie eine gültige E-Mail-Adresse ein.', url: 'Geben Sie eine gültige URL ein.', invalid: 'Prüfen Sie den Wert in diesem Feld.', short: 'Verwenden Sie mindestens {value} Zeichen.', long: 'Verwenden Sie höchstens {value} Zeichen.', min: 'Geben Sie einen Wert von mindestens {value} ein.', max: 'Geben Sie einen Wert von höchstens {value} ein.' },
};
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
/** Localize native constraint feedback; this never translates field values. */
export function installLocalizedValidation(): void {
  const invalidFields = new Set<Field>();
  function update(field: Field) {
    field.setCustomValidity('');
    const validity = field.validity;
    const text = messages[getLanguage()];
    const input = field as HTMLInputElement;
    const message = validity.valueMissing ? text.required
      : validity.typeMismatch ? input.type === 'email' ? text.email : text.url
      : validity.tooShort ? text.short.replace('{value}', String(input.minLength))
      : validity.tooLong ? text.long.replace('{value}', String(input.maxLength))
      : validity.rangeUnderflow ? text.min.replace('{value}', input.min)
      : validity.rangeOverflow ? text.max.replace('{value}', input.max)
      : !validity.valid ? text.invalid : '';
    field.setCustomValidity(message);
    if (!message) invalidFields.delete(field);
  }
  document.addEventListener('invalid', event => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
    // Respect a custom message set by the owning form.
    if (field.validity.customError && !invalidFields.has(field)) return;
    invalidFields.add(field); update(field);
  }, true);
  document.addEventListener('input', event => {
    const field = event.target as Field;
    if (invalidFields.delete(field)) field.setCustomValidity('');
  }, true);
  subscribeLanguage(() => {
    for (const field of invalidFields) {
      if (field.isConnected) update(field); else invalidFields.delete(field);
    }
  });
}
