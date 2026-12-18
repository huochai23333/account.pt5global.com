/** 独立按钮不会触发表单的原生校验，不能在日期草稿无效时提交上次的有效值。 */
export function validateDatePickers(container: Element | null) {
  const invalid = container?.querySelector<HTMLInputElement>(
    '[data-slot="date-picker-root"] input:invalid',
  );
  if (!invalid) return true;
  invalid.focus();
  invalid.reportValidity();
  return false;
}
