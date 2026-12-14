import type { KeyboardEvent } from "react";

/**
 * Enter nos campos de contagem desce para o próximo campo (como o Tab), sem enviar o formulário.
 * Os campos da contagem levam o atributo data-count-field; no último, o Enter só tira o foco.
 */
export function enterGoesToNextField(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const current = e.currentTarget;
  const fields = [...document.querySelectorAll<HTMLInputElement>("input[data-count-field]")].filter(
    (el) => !el.disabled && el.offsetParent !== null
  );
  const next = fields[fields.indexOf(current) + 1];
  if (next) {
    next.focus();
    next.select();
  } else {
    current.blur();
  }
}
